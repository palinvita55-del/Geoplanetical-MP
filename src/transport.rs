//! Each TCP connection has two authenticated streams. No routing id or executable
//! content comes from the network. A new challenge is used even after reconnects.
use flate2::{Compression, read::ZlibDecoder, write::ZlibEncoder};
use ring::{
    aead::{self, Aad, LessSafeKey, Nonce, UnboundKey},
    hmac,
    rand::{SecureRandom, SystemRandom},
};
use std::io::{self, Read, Write};
use std::net::{Shutdown, TcpStream};
use std::time::Duration;

pub const MAX: usize = 32 * 1024 * 1024;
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
    pub fn send(&mut self, s: &mut TcpStream, p: &[u8]) -> Result<()> {
        if p.len() > MAX {
            return Err(io::Error::other("Слишком большой пакет"));
        }
        let mut data = if p.len() >= (if self.congested { 512 } else { 2048 }) {
            let mut z = ZlibEncoder::new(
                vec![1],
                if self.congested {
                    Compression::new(4)
                } else {
                    Compression::fast()
                },
            );
            z.write_all(p)?;
            z.finish()?
        } else {
            let mut b = vec![0];
            b.extend_from_slice(p);
            b
        };
        let nonce = self.take()?;
        self.key
            .seal_in_place_append_tag(nonce, Aad::empty(), &mut data)
            .map_err(|_| invalid())?;
        let start = std::time::Instant::now();
        s.write_all(&(data.len() as u32).to_be_bytes())?;
        s.write_all(&data)?;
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
            Some((0, rest)) if rest.len() <= MAX => Ok(rest.to_owned()),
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
        |tag: u8| [b"Geoplanetical-Coop/1/27483098".as_slice(), &a, &b, &[tag]].concat();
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
            tx.send(&mut s, &[17; 100000]).unwrap();
            assert_eq!(rx.read(&mut s).unwrap(), b"done");
            assert!(rx.read(&mut s).is_err());
        });
        let mut s = TcpStream::connect(addr).unwrap();
        let (mut tx, mut rx) = handshake(&mut s, &k, false).unwrap();
        tx.send(&mut s, b"hello").unwrap();
        assert_eq!(rx.read(&mut s).unwrap(), vec![17; 100000]);
        tx.send(&mut s, b"done").unwrap();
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
