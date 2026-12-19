mod app;
mod transport;
use std::{
    env, io,
    process::{Command, ExitCode, Stdio},
};
fn run() -> io::Result<i32> {
    if env::args().nth(1).as_deref() == Some("--transport") {
        app::serve(io::stdin(), io::stdout());
        return Ok(0);
    }
    let exe = env::current_exe()?;
    let root = exe.parent().unwrap();
    let runtime = root.join("runtime").join("node.exe");
    let script = root.join("web").join("main.cts");
    if !runtime.is_file() || !script.is_file() {
        return Err(io::Error::other("Распакуйте папку мода целиком."));
    }
    eprintln!(
        "Geoplanetical MULTIPLAYER {} • 1.2.8\nОставьте это окно открытым до выхода из игры.",
        env!("CARGO_PKG_VERSION")
    );
    let mut child = Command::new(runtime)
        .current_dir(root)
        .env_remove("NODE_OPTIONS")
        .env_remove("NODE_PATH")
        .arg("--max-old-space-size=4096")
        .arg(script)
        .args(env::args_os().skip(1))
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::inherit())
        .spawn()?;
    app::serve(child.stdout.take().unwrap(), child.stdin.take().unwrap());
    Ok(child.wait()?.code().unwrap_or(1))
}
// Only the outer launcher restarts. A delegated version hands the
// request back to the base launcher so it can resolve active.json again.
const RESTART: i32 = 75;
fn main() -> ExitCode {
    let delegated = env::args_os().skip(1).any(|arg| arg == "--here");
    let result = loop {
        match run() {
            Ok(RESTART) if delegated => return ExitCode::from(RESTART as u8),
            Ok(RESTART) => continue,
            result => break result,
        }
    };
    match result {
        Ok(0) => ExitCode::SUCCESS,
        r => {
            if let Err(e) = r {
                eprintln!("{e}")
            }
            if env::args().len() == 1 {
                eprintln!("Нажмите Enter для выхода.");
                let _ = io::stdin().read_line(&mut String::new());
            }
            ExitCode::FAILURE
        }
    }
}
