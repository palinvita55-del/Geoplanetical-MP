//! Each TCP connection has two authenticated streams. No routing id or executable
//! content comes from the network. A new challenge is used even after reconnects.
use flate2::{Compression, read::ZlibDecoder, write::ZlibEncoder};
use ring::{
    aead::{self, Aad, LessSafeKey, Nonce, UnboundKey},
    hmac,
    rand::{SecureRandom, SystemRandom},
};
use std::io::{self, IoSlice, Read, Write};
use std::net::{Shutdown, TcpStream};
use std::time::Duration;

pub const MAX: usize = 32 * 1024 * 1024;
// Space to reserve in outgoing buffers for the codec byte and the existing tag.
pub const FRAME_OVERHEAD: usize = 1 + 16;
type Result<T> = io::Result<T>;
fn invalid() -> io::Error {
    io::Error::other("Неверный код или несовместимая версия")
}
pub fn random<const N: usize>() -> [u8; N] {
    let mut b = [0; N];
    SystemRandom::new().fill(&mut b).expect("System RNG");
    b
}
pub fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02X}")).collect()
}
pub fn parse(input: &str) -> Result<[u8; 16]> {
    let mut key = [0; 16];
    let txt = input.trim().replace([' ', '-'], "");
    if txt.len() != 32 || !txt.is_ascii() {
        return Err(invalid());
    }
    for (i, b) in key.iter_mut().enumerate() {
        *b = u8::from_str_radix(&txt[2 * i..2 * i + 2], 16).map_err(|_| invalid())?;
    }
    Ok(key)
}
// TCP_NODELAY is enabled. Submit the header and body together so even tiny
// replies don't need a separate four-byte write. Preserve partial writes.
fn write_frame(out: &mut impl Write, data: &[u8]) -> Result<()> {
    let prefix = (data.len() as u32).to_be_bytes();
    let mut pending = &mut [IoSlice::new(&prefix), IoSlice::new(data)][..];
    while !pending.is_empty() {
        match out.write_vectored(pending) {
            Ok(0) => return Err(io::ErrorKind::WriteZero.into()),
            Ok(n) => IoSlice::advance_slices(&mut pending, n),
            Err(e) if e.kind() == io::ErrorKind::Interrupted => continue,
            Err(e) => return Err(e),
        }
    }
    Ok(())
}
pub struct Cipher {
    key: LessSafeKey,
    seq: u64,
    congested: bool,
}
impl Cipher {
    fn take(&mut self) -> Result<Nonce> {
        self.seq = self.seq.checked_add(1).ok_or_else(invalid)?;
        let mut b = [0; 12];
        b[4..].copy_from_slice(&self.seq.to_be_bytes());
        Ok(Nonce::assume_unique_for_key(b))
    }
    pub fn send(&mut self, s: &mut TcpStream, mut p: Vec<u8>, precompressed: bool) -> Result<()> {
        if p.len() > MAX {
            return Err(io::Error::other("Слишком большой пакет"));
        }
        let mut data = if !precompressed && p.len() >= (if self.congested { 512 } else { 2048 }) {
            let mut z = ZlibEncoder::new(
                vec![1],
                if self.congested {
                    Compression::new(4)
                } else {
                    Compression::fast()
                },
            );
            z.write_all(&p)?;
            z.finish()?
        } else {
            // Owned buffer: slices reserve these bytes when base64 is removed.
            p.reserve(1 + aead::AES_256_GCM.tag_len());
            p.insert(0, 0);
            p
        };
        let nonce = self.take()?;
        self.key
            .seal_in_place_append_tag(nonce, Aad::empty(), &mut data)
            .map_err(|_| invalid())?;
        let start = std::time::Instant::now();
        write_frame(s, &data)?;
        if data.len() > 16384 {
            self.congested = start.elapsed().as_millis() > 12;
        }
        Ok(())
    }
    pub fn read(&mut self, s: &mut TcpStream) -> Result<Vec<u8>> {
        let mut h = [0; 4];
        s.read_exact(&mut h)?;
        let len = u32::from_be_bytes(h) as usize;
        if !(17..=MAX + 262144).contains(&len) {
            return Err(invalid());
        }
        let mut b = vec![0; len];
        s.read_exact(&mut b)?;
        let nonce = self.take()?;
        let data = self
            .key
            .open_in_place(nonce, Aad::empty(), &mut b)
            .map_err(|_| invalid())?;
        match data.split_first() {
            Some((0, rest)) if rest.len() <= MAX => {
                let n = rest.len();
                b.copy_within(1..1 + n, 0);
                b.truncate(n);
                Ok(b)
            }
            Some((1, rest)) => {
                let mut out = Vec::new();
                ZlibDecoder::new(rest)
                    .take(MAX as u64 + 1)
                    .read_to_end(&mut out)?;
                if out.len() > MAX {
                    return Err(invalid());
                }
                Ok(out)
            }
            _ => Err(invalid()),
        }
    }
}
pub fn handshake(s: &mut TcpStream, key: &[u8], host: bool) -> Result<(Cipher, Cipher)> {
    s.set_nodelay(true)?;
    s.set_read_timeout(Some(Duration::from_secs(8)))?;
    s.set_write_timeout(Some(Duration::from_secs(15)))?;
    let local = random::<32>();
    let mut remote = [0; 32];
    s.write_all(&local)?;
    s.read_exact(&mut remote)?;
    let (a, b) = if host {
        (local, remote)
    } else {
        (remote, local)
    };
    let key = hmac::Key::new(hmac::HMAC_SHA256, key);
    let transcript =
        |tag: u8| [b"Geoplanetical-Coop/1/27533061".as_slice(), &a, &b, &[tag]].concat();
    let tx = if host { 1 } else { 2 };
    let rx = 3 - tx;
    s.write_all(hmac::sign(&key, &transcript(tx)).as_ref())?;
    let mut mac = [0; 32];
    s.read_exact(&mut mac)?;
    if hmac::verify(&key, &transcript(rx), &mac).is_err() {
        let _ = s.shutdown(Shutdown::Both);
        return Err(invalid());
    }
    let make = |side: u8| {
        let material = hmac::sign(&key, &transcript(10 + side));
        let k = UnboundKey::new(&aead::AES_256_GCM, material.as_ref()).unwrap();
        Cipher {
            key: LessSafeKey::new(k),
            seq: 0,
            congested: false,
        }
    };
    s.set_read_timeout(Some(Duration::from_secs(90)))?;
    Ok((make(tx), make(rx)))
}
#[cfg(test)]
mod tests {
    use super::*;
    use std::net::TcpListener;
    #[test]
    fn write_frame_groups_prefix_and_handles_short_writes() {
        struct Sink {
            limit: usize,
            writes: usize,
            bytes: Vec<u8>,
        }
        impl Write for Sink {
            fn write(&mut self, _: &[u8]) -> Result<usize> {
                panic!("expected a vectored write")
            }
            fn write_vectored(&mut self, slices: &[IoSlice<'_>]) -> Result<usize> {
                self.writes += 1;
                if self.limit == 3 && self.writes == 1 {
                    return Err(io::ErrorKind::Interrupted.into());
                }
                let before = self.bytes.len();
                self.bytes.extend(
                    slices
                        .iter()
                        .flat_map(|slice| slice.iter())
                        .take(self.limit),
                );
                Ok(self.bytes.len() - before)
            }
            fn flush(&mut self) -> Result<()> {
                Ok(())
            }
        }
        for (limit, expected_writes) in [(16, 1), (3, 4), (0, 1)] {
            let mut sink = Sink {
                limit,
                writes: 0,
                bytes: Vec::new(),
            };
            let result = write_frame(&mut sink, b"hello");
            if limit == 0 {
                assert_eq!(result.unwrap_err().kind(), io::ErrorKind::WriteZero);
            } else {
                result.unwrap();
                assert_eq!(sink.bytes, b"\x00\x00\x00\x05hello");
            }
            assert_eq!(sink.writes, expected_writes);
        }
    }
    #[test]
    fn precompressed_frame_does_not_run_zlib_again() {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = l.local_addr().unwrap();
        let k = random::<16>();
        let th = std::thread::spawn(move || {
            let (mut s, _) = l.accept().unwrap();
            let (mut tx, _) = handshake(&mut s, &k, true).unwrap();
            tx.congested = true;
            tx.send(&mut s, vec![8; 16384], true).unwrap();
            tx.send(&mut s, vec![1; 16384], false).unwrap();
        });
        let mut s = TcpStream::connect(addr).unwrap();
        let (_, mut rx) = handshake(&mut s, &k, false).unwrap();
        let mut h = [0; 4];
        assert_eq!(s.peek(&mut h).unwrap(), 4);
        assert_eq!(u32::from_be_bytes(h) as usize, 16384 + FRAME_OVERHEAD);
        assert_eq!(rx.read(&mut s).unwrap(), vec![8; 16384]);
        assert_eq!(rx.read(&mut s).unwrap(), vec![1; 16384]);
        th.join().unwrap()
    }
    #[test]
    fn roundtrip() {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = l.local_addr().unwrap();
        let k = random::<16>();
        assert_eq!(parse(&hex(&k)).unwrap(), k);
        assert!(parse("wrong").is_err());
        let th = std::thread::spawn(move || {
            let (mut s, _) = l.accept().unwrap();
            let (mut tx, mut rx) = handshake(&mut s, &k, true).unwrap();
            assert_eq!(rx.read(&mut s).unwrap(), b"hello");
            tx.send(&mut s, vec![17; 100000], false).unwrap();
            assert_eq!(rx.read(&mut s).unwrap(), b"done");
            assert!(rx.read(&mut s).is_err());
        });
        let mut s = TcpStream::connect(addr).unwrap();
        let (mut tx, mut rx) = handshake(&mut s, &k, false).unwrap();
        tx.send(&mut s, b"hello".to_vec(), false).unwrap();
        assert_eq!(rx.read(&mut s).unwrap(), vec![17; 100000]);
        tx.send(&mut s, b"done".to_vec(), false).unwrap();
        s.write_all(&17u32.to_be_bytes()).unwrap();
        s.write_all(&[0; 17]).unwrap();
        th.join().unwrap()
    }
    #[test]
    fn reject_wrong_join_code() {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = l.local_addr().unwrap();
        let th = std::thread::spawn(move || {
            let (mut s, _) = l.accept().unwrap();
            assert!(handshake(&mut s, &[12; 16], true).is_err())
        });
        let mut s = TcpStream::connect(addr).unwrap();
        assert!(handshake(&mut s, &[23; 16], false).is_err());
        th.join().unwrap()
    }
}
