use crate::transport::{self, handshake, hex, random};
use serde_json::{Value, json};
use std::collections::{HashMap, VecDeque};
use std::io::{self, BufRead, BufReader, BufWriter, Write};
use std::net::{Shutdown, SocketAddrV4, TcpListener, TcpStream};
use std::sync::{
    Arc, Mutex,
    atomic::{AtomicU64, AtomicUsize, Ordering},
    mpsc::{self, SyncSender, TrySendError},
};
use std::thread;
use std::time::Duration;

// Ordered binary microframes. A single packet keeps the original encoding.
// Byte tags for the most common headers. The handshake/hello remains plain
// so older clients can still receive a human-readable version mismatch.
const HEADERS: &[&[u8]] = &[
    br#"{"kind":"request","req":{"command":"clock.pulse","payload":{"#,
    br#"{"kind":"game","msg":{"#,
    br#"{"kind":"probe-ack","at":"#,
    br#"{"kind":"probe","at":"#,
    br#"{"kind":"metrics","records":["#,
    br#"{"kind":"lobby","action":"#,
    br#"{"kind":"chat","row":{"#,
];
fn compact(data: &[u8]) -> Vec<u8> {
    for (i, prefix) in HEADERS.iter().enumerate() {
        if let Some(tail) = data.strip_prefix(*prefix) {
            let mut out = Vec::with_capacity(tail.len() + 1);
            out.push(i as u8 + 1);
            out.extend_from_slice(tail);
            return out;
        }
    }
    data.to_vec()
}
fn expand(data: &[u8]) -> Option<std::borrow::Cow<'_, str>> {
    let tag = *data.first()?;
    if tag >= 32 {
        return std::str::from_utf8(data)
            .ok()
            .map(std::borrow::Cow::Borrowed);
    }
    let start = *HEADERS.get(tag.checked_sub(1)? as usize)?;
    String::from_utf8([start, &data[1..]].concat())
        .ok()
        .map(std::borrow::Cow::Owned)
}
fn frames(data: &[u8]) -> Option<Vec<&[u8]>> {
    if data.first() != Some(&0) {
        return Some(vec![data]);
    }
    let mut body = &data[1..];
    let mut result = Vec::new();
    while !body.is_empty() {
        if result.len() >= 16 || body.len() < 4 {
            return None;
        }
        let n = u32::from_be_bytes(body[..4].try_into().ok()?) as usize;
        if n == 0 || n > body.len() - 4 {
            return None;
        }
        result.push(&body[4..4 + n]);
        body = &body[4 + n..];
    }
    Some(result)
}
fn batch(items: &mut Vec<Vec<u8>>) -> Vec<u8> {
    if items.len() == 1 {
        return items.pop().unwrap();
    }
    let mut out = vec![0];
    for data in items.drain(..) {
        out.extend_from_slice(&(data.len() as u32).to_be_bytes());
        out.extend_from_slice(&data);
    }
    out
}
// A wakeup is a hint, not a packet. Keep the bounded queue separate so a
// slow socket never blocks the launcher or any other connection.
#[derive(Default)]
struct Outbox {
    items: VecDeque<Vec<u8>>,
    bytes: usize,
    probe_passed: bool,
}
impl Outbox {
    const LIMIT: usize = 256;
    const BYTE_LIMIT: usize = 2 * transport::MAX;
    const BULK: usize = 8192;
    const SMALL_PROBE: usize = 4096;

