mod app;
mod transport;
use std::{
    env, io,
    process::{Command, ExitCode, Stdio},
};

// Also available when the bundled Node runtime or the web folder is missing.
struct Messages {
    unpack: &'static str,
    keep_open: &'static str,
    exit: &'static str,
}

fn messages() -> Messages {
    let args: Vec<_> = env::args_os().skip(1).collect();
    let requested = args
        .windows(2)
        .find(|a| a[0] == "--lang")
        .and_then(|a| a[1].to_str())
        .filter(|s| matches!(*s, "ru" | "en" | "de" | "zh"));
    let saved = env::var_os("LOCALAPPDATA")
        .map(std::path::PathBuf::from)
        .and_then(|dir| {
            std::fs::read_to_string(dir.join("Geoplanetical Coop").join("language.txt")).ok()
        })
        .unwrap_or_default();
    match requested.unwrap_or(saved.trim()) {
        "en" => Messages {
            unpack: "Extract the entire mod folder.",
            keep_open: "Keep this window open until you exit the game.",
            exit: "Press Enter to exit.",
        },
        "de" => Messages {
            unpack: "Entpacke den gesamten Modordner.",
            keep_open: "Lass dieses Fenster offen, bis du das Spiel beendest.",
            exit: "Zum Beenden die Eingabetaste drücken.",
        },
        "zh" => Messages {
            unpack: "请完整解压模组文件夹。",
            keep_open: "退出游戏前请保持此窗口打开。",
            exit: "按 Enter 键退出。",
        },
        _ => Messages {
            unpack: "Распакуйте папку мода целиком.",
            keep_open: "Оставьте это окно открытым до выхода из игры.",
            exit: "Нажмите Enter для выхода.",
        },
    }
}

fn run(labels: &Messages) -> io::Result<i32> {
    if env::args().nth(1).as_deref() == Some("--transport") {
        app::serve(io::stdin(), io::stdout());
        return Ok(0);
    }
    let exe = env::current_exe()?;
    let root = exe.parent().unwrap();
    let runtime = root.join("runtime").join("node.exe");
    let script = root.join("web").join("main.cts");
    if !runtime.is_file() || !script.is_file() {
        return Err(io::Error::other(labels.unpack));
    }
    eprintln!(
        "Geoplanetical MULTIPLAYER {} • 1.3.0\n{}",
        env!("CARGO_PKG_VERSION"),
        labels.keep_open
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
        match run(&messages()) {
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
                eprintln!("{}", messages().exit);
                let _ = io::stdin().read_line(&mut String::new());
            }
            ExitCode::FAILURE
        }
    }
}
