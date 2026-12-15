use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

/// Minimal structured logger: timestamped lines in `{app_data}/minerva.log`.
/// No external dependency; the file is capped and trimmed on init.
pub struct Logger {
    path: PathBuf,
    inner: Mutex<()>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Level {
    Debug,
    Info,
    Warn,
    Error,
}

impl Level {
    pub fn as_str(self) -> &'static str {
        match self {
            Level::Debug => "DEBUG",
            Level::Info => "INFO",
            Level::Warn => "WARN",
            Level::Error => "ERROR",
        }
    }
}

impl Logger {
    pub fn init(data_dir: &Path) -> Result<Self, String> {
        let path = data_dir.join("minerva.log");
        if let Ok(meta) = fs::metadata(&path) {
            const MAX_BYTES: u64 = 2 * 1024 * 1024;
            if meta.len() > MAX_BYTES {
                let text = fs::read_to_string(&path).unwrap_or_default();
                let tail: String = text.chars().rev().take(MAX_BYTES as usize).collect::<Vec<_>>()
                    .into_iter().rev().collect();
                let _ = fs::write(&path, tail);
            }
        }
        let logger = Self { path, inner: Mutex::new(()) };
        logger.log(Level::Info, "MINERVA starting");
        Ok(logger)
    }

    pub fn log(&self, level: Level, message: &str) {
        let _guard = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        let ts = chrono_like_timestamp();
        let line = format!("{} [{}] {}\n", ts, level.as_str(), message.replace('\n', " "));
        if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(&self.path) {
            let _ = file.write_all(line.as_bytes());
        }
        eprintln!("{}", line.trim_end());
    }

    pub fn tail(&self, lines: usize) -> Vec<String> {
        let text = fs::read_to_string(&self.path).unwrap_or_default();
        text.lines().rev().take(lines).map(|s| s.to_string()).collect::<Vec<_>>()
            .into_iter().rev().collect()
    }
}

fn chrono_like_timestamp() -> String {
    let secs = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);
    let days = secs.div_euclid(86_400);
    let rem = secs.rem_euclid(86_400);
    let (year, month, day) = civil_from_days(days);
    format!(
        "{:04}-{:02}-{:02}T{:02}:{:02}:{:02}Z",
        year, month, day, rem / 3600, (rem % 3600) / 60, rem % 60
    )
}

fn civil_from_days(z: i64) -> (i64, i64, i64) {
    let z = z + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = mp + if mp < 10 { 3 } else { -9 };
    (y + if m <= 2 { 1 } else { 0 }, m, d)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn timestamp_is_iso_like() {
        let ts = chrono_like_timestamp();
        assert_eq!(ts.len(), 20);
        assert!(ts.ends_with('Z'));
        assert!(ts.chars().nth(4) == Some('-'));
    }

    #[test]
    fn logger_writes_and_reads_tail() {
        let dir = std::env::temp_dir().join(format!("minerva-log-test-{}", std::process::id()));
        let _ = fs::create_dir_all(&dir);
        let logger = Logger::init(&dir).unwrap();
        logger.log(Level::Warn, "something happened");
        logger.log(Level::Error, "line1\nline2");
        let tail = logger.tail(10);
        assert!(tail.iter().any(|l| l.contains("[WARN] something happened")));
        assert!(tail.iter().any(|l| l.contains("line1 line2")));
        let _ = fs::remove_dir_all(&dir);
    }
}