    fn push(&mut self, data: Vec<u8>) -> bool {
        // Metrics use header tag 5. Only the newest unsent sample is useful.
        let metrics = data.first() == Some(&5);
        if metrics && let Some(i) = self.items.iter().position(|v| v.first() == Some(&5)) {
            self.bytes -= self.items.remove(i).unwrap().len();
        }
        let voice = data.starts_with(br#"{"kind":"voice","#) || data.starts_with(b"\x06\"voice\",");
        // Reserve headroom for game replies, commands and acknowledgements.
        // Old voice frames would already be too late to play after a stall.
        if (voice || metrics) && (self.items.len() >= 16 || self.bytes >= 4 * 1024 * 1024) {
            return true;
        }
        if self.items.len() >= Self::LIMIT || self.bytes + data.len() > Self::BYTE_LIMIT {
            return false;
        }
        self.bytes += data.len();
        self.items.push_back(data);
        true
    }

    // Tags 3 and 4 carry telemetry, never game commands or day receipts.
    // Only skip a contiguous run of known bulk payloads. Control messages
    // and unknown kinds are barriers. One bypass always costs one FIFO turn.
    fn next_index(&self) -> usize {
        if self.probe_passed {
            return 0;
        }
        for (i, packet) in self.items.iter().enumerate() {
            if packet.len() <= Self::SMALL_PROBE
                && matches!(packet.first(), Some(3 | 4))
                && packet.get(1).is_some_and(u8::is_ascii_digit)
            {
                return i;
            }
            if packet.len() < Self::BULK
                || !(matches!(packet.first(), Some(1 | 2))
                    || packet.starts_with(br#"{"kind":"request","req":{"#)
                    || packet.starts_with(br#"{"kind":"world","#)
                    || packet.starts_with(br#"{"kind":"save-block","#)
                    || packet.starts_with(br#"{"kind":"replica","#))
            {
                break;
            }
        }
        0
    }

    fn take(&mut self) -> Option<Vec<Vec<u8>>> {
        let index = self.next_index();
        let first = self.items.remove(index)?;
        self.probe_passed = index != 0;
        self.bytes -= first.len();
        let mut items = vec![first];
        if items[0].len() < Self::BULK {
            while items.len() < 16 && self.items.front().is_some_and(|v| v.len() < Self::BULK) {
                let next = self.items.pop_front().unwrap();
                self.bytes -= next.len();
                items.push(next);
            }
        }
        Some(items)
    }
}
struct Peer {
    socket: TcpStream,
    outbox: Arc<Mutex<Outbox>>,
    wake: SyncSender<()>,
}
#[derive(Clone)]
struct Hub {
    peers: Arc<Mutex<HashMap<String, Arc<Peer>>>>,
    generation: Arc<AtomicU64>,
    out: Arc<Mutex<Box<dyn Write + Send>>>,
    pending: Arc<AtomicUsize>,
    listener: Arc<Mutex<Option<thread::JoinHandle<()>>>>,
}
impl Hub {
    fn emit(&self, v: Value) {
        self.emit_for(self.generation.load(Ordering::SeqCst), v);
    }
    fn emit_for(&self, g: u64, v: Value) {
        let mut o = self.out.lock().unwrap();
        if !self.alive(g) {
            return;
        }
        let _ = serde_json::to_writer(&mut *o, &v);
        let _ = o.write_all(b"\n");
        let _ = o.flush();
    }
    fn err(&self, s: impl ToString) {
        self.emit(json!({"ev":"error","message":s.to_string()}))
    }
    fn reset(&self) -> u64 {
        // A rapid change of room reuses both the local port and the guest's "host" ID.
        let gen_id = {
            let _output = self.out.lock().unwrap();
            self.generation.fetch_add(1, Ordering::SeqCst) + 1
        };
        if let Some(listener) = self.listener.lock().unwrap().take() {
            let _ = listener.join();
        }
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
        let (wake, rx) = mpsc::sync_channel(1);
        let outbox = Arc::new(Mutex::new(Outbox::default()));
        let mut copy = sock.try_clone()?;
        {
            let mut peers = self.peers.lock().unwrap();
            if !self.alive(g) || peers.len() >= 7 || peers.contains_key(&id) {
                return Err(io::Error::other("Сессия занята"));
            }
            peers.insert(
                id.clone(),
                Arc::new(Peer {
                    socket: sock.try_clone()?,
                    outbox: outbox.clone(),
                    wake,
                }),
            );
        }
        let hub = self.clone();
        let who = id.clone();
        self.emit_for(g, json!({"ev":"open","id":id}));
        thread::spawn(move || {
            'send: while rx.recv().is_ok() {
                loop {
                    let pending = outbox.lock().unwrap().take();
                    let Some(mut queue) = pending else { break };
                    if enc.send(&mut copy, &batch(&mut queue)).is_err() {
                        break 'send;
                    }
                }
            }
            let _ = copy.shutdown(Shutdown::Both);
        });
        thread::spawn(move || {
            'read: while hub.alive(g) {
                let Ok(data) = dec.read(&mut sock) else { break };
                if server && data.len() > 128 * 1024 {
                    break;
                }
                let Some(list) = frames(&data) else { break };
                for item in list {
                    let Some(body) = expand(item) else {
                        break 'read;
                    };
                    hub.emit_for(g, json!({"ev":"data","id":who,"body":body}));
                }
            }
            {
                let mut peers = hub.peers.lock().unwrap();
                if !hub.alive(g) {
                    return;
                }
                peers.remove(&who);
            }
            hub.emit_for(g, json!({"ev":"close","id":who}));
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
        let listener = thread::spawn(move || {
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
                        hub.emit_for(g, json!({"ev":"error","message":e.to_string()}));
                        break;
                    }
                }
            }
        });
        *self.listener.lock().unwrap() = Some(listener);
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
                            hub.emit_for(g, json!({"ev":"error","message":e.to_string()}));
                        }
                    });
                }
            }
            "send" => {
                let peer = self.peers.lock().unwrap().get(id).cloned();
                if let Some(p) = peer {
                    let b = v["body"].as_str().unwrap_or("").as_bytes();
                    if b.len() > transport::MAX {
                        let _ = p.socket.shutdown(Shutdown::Both);
                        return Ok(());
                    }
                    let packet = compact(b);
                    let queued = p.outbox.lock().unwrap().push(packet);
                    // A full wake channel means the writer is already scheduled.
                    // At the hard limit close explicitly instead of losing a command.
                    if !queued || matches!(p.wake.try_send(()), Err(TrySendError::Disconnected(_)))
                    {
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
        out: Arc::new(Mutex::new(Box::new(BufWriter::new(output)))),
        peers: Default::default(),
        generation: Default::default(),
        pending: Default::default(),
        listener: Default::default(),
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

#[cfg(test)]
mod tests {
    use super::*;
    fn bulk_packet(kind: &str) -> Vec<u8> {
        let body = "x".repeat(Outbox::BULK);
        compact(format!(r#"{{"kind":"{kind}","msg":{{"data":"{body}"}}}}"#).as_bytes())
    }
    #[test]
    fn outbox_prioritizes_probes_without_reordering_bulk_or_starving_commands() {
        let mut queue = Outbox::default();
        let game = bulk_packet("game");
        let save = bulk_packet("save-block");
        let backup = bulk_packet("replica");
        let probe = compact(br#"{"kind":"probe","at":1,"day":3}"#);
        let ack = compact(br#"{"kind":"probe-ack","at":2,"report":null}"#);
        for packet in [&game, &save, &backup, &probe, &ack] {
            assert!(queue.push(packet.clone()));
        }
        for packet in [probe, game, ack, save, backup] {
            let remaining = queue.bytes - packet.len();
            assert_eq!(queue.take().unwrap(), [packet]);
            assert_eq!(queue.bytes, remaining);
        }
        assert_eq!(queue.bytes, 0);
        assert!(queue.take().is_none());
    }
    #[test]
    fn outbox_control_messages_and_unknown_kinds_block_priority() {
        for kind in ["hello", "welcome", "denied", "leave", "day-ready", "other"] {
            let mut queue = Outbox::default();
            let game = bulk_packet("game");
            let barrier = bulk_packet(kind);
            let probe = compact(br#"{"kind":"probe","at":5}"#);
            for packet in [&game, &barrier, &probe] {
                assert!(queue.push(packet.clone()));
            }
            assert_eq!(queue.take().unwrap(), [game]);
            assert_eq!(queue.take().unwrap(), [barrier]);
            assert_eq!(queue.take().unwrap(), [probe]);
        }
    }
    #[test]
    fn outbox_probe_spam_respects_size_and_queue_limits() {
        let mut queue = Outbox::default();
        let game = bulk_packet("game");
        let probe = compact(br#"{"kind":"probe","at":7}"#);
        let mut oversized = probe.clone();
        oversized.resize(Outbox::SMALL_PROBE + 1, b' ');
        assert!(queue.push(game.clone()));
        assert!(queue.push(oversized.clone()));
        assert_eq!(queue.take().unwrap(), std::slice::from_ref(&game));
        assert_eq!(queue.take().unwrap(), [oversized]);
        assert!(queue.push(game.clone()));
        for _ in 1..Outbox::LIMIT {
            assert!(queue.push(probe.clone()));
        }
        assert!(!queue.push(probe.clone()));
        assert_eq!(queue.take().unwrap(), std::slice::from_ref(&probe));
        assert!(queue.push(probe.clone()));
        assert_eq!(queue.take().unwrap(), [game]);
        while queue.take().is_some() {}
        assert_eq!(queue.bytes, 0);
        queue.bytes = Outbox::BYTE_LIMIT;
        assert!(!queue.push(probe));
    }
    #[test]
    fn outbox_replaces_only_metrics_and_keeps_command_order() {
        let mut queue = Outbox::default();
        for packet in [vec![1, 1], vec![5, 1], vec![2, 2], vec![5, 2]] {
            assert!(queue.push(packet));
        }
        assert_eq!(queue.bytes, 6);
        assert_eq!(queue.take().unwrap(), [vec![1, 1], vec![2, 2], vec![5, 2]]);
        assert_eq!(queue.bytes, 0);
        for _ in 0..Outbox::LIMIT {
            assert!(queue.push(vec![2]));
        }
        assert!(queue.push(vec![5, 3]));
        assert!(queue.push(compact(br#"{"kind":"lobby","action":"voice","audio":"x"}"#)));
        assert!(!queue.push(vec![1]));
        assert_eq!(queue.items.len(), Outbox::LIMIT);
    }
    #[test]
    fn listener_releases_port_before_reopening() {
        let hub = Hub {
            out: Arc::new(Mutex::new(Box::new(io::sink()))),
            peers: Default::default(),
            generation: Default::default(),
            pending: Default::default(),
            listener: Default::default(),
        };
        let addr = TcpListener::bind("127.0.0.1:0")
            .unwrap()
            .local_addr()
            .unwrap();
        let std::net::SocketAddr::V4(addr) = addr else {
            unreachable!()
        };
        hub.host(addr, [1; 16]).unwrap();
        hub.host(addr, [2; 16]).unwrap();
        hub.reset();
        assert!(TcpListener::bind(addr).is_ok());
    }
    #[test]
    fn header_roundtrip_and_batch_order() {
        let src = [
            r#"{"kind":"request","req":{"command":"clock.pulse","payload":{"dtSeconds":0}}}"#,
            r#"{"kind":"lobby","action":"chat","text":"Привет"}"#,
            r#"{"kind":"hello"}"#,
        ];
        let mut packets: Vec<_> = src.iter().map(|x| compact(x.as_bytes())).collect();
        assert!(packets[0].len() < src[0].len() / 2);
        let all = batch(&mut packets);
        let decoded = frames(&all)
            .unwrap()
            .into_iter()
            .map(|x| expand(x).unwrap())
            .collect::<Vec<_>>();
        assert_eq!(decoded, src);
        for n in 2..6 {
            assert!(frames(&all[..n]).is_none());
        }
        assert!(expand(&[29]).is_none());
    }
}
