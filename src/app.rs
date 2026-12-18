use crate::transport::{self, handshake, hex, random};
use serde_json::{Value, json};
use std::collections::HashMap;
use std::io::{self, BufRead, BufReader, Write};
use std::net::{Shutdown, SocketAddrV4, TcpListener, TcpStream};
use std::sync::{
    Arc, Mutex,
    atomic::{AtomicU64, AtomicUsize, Ordering},
    mpsc::{self, SyncSender},
};
use std::thread;
use std::time::Duration;

struct Peer {
    socket: TcpStream,
    tx: SyncSender<Vec<u8>>,
}
#[derive(Clone)]
struct Hub {
    peers: Arc<Mutex<HashMap<String, Peer>>>,
    generation: Arc<AtomicU64>,
    out: Arc<Mutex<Box<dyn Write + Send>>>,
    pending: Arc<AtomicUsize>,
}
impl Hub {
    fn emit(&self, v: Value) {
        let mut o = self.out.lock().unwrap();
        let _ = serde_json::to_writer(&mut *o, &v);
        let _ = o.write_all(b"\n");
        let _ = o.flush();
    }
    fn err(&self, s: impl ToString) {
        self.emit(json!({"ev":"error","message":s.to_string()}))
    }
    fn reset(&self) -> u64 {
        let gen_id = self.generation.fetch_add(1, Ordering::SeqCst) + 1;
        for (_, p) in self.peers.lock().unwrap().drain() {
            let _ = p.socket.shutdown(Shutdown::Both);
        }
        gen_id
    }
    fn alive(&self, g: u64) -> bool {
        self.generation.load(Ordering::SeqCst) == g
    }
    fn attach(
        &self,
        g: u64,
        mut sock: TcpStream,
        secret: [u8; 16],
        server: bool,
    ) -> io::Result<()> {
        // Winsock can inherit the listener's nonblocking flag on accept.
        sock.set_nonblocking(false)?;
        let (mut enc, mut dec) = handshake(&mut sock, &secret, server)?;
        let id = if server {
            hex(&random::<8>())
        } else {
            "host".to_owned()
        };
        let (writer, rx) = mpsc::sync_channel::<Vec<u8>>(16);
        let mut copy = sock.try_clone()?;
        {
            let mut peers = self.peers.lock().unwrap();
            if !self.alive(g) || peers.len() >= 7 || peers.contains_key(&id) {
                return Err(io::Error::other("Сессия занята"));
            }
            peers.insert(
                id.clone(),
                Peer {
                    socket: sock.try_clone()?,
                    tx: writer,
                },
            );
        }
        let hub = self.clone();
        let who = id.clone();
        self.emit(json!({"ev":"open","id":id}));
        thread::spawn(move || {
            while let Ok(data) = rx.recv() {
                if enc.send(&mut copy, &data).is_err() {
                    break;
                }
            }
            let _ = copy.shutdown(Shutdown::Both);
        });
        thread::spawn(move || {
            while hub.alive(g) {
                let Ok(data) = dec.read(&mut sock) else { break };
                if server && data.len() > 128 * 1024 {
                    break;
                }
                let Ok(body) = String::from_utf8(data) else {
                    break;
                };
                if hub.alive(g) {
                    hub.emit(json!({"ev":"data","id":who,"body":body}));
                }
            }
            if hub.alive(g) {
                hub.peers.lock().unwrap().remove(&who);
                hub.emit(json!({"ev":"close","id":who}));
            }
        });
        Ok(())
    }
    fn host(&self, addr: SocketAddrV4, key: [u8; 16]) -> io::Result<()> {
        let g = self.reset();
        let socket = TcpListener::bind(addr)?;
        socket.set_nonblocking(true)?;
        let addr = socket.local_addr()?.to_string();
        let hub = self.clone();
        self.emit(json!({"ev":"host","address":addr}));
        thread::spawn(move || {
            while hub.alive(g) {
                match socket.accept() {
                    Ok((peer, _)) => {
                        if hub.pending.load(Ordering::SeqCst) >= 8 {
                            continue;
                        }
                        let h = hub.clone();
                        h.pending.fetch_add(1, Ordering::SeqCst);
                        thread::spawn(move || {
                            let _ = h.attach(g, peer, key, true);
                            h.pending.fetch_sub(1, Ordering::SeqCst);
                        });
                    }
                    Err(e) if e.kind() == io::ErrorKind::WouldBlock => {
                        thread::sleep(Duration::from_millis(75))
                    }
                    Err(e) => {
                        hub.err(e);
                        break;
                    }
                }
            }
        });
        Ok(())
    }
    fn handle(&self, v: Value) -> io::Result<()> {
        let id = v["id"].as_str().unwrap_or("");
        match v["cmd"].as_str().unwrap_or("") {
            "host" | "join" => {
                let addr = v["address"]
                    .as_str()
                    .unwrap_or("")
                    .parse::<SocketAddrV4>()
                    .map_err(|_| io::Error::other("Укажите IPv4 и порт"))?;
                if addr.ip().is_unspecified()
                    || addr.ip().is_multicast()
                    || addr.ip().is_broadcast()
                {
                    return Err(io::Error::other("Выберите адаптер LAN"));
                }
                if v["cmd"] == "host" {
                    let secret = transport::parse(v["code"].as_str().unwrap_or(""))?;
                    self.host(addr, secret)?
                } else {
                    let key = transport::parse(v["code"].as_str().unwrap_or(""))?;
                    let g = self.reset();
                    let hub = self.clone();
                    thread::spawn(move || {
                        let result =
                            TcpStream::connect_timeout(&addr.into(), Duration::from_secs(8))
                                .and_then(|s| hub.attach(g, s, key, false));
                        if let Err(e) = result {
                            if hub.alive(g) {
                                hub.err(e)
                            }
                        }
                    });
                }
            }
            "send" => {
                if let Some(p) = self.peers.lock().unwrap().get(id) {
                    let b = v["body"].as_str().unwrap_or("").as_bytes();
                    if b.len() > transport::MAX || p.tx.try_send(b.to_vec()).is_err() {
                        let _ = p.socket.shutdown(Shutdown::Both);
                    }
                }
            }
            "drop" => {
                if let Some(p) = self.peers.lock().unwrap().remove(id) {
                    let _ = p.socket.shutdown(Shutdown::Both);
                }
            }
            "reset" => {
                self.reset();
            }
            _ => return Err(io::Error::other("Неизвестная команда транспорта")),
        }
        Ok(())
    }
}
pub fn serve(input: impl std::io::Read, output: impl Write + Send + 'static) {
    let hub = Hub {
        out: Arc::new(Mutex::new(Box::new(output))),
        peers: Default::default(),
        generation: Default::default(),
        pending: Default::default(),
    };
    for line in BufReader::new(input).lines().map_while(Result::ok) {
        match serde_json::from_str::<Value>(&line) {
            Ok(v) => {
                if let Err(e) = hub.handle(v) {
                    hub.err(e)
                }
            }
            Err(_) => hub.err("Ошибка локального протокола"),
        }
    }
    hub.reset();
}
