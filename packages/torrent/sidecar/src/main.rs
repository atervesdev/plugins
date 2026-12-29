//! Standalone stdio JSON-RPC torrent sidecar powered by `librqbit` v8.1.1.
//! Build with `cargo build --release` and copy `target/release/aterves-torrentd.exe`
//! into `plugins/packages/torrent/bin/aterves-torrentd.exe` before running `bun run build:all`.

use std::collections::HashMap;
use std::io::{self, BufRead, Write};
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;

use librqbit::api::TorrentIdOrHash;
use librqbit::{
    AddTorrent, AddTorrentOptions, ManagedTorrent, Session, SessionOptions, TorrentStatsState,
};
use serde::{Deserialize, Serialize};
use tokio::sync::{mpsc, Mutex};

#[derive(Debug, Deserialize)]
#[serde(tag = "cmd", rename_all = "snake_case")]
enum Command {
    AddMagnet {
        uri: String,
        #[serde(rename = "outputDir")]
        output_dir: String,
    },
    AddTorrentFile {
        path: String,
        #[serde(rename = "outputDir")]
        output_dir: String,
    },
    Pause {
        #[serde(rename = "infoHash")]
        info_hash: String,
    },
    Resume {
        #[serde(rename = "infoHash")]
        info_hash: String,
    },
    Recheck {
        #[serde(rename = "infoHash")]
        info_hash: String,
        #[serde(rename = "saveDir")]
        save_dir: String,
    },
    Remove {
        #[serde(rename = "infoHash")]
        info_hash: String,
    },
    Shutdown,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct TorrentSnapshot {
    info_hash: String,
    name: String,
    state: &'static str,
    progress: f64,
    total_bytes: u64,
    downloaded_bytes: u64,
    uploaded_bytes: u64,
    down_bps: u64,
    up_bps: u64,
    peers: usize,
    error: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct StatusEvent {
    #[serde(rename = "type")]
    kind: &'static str,
    torrents: Vec<TorrentSnapshot>,
    #[serde(skip_serializing_if = "Option::is_none")]
    message: Option<String>,
}

struct ManagedSource {
    uri_or_path: String,
    is_file: bool,
    output_dir: String,
}

fn emit(ev: &StatusEvent) {
    if let Ok(line) = serde_json::to_string(ev) {
        let mut out = io::stdout().lock();
        let _ = writeln!(out, "{line}");
        let _ = out.flush();
    }
}

fn parse_output_dir_arg() -> PathBuf {
    let args: Vec<String> = std::env::args().collect();
    let mut i = 1;
    while i < args.len() {
        if args[i] == "--output-dir" && i + 1 < args.len() {
            return PathBuf::from(&args[i + 1]);
        }
        i += 1;
    }
    std::env::current_dir().unwrap_or_else(|_| PathBuf::from("."))
}

fn map_torrent_state(state: TorrentStatsState, finished: bool) -> &'static str {
    match state {
        TorrentStatsState::Initializing => "checking",
        TorrentStatsState::Paused => "paused",
        TorrentStatsState::Error => "error",
        TorrentStatsState::Live => {
            if finished {
                "seeding"
            } else {
                "downloading"
            }
        }
    }
}

fn snapshot_torrents(session: &Arc<Session>) -> Vec<TorrentSnapshot> {
    session.with_torrents(|iter| {
        iter.map(|(_id, handle)| {
            let stats = handle.stats();
            let info_hash = handle.info_hash().as_string();
            let name = handle.name().unwrap_or_else(|| info_hash.clone());
            let total_bytes = stats.total_bytes;
            let downloaded_bytes = stats.progress_bytes;
            let progress = if total_bytes > 0 {
                (downloaded_bytes as f64 / total_bytes as f64).clamp(0.0, 1.0)
            } else if stats.finished {
                1.0
            } else {
                0.0
            };
            let (down_bps, up_bps, peers) = match &stats.live {
                Some(live) => {
                    let down = (live.download_speed.mbps * 125_000.0).max(0.0) as u64;
                    let up = (live.upload_speed.mbps * 125_000.0).max(0.0) as u64;
                    let peer_count = live.snapshot.peer_stats.live;
                    (down, up, peer_count)
                }
                None => (0, 0, 0),
            };
            TorrentSnapshot {
                info_hash,
                name,
                state: map_torrent_state(stats.state, stats.finished),
                progress,
                total_bytes,
                downloaded_bytes,
                uploaded_bytes: stats.uploaded_bytes,
                down_bps,
                up_bps,
                peers,
                error: stats.error.unwrap_or_default(),
            }
        })
        .collect()
    })
}

fn resolve_handle(session: &Arc<Session>, info_hash: &str) -> Option<Arc<ManagedTorrent>> {
    let id = TorrentIdOrHash::parse(info_hash.trim()).ok()?;
    session.get(id)
}

async fn add_source(
    session: &Arc<Session>,
    sources: &Arc<Mutex<HashMap<String, ManagedSource>>>,
    uri_or_path: String,
    is_file: bool,
    output_dir: String,
) -> Result<(), String> {
    let _ = std::fs::create_dir_all(&output_dir);
    let opts = AddTorrentOptions {
        overwrite: true,
        output_folder: Some(output_dir.clone()),
        ..Default::default()
    };

    let add = if is_file {
        let bytes = std::fs::read(&uri_or_path)
            .map_err(|e| format!("Failed reading .torrent file '{uri_or_path}': {e}"))?;
        AddTorrent::from_bytes(bytes)
    } else {
        AddTorrent::from_url(uri_or_path.clone())
    };

    let resp = session
        .add_torrent(add, Some(opts))
        .await
        .map_err(|e| format!("Failed adding torrent: {e}"))?;

    if let Some(handle) = resp.into_handle() {
        let hash = handle.info_hash().as_string().to_lowercase();
        sources.lock().await.insert(
            hash,
            ManagedSource {
                uri_or_path,
                is_file,
                output_dir,
            },
        );
    }
    Ok(())
}

#[tokio::main]
async fn main() {
    let default_output_dir = parse_output_dir_arg();
    let _ = std::fs::create_dir_all(&default_output_dir);

    let session = match Session::new(default_output_dir.clone()).await {
        Ok(s) => s,
        Err(first_err) => {
            let fallback_opts = SessionOptions {
                disable_dht_persistence: true,
                ..Default::default()
            };
            match Session::new_with_opts(default_output_dir.clone(), fallback_opts).await {
                Ok(s) => s,
                Err(err) => {
                    emit(&StatusEvent {
                        kind: "status",
                        torrents: Vec::new(),
                        message: Some(format!(
                            "Failed to initialize librqbit session ({first_err}; fallback failed: {err})"
                        )),
                    });
                    return;
                }
            }
        }
    };

    let sources: Arc<Mutex<HashMap<String, ManagedSource>>> = Arc::new(Mutex::new(HashMap::new()));

    emit(&StatusEvent {
        kind: "status",
        torrents: Vec::new(),
        message: Some(format!(
            "aterves-torrentd ready (librqbit, output: {})",
            default_output_dir.display()
        )),
    });

    // Dedicated stdin reader thread forwarding commands over async channel
    let (tx, mut rx) = mpsc::unbounded_channel::<Command>();
    std::thread::spawn(move || {
        let stdin = io::stdin();
        for line in stdin.lock().lines().map_while(Result::ok) {
            let trimmed = line.trim();
            if trimmed.is_empty() {
                continue;
            }
            if let Ok(cmd) = serde_json::from_str::<Command>(trimmed) {
                if tx.send(cmd).is_err() {
                    break;
                }
            }
        }
    });

    let mut ticker = tokio::time::interval(Duration::from_secs(1));

    loop {
        tokio::select! {
            _ = ticker.tick() => {
                let torrents = snapshot_torrents(&session);
                emit(&StatusEvent {
                    kind: "status",
                    torrents,
                    message: None,
                });
            }
            maybe_cmd = rx.recv() => {
                let Some(cmd) = maybe_cmd else {
                    break;
                };
                match cmd {
                    Command::Shutdown => {
                        break;
                    }
                    Command::AddMagnet { uri, output_dir } => {
                        let sess = Arc::clone(&session);
                        let srcs = Arc::clone(&sources);
                        tokio::spawn(async move {
                            if let Err(err) = add_source(&sess, &srcs, uri, false, output_dir).await {
                                emit(&StatusEvent {
                                    kind: "status",
                                    torrents: snapshot_torrents(&sess),
                                    message: Some(err),
                                });
                            } else {
                                emit(&StatusEvent {
                                    kind: "status",
                                    torrents: snapshot_torrents(&sess),
                                    message: None,
                                });
                            }
                        });
                    }
                    Command::AddTorrentFile { path, output_dir } => {
                        let sess = Arc::clone(&session);
                        let srcs = Arc::clone(&sources);
                        tokio::spawn(async move {
                            if let Err(err) = add_source(&sess, &srcs, path, true, output_dir).await {
                                emit(&StatusEvent {
                                    kind: "status",
                                    torrents: snapshot_torrents(&sess),
                                    message: Some(err),
                                });
                            } else {
                                emit(&StatusEvent {
                                    kind: "status",
                                    torrents: snapshot_torrents(&sess),
                                    message: None,
                                });
                            }
                        });
                    }
                    Command::Pause { info_hash } => {
                        if let Some(handle) = resolve_handle(&session, &info_hash) {
                            let _ = session.pause(&handle).await;
                        }
                    }
                    Command::Resume { info_hash } => {
                        if let Some(handle) = resolve_handle(&session, &info_hash) {
                            let _ = session.unpause(&handle).await;
                        }
                    }
                    Command::Recheck { info_hash, save_dir } => {
                        let key = info_hash.trim().to_lowercase();
                        let saved = sources.lock().await.remove(&key);
                        if let Ok(id) = TorrentIdOrHash::parse(info_hash.trim()) {
                            let _ = session.delete(id, false).await;
                        }
                        if let Some(src) = saved {
                            let target_dir = if save_dir.trim().is_empty() {
                                src.output_dir
                            } else {
                                save_dir
                            };
                            let sess = Arc::clone(&session);
                            let srcs = Arc::clone(&sources);
                            tokio::spawn(async move {
                                if let Err(err) = add_source(&sess, &srcs, src.uri_or_path, src.is_file, target_dir).await {
                                    emit(&StatusEvent {
                                        kind: "status",
                                        torrents: snapshot_torrents(&sess),
                                        message: Some(err),
                                    });
                                } else {
                                    emit(&StatusEvent {
                                        kind: "status",
                                        torrents: snapshot_torrents(&sess),
                                        message: None,
                                    });
                                }
                            });
                        }
                    }
                    Command::Remove { info_hash } => {
                        sources.lock().await.remove(&info_hash.trim().to_lowercase());
                        if let Ok(id) = TorrentIdOrHash::parse(info_hash.trim()) {
                            let _ = session.delete(id, false).await;
                        }
                    }
                }
            }
        }
    }
}
