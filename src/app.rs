use crate::transport::{self, FRAME_OVERHEAD, handshake, hex, random};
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
// An independently compressed slice stays binary on the network. The local
// protocol is still exact JSON with canonical, padded base64 in its final field.
// Unknown layouts fall back to the existing text format without modification.
const SLICE: u8 = 8;
const SLICE_HEAD: &[u8] = br#"{"kind":"slice","#;
const DATA_HEAD: &[u8] = br#","data":""#;
const DATA_TAIL: &[u8] = br#""}"#;
const MAX_META: usize = 1024;
const MAX_SLICE: usize = 64 * 1024;
const ALPHABET: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const BASE64: [u8; 256] = {
    let mut table = [255; 256];
    let mut i = 0;
    while i < 64 {
        table[ALPHABET[i] as usize] = i as u8;
        i += 1;
    }
    table
};
fn pack_slice(body: &[u8]) -> Option<Vec<u8>> {
    let body = body.strip_suffix(DATA_TAIL)?;
    let n = body
        .windows(DATA_HEAD.len())
        .take(MAX_META + 1)
        .position(|w| w == DATA_HEAD)?;
    let data = &body[n + DATA_HEAD.len()..];
    if data.is_empty() || !data.len().is_multiple_of(4) || data.len() > MAX_SLICE.div_ceil(3) * 4 {
        return None;
    }
    let pad = if data.ends_with(b"==") {
        2
    } else {
        usize::from(data.ends_with(b"="))
    };
    let len = data.len() / 4 * 3 - pad;
    if len > MAX_SLICE {
        return None;
    }
    let mut out = Vec::with_capacity(n + 3 + len + FRAME_OVERHEAD);
    out.push(SLICE);
    out.extend_from_slice(&(n as u16).to_be_bytes());
    out.extend_from_slice(&body[..n]);
    for (i, q) in data.as_chunks::<4>().0.iter().enumerate() {
        let last = (i + 1) * 4 == data.len();
        let a = BASE64[q[0] as usize];
        let b = BASE64[q[1] as usize];
        let c = if last && pad == 2 {
            0
        } else {
            BASE64[q[2] as usize]
        };
        let d = if last && pad != 0 {
            0
        } else {
            BASE64[q[3] as usize]
        };
        if a | b | c | d >= 64 || last && (pad == 2 && b & 15 != 0 || pad == 1 && c & 3 != 0) {
            return None;
        }
        out.extend_from_slice(&[(a << 2) | (b >> 4), (b << 4) | (c >> 2), (c << 6) | d]);
    }
    out.truncate(out.len() - pad);
    Some(out)
}
fn unpack_slice(packet: &[u8]) -> Option<String> {
    let n = u16::from_be_bytes(packet.get(1..3)?.try_into().ok()?) as usize;
    let raw = packet.get(3 + n..)?;
    if n > MAX_META || raw.is_empty() || raw.len() > MAX_SLICE {
        return None;
    }
    let mut out = Vec::with_capacity(n + 32 + raw.len().div_ceil(3) * 4);
    out.extend_from_slice(SLICE_HEAD);
    out.extend_from_slice(&packet[3..3 + n]);
    out.extend_from_slice(DATA_HEAD);
    for q in raw.chunks(3) {
        let a = q[0] as usize;
        let b = q.get(1).copied().unwrap_or_default() as usize;
        let c = q.get(2).copied().unwrap_or_default() as usize;
        out.extend_from_slice(&[
            ALPHABET[a >> 2],
            ALPHABET[((a & 3) << 4) | (b >> 4)],
            if q.len() > 1 {
                ALPHABET[((b & 15) << 2) | (c >> 6)]
            } else {
                b'='
            },
            if q.len() > 2 { ALPHABET[c & 63] } else { b'=' },
        ]);
    }
    out.extend_from_slice(DATA_TAIL);
    String::from_utf8(out).ok()
}
fn compact(data: &[u8]) -> Vec<u8> {
    if let Some(raw) = data.strip_prefix(SLICE_HEAD).and_then(pack_slice) {
        return raw;
    }
    for (i, prefix) in HEADERS.iter().enumerate() {
        if let Some(tail) = data.strip_prefix(*prefix) {
            let mut out = Vec::with_capacity(tail.len() + 1 + FRAME_OVERHEAD);
            out.push(i as u8 + 1);
            out.extend_from_slice(tail);
            return out;
        }
    }
    let mut out = Vec::with_capacity(data.len() + FRAME_OVERHEAD);
    out.extend_from_slice(data);
    out
}
fn expand(data: &[u8]) -> Option<std::borrow::Cow<'_, str>> {
    let tag = *data.first()?;
    if tag == SLICE {
        return unpack_slice(data).map(std::borrow::Cow::Owned);
    }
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
    let mut out = Vec::with_capacity(
        FRAME_OVERHEAD + 1 + items.iter().map(|data| data.len() + 4).sum::<usize>(),
    );
    out.push(0);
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

    fn voice(data: &[u8]) -> bool {
        data.starts_with(br#"{"kind":"voice","#) || data.starts_with(b"\x06\"voice\",")
    }

    fn batchable(data: &[u8]) -> bool {
        // A short final slice is still precompressed. Keep it independent.
        data.len() < Self::BULK && data.first() != Some(&SLICE)
    }

    fn push(&mut self, data: Vec<u8>) -> bool {
        // Metrics use header tag 5. Only the newest unsent sample is useful.
        let metrics = data.first() == Some(&5);
        if metrics && let Some(i) = self.items.iter().position(|v| v.first() == Some(&5)) {
            self.bytes -= self.items.remove(i).unwrap().len();
        }
        let voice = Self::voice(&data);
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
    // Only skip known bulk payloads and replaceable telemetry. Control messages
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
            if matches!(packet.first().copied(), Some(SLICE | 5)) || Self::voice(packet) {
                continue;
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
        if index == 0 && Self::batchable(&items[0]) {
            let mut size = 1 + 4 + items[0].len();
            while items.len() < 16
                && self
                    .items
                    .front()
                    .is_some_and(|v| Self::batchable(v) && size + 4 + v.len() <= 128 * 1024)
            {
                let next = self.items.pop_front().unwrap();
                self.bytes -= next.len();
                size += 4 + next.len();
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
// Build complete NDJSON records before taking the shared Node pipe lock.
// Borrow the expanded message, including large map payloads, instead of
// copying it through serde_json::Value for each local delivery.
fn append_data(lines: &mut Vec<u8>, id: &str, body: &str) {
    lines.reserve(body.len() + id.len() + 40);
    lines.extend_from_slice(br#"{"ev":"data","id":"#);
    serde_json::to_writer(&mut *lines, id).unwrap();
    lines.extend_from_slice(br#","body":"#);
    serde_json::to_writer(&mut *lines, body).unwrap();
    lines.extend_from_slice(b"}\n");
}
impl Hub {
    fn emit(&self, v: Value) {
        self.emit_for(self.generation.load(Ordering::SeqCst), v);
    }
    fn emit_for(&self, g: u64, v: Value) {
        let mut line = serde_json::to_vec(&v).unwrap();
        line.push(b'\n');
        self.write_for(g, &line);
    }
    fn write_for(&self, g: u64, lines: &[u8]) {
        let mut o = self.out.lock().unwrap();
        if !self.alive(g) {
            return;
        }
        let _ = o.write_all(lines);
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
                    let packet = batch(&mut queue);
                    let precompressed = packet.first() == Some(&SLICE);
                    if enc.send(&mut copy, packet, precompressed).is_err() {
                        break 'send;
                    }
                }
            }
            let _ = copy.shutdown(Shutdown::Both);
        });
        thread::spawn(move || {
            let mut lines = Vec::new();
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
                    append_data(&mut lines, &who, &body);
                }
                hub.write_for(g, &lines);
                if lines.capacity() > 256 * 1024 {
                    lines = Vec::new();
                } else {
                    lines.clear();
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
    fn slice(text: &str) -> Vec<u8> {
        format!(r#"{{"kind":"slice","id":9,"index":4,"lane":"state","last":true,"data":"{text}"}}"#)
            .into_bytes()
    }

    #[test]
    fn binary_slices_preserve_local_json_and_decode_known_bytes() {
        for (encoded, raw) in [
            ("Zg==", b"f".as_slice()),
            ("Zm8=", b"fo"),
            ("Zm9v", b"foo"),
            ("Zm9vYmFy", b"foobar"),
            ("APv//g==", b"\x00\xfb\xff\xfe"),
        ] {
            let body = slice(encoded);
            let data = compact(&body);
            assert_eq!(data[0], SLICE);
            assert!(data.ends_with(raw));
            assert_eq!(expand(&data).unwrap().as_bytes(), body);
        }
        for len in [1, 2, 3, 300, 8191, 16384, 16385, MAX_SLICE] {
            let meta = br#""id":"abc","index":12,"lane":0,"last":false"#;
            let mut packet = vec![SLICE, 0, meta.len() as u8];
            packet.extend_from_slice(meta);
            packet.extend((0..len).map(|i| (i % 256) as u8));
            let text = expand(&packet).unwrap();
            let parsed: Value = serde_json::from_str(&text).unwrap();
            assert_eq!(parsed["data"].as_str().unwrap().len(), len.div_ceil(3) * 4);
            assert_eq!(compact(text.as_bytes()), packet);
        }
    }

    #[test]
    fn unknown_slice_text_is_preserved_and_invalid_binary_is_rejected() {
        for encoded in [
            "", "AA", "YmE!", "AAA==", "AA=A", "AQB=", "AP==", "AA==AAAA", "AAAA____",
        ] {
            let body = slice(encoded);
            assert_eq!(compact(&body), body);
        }
        let large = slice(&"AAAA".repeat(MAX_SLICE.div_ceil(3)));
        assert_eq!(compact(&large), large);
        let other = br#"{"kind":"slice","data":"YWJj","index":2}"#;
        assert_eq!(compact(other), other);
        for packet in [
            &[SLICE][..],
            &[SLICE, 0, 0],
            &[SLICE, 0, 2, 1],
            &[SLICE, 0, 1, 255, 1],
        ] {
            assert!(expand(packet).is_none());
        }
        let mut large = vec![SLICE, 0, 0];
        large.resize(MAX_SLICE + 4, 0);
        assert!(expand(&large).is_none());
    }

    #[test]
    fn short_slices_stay_separate_and_probes_get_one_turn() {
        let mut queue = Outbox::default();
        let small = compact(&slice("YQ=="));
        let metrics = compact(br#"{"kind":"metrics","records":[]}"#);
        let probe = compact(br#"{"kind":"probe","at":1}"#);
        let ack = compact(br#"{"kind":"probe-ack","at":1}"#);
        let receipt = compact(br#"{"kind":"slice-ack","id":1,"index":4}"#);
        for p in [&metrics, &small, &probe, &ack, &receipt] {
            assert!(queue.push(p.clone()));
        }
        for p in [probe, metrics, ack, small, receipt] {
            assert_eq!(queue.take().unwrap(), [p]);
        }
        assert_eq!(queue.bytes, 0);
    }

    #[test]
    fn batch_bound_matches_host_and_local_records_are_escaped() {
        let mut queue = Outbox::default();
        for _ in 0..16 {
            assert!(queue.push(vec![b'x'; 8191]));
        }
        let first = batch(&mut queue.take().unwrap());
        assert!(first.len() <= 128 * 1024);
        assert_eq!(frames(&first).unwrap().len(), 15);
        assert_eq!(queue.take().unwrap().len(), 1);
        let mut lines = vec![];
        let body = "{\"name\":\"Мир\"}\n\t";
        append_data(&mut lines, "peer", body);
        append_data(&mut lines, "host", "other");
        let records = std::str::from_utf8(&lines)
            .unwrap()
            .lines()
            .map(|s| serde_json::from_str::<Value>(s).unwrap())
            .collect::<Vec<_>>();
        assert_eq!(
            records,
            [
                json!({"ev":"data","id":"peer","body":body}),
                json!({"ev":"data","id":"host","body":"other"})
            ]
        );
    }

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
