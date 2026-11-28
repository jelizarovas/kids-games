use reqwest::blocking::Client;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    collections::{HashSet, VecDeque},
    fs,
    io::{Read, Write},
    path::{Component, Path, PathBuf},
    sync::{atomic::{AtomicBool, Ordering}, Arc, Mutex},
    time::Duration,
};

#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct Asset {
    pub path: String,
    pub url: String,
    pub bytes: u64,
    pub sha256: String,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct Game {
    pub id: String,
    pub name: String,
    pub source: String,
    pub files: Vec<Asset>,
    pub bytes: u64,
}

#[derive(Deserialize)]
struct Catalog { games: Vec<Game> }

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Progress {
    pub id: String,
    pub name: String,
    pub status: String,
    pub downloaded_bytes: u64,
    pub total_bytes: u64,
    pub completed_files: usize,
    pub total_files: usize,
    pub error: Option<String>,
}

pub struct Library {
    pub games: Vec<Game>,
    pub root: PathBuf,
    pub origin: String,
    pub token: String,
    pub running: AtomicBool,
    pub cancelled: AtomicBool,
    progress: Mutex<Vec<Progress>>,
}

pub fn safe_path(value: &str) -> bool {
    !value.is_empty() && !value.contains(['\\', ':', '\0']) &&
        value.split('/').all(|part| !part.is_empty() && part != "." && part != "..") &&
        Path::new(value).components().all(|part| matches!(part, Component::Normal(_)))
}

fn fingerprint(game: &Game) -> String {
    format!("{:x}", Sha256::digest(serde_json::to_vec(game).expect("catalog serialization")))
}

fn verified(path: &Path, asset: &Asset) -> bool {
    let Ok(mut file) = fs::File::open(path) else { return false };
    if file.metadata().map(|m| m.len()).unwrap_or(u64::MAX) != asset.bytes { return false; }
    let mut hash = Sha256::new();
    let mut buffer = [0; 65536];
    loop {
        match file.read(&mut buffer) {
            Ok(0) => break,
            Ok(count) => hash.update(&buffer[..count]),
            Err(_) => return false,
        }
    }
    format!("{:x}", hash.finalize()) == asset.sha256
}

impl Library {
    pub fn new(root: PathBuf, origin: String, token: String) -> Result<Self, String> {
        let catalog: Catalog = serde_json::from_str(include_str!("../catalog.json")).map_err(|e| e.to_string())?;
        fs::create_dir_all(&root).map_err(|e| e.to_string())?;
        let mut ids = HashSet::new();
        for game in &catalog.games {
            if !safe_path(&game.id) || game.id.contains('/') || !ids.insert(&game.id) {
                return Err("Invalid game id in catalog".into());
            }
            let mut paths = HashSet::new();
            for asset in &game.files {
                if !safe_path(&asset.path) || !paths.insert(&asset.path) || asset.sha256.len() != 64 || !asset.url.starts_with("https://") {
                    return Err(format!("Invalid file in {}", game.name));
                }
            }
        }
        let library = Self { games: catalog.games, root, origin, token, running: AtomicBool::new(false), cancelled: AtomicBool::new(false), progress: Mutex::new(Vec::new()) };
        let progress = library.games.iter().map(|game| {
            let ready = library.is_ready(game);
            let downloaded: Vec<_> = game.files.iter().filter(|f| library.root.join(&game.id).join(&f.path).metadata().map(|m| m.len() == f.bytes).unwrap_or(false)).collect();
            Progress { id: game.id.clone(), name: game.name.clone(), status: if ready { "ready" } else if downloaded.is_empty() { "available" } else { "paused" }.into(), downloaded_bytes: downloaded.iter().map(|f| f.bytes).sum(), total_bytes: game.bytes, completed_files: downloaded.len(), total_files: game.files.len(), error: None }
        }).collect();
        *library.progress.lock().unwrap() = progress;
        Ok(library)
    }

    pub fn is_ready(&self, game: &Game) -> bool {
        let dir = self.root.join(&game.id);
        fs::read_to_string(dir.join(".ready")).map(|value| value == fingerprint(game)).unwrap_or(false) &&
            game.files.iter().all(|asset| dir.join(&asset.path).metadata().map(|m| m.is_file() && m.len() == asset.bytes).unwrap_or(false))
    }

    pub fn snapshot(&self) -> Vec<Progress> { self.progress.lock().unwrap().clone() }

    fn update(&self, id: &str, change: impl FnOnce(&mut Progress)) {
        if let Some(progress) = self.progress.lock().unwrap().iter_mut().find(|p| p.id == id) { change(progress); }
    }

    pub fn game_url(&self, id: &str) -> Result<String, String> {
        let game = self.games.iter().find(|g| g.id == id).ok_or("Unknown game")?;
        if !self.is_ready(game) { return Err("Download this game before playing offline.".into()); }
        Ok(format!("{}/{}/games/{}/index.html", self.origin, self.token, id))
    }

    pub fn remove(&self, id: &str) -> Result<(), String> {
        if self.running.compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst).is_err() { return Err("Stop downloads before removing a game.".into()); }
        let result = (|| {
            self.games.iter().find(|g| g.id == id).ok_or("Unknown game")?;
            let dir = self.root.join(id);
            if dir.exists() {
                let canonical = dir.canonicalize().map_err(|e| e.to_string())?;
                let root = self.root.canonicalize().map_err(|e| e.to_string())?;
                if canonical.parent() != Some(root.as_path()) { return Err("Invalid game directory".into()); }
                fs::remove_dir_all(canonical).map_err(|e| e.to_string())?;
            }
            self.update(id, |p| { p.status = "available".into(); p.downloaded_bytes = 0; p.completed_files = 0; p.error = None; });
            Ok(())
        })();
        self.running.store(false, Ordering::SeqCst);
        result
    }

    pub fn download(self: &Arc<Self>, ids: Vec<String>, report: impl Fn(Vec<Progress>) + Send + Sync + 'static) -> Result<(), String> {
        if ids.is_empty() || ids.iter().any(|id| !self.games.iter().any(|g| &g.id == id)) { return Err("Choose known games to download.".into()); }
        if self.running.compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst).is_err() { return Err("A download is already running.".into()); }
        self.cancelled.store(false, Ordering::SeqCst);
        let library = Arc::clone(self);
        for id in &ids { self.update(id, |p| { p.status = "queued".into(); p.error = None; }); }
        report(self.snapshot());
        std::thread::spawn(move || {
            let client = Client::builder().connect_timeout(Duration::from_secs(15)).timeout(Duration::from_secs(90)).user_agent("SesameGames/0.1 personal-offline-downloader").build();
            match client {
                Ok(client) => for id in &ids {
                    if library.cancelled.load(Ordering::SeqCst) { break; }
                    let game = library.games.iter().find(|g| &g.id == id).unwrap();
                    library.update(id, |p| { p.status = "downloading".into(); p.downloaded_bytes = 0; p.completed_files = 0; });
                    report(library.snapshot());
                    let dir = library.root.join(id);
                    let _ = fs::remove_file(dir.join(".ready"));
                    let queue = Mutex::new(game.files.iter().collect::<VecDeque<_>>());
                    let errors = Mutex::new(Vec::new());
                    std::thread::scope(|scope| {
                        for _ in 0..4 {
                            let client = &client;
                            let library = &library;
                            let report = &report;
                            let queue = &queue;
                            let errors = &errors;
                            let dir = &dir;
                            scope.spawn(move || loop {
                                if library.cancelled.load(Ordering::SeqCst) { break; }
                                let Some(asset) = queue.lock().unwrap().pop_front() else { break; };
                                match download_file(client, dir, asset, &library.cancelled) {
                                    Ok(()) => library.update(id, |p| { p.downloaded_bytes += asset.bytes; p.completed_files += 1; }),
                                    Err(error) => { errors.lock().unwrap().push(error); break; }
                                }
                                report(library.snapshot());
                            });
                        }
                    });
                    let error = errors.into_inner().unwrap().into_iter().next();
                    let cancelled = library.cancelled.load(Ordering::SeqCst);
                    let complete = library.snapshot().iter().find(|p| &p.id == id).map(|p| p.completed_files == game.files.len()).unwrap_or(false);
                    let result = if !cancelled && error.is_none() && complete {
                        fs::create_dir_all(&dir).and_then(|_| fs::write(dir.join(".ready"), fingerprint(game))).map_err(|e| e.to_string())
                    } else { Err(error.unwrap_or_else(|| "Download paused. Resume to finish.".into())) };
                    library.update(id, |p| match result {
                        Ok(()) => p.status = "ready".into(),
                        Err(message) => { p.status = if cancelled { "paused" } else { "error" }.into(); p.error = Some(message); }
                    });
                    report(library.snapshot());
                },
                Err(error) => for id in &ids { library.update(id, |p| { p.status = "error".into(); p.error = Some(error.to_string()); }); }
            }
            for id in &ids { library.update(id, |p| if p.status == "queued" { p.status = "paused".into(); }); }
            library.running.store(false, Ordering::SeqCst);
            report(library.snapshot());
        });
        Ok(())
    }
}

pub fn download_file(client: &Client, dir: &Path, asset: &Asset, cancelled: &AtomicBool) -> Result<(), String> {
    if !safe_path(&asset.path) { return Err("Unsafe download path".into()); }
    let destination = dir.join(&asset.path);
    if verified(&destination, asset) { return Ok(()); }
    fs::create_dir_all(destination.parent().unwrap()).map_err(|e| e.to_string())?;
    let temporary = destination.with_file_name(format!("{}.part", destination.file_name().unwrap().to_string_lossy()));
    let mut last_error = String::new();
    for _ in 0..3 {
        if cancelled.load(Ordering::SeqCst) { return Err("Download paused".into()); }
        let result = (|| {
            let mut response = client.get(&asset.url).send().and_then(|r| r.error_for_status()).map_err(|e| e.to_string())?;
            let mut file = fs::File::create(&temporary).map_err(|e| e.to_string())?;
            let mut hash = Sha256::new();
            let mut bytes = 0;
            let mut buffer = [0; 65536];
            loop {
                if cancelled.load(Ordering::SeqCst) { return Err("Download paused".into()); }
                let count = response.read(&mut buffer).map_err(|e| e.to_string())?;
                if count == 0 { break; }
                bytes += count as u64;
                if bytes > asset.bytes { return Err("PBS returned a different file size. Update the app's game catalog.".into()); }
                hash.update(&buffer[..count]);
                file.write_all(&buffer[..count]).map_err(|e| e.to_string())?;
            }
            if bytes != asset.bytes || format!("{:x}", hash.finalize()) != asset.sha256 { return Err("File verification failed. Retry the download.".into()); }
            file.sync_all().map_err(|e| e.to_string())?;
            drop(file);
            fs::rename(&temporary, &destination).map_err(|e| e.to_string())?;
            Ok(())
        })();
        match result { Ok(()) => return Ok(()), Err(error) => last_error = error }
    }
    let _ = fs::remove_file(temporary);
    Err(format!("{}: {}", asset.path, last_error))
}

#[cfg(test)]
mod tests {
    use super::*;
    use tiny_http::{Response, Server};

    fn directory() -> PathBuf {
        let dir = std::env::temp_dir().join(format!("sesame-test-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn rejects_paths_that_escape_the_game_directory() {
        for path in ["", "../index.html", "a/../b", "C:/file", "a\\b", "/index.html", "a//b", "./a"] { assert!(!safe_path(path), "{path}"); }
        assert!(safe_path("assets/images/a@2x.png"));
    }

    #[test]
    fn verifies_resumes_and_repairs_downloads() {
        let server = Server::http("127.0.0.1:0").unwrap();
        let url = format!("http://{}/asset", server.server_addr());
        let worker = std::thread::spawn(move || {
            for request in server.incoming_requests().take(2) { request.respond(Response::from_data(b"abc".to_vec())).unwrap(); }
        });
        let asset = Asset { path: "folder/asset.txt".into(), url, bytes: 3, sha256: format!("{:x}", Sha256::digest(b"abc")) };
        let dir = directory();
        let client = Client::new();
        let cancelled = AtomicBool::new(false);
        download_file(&client, &dir, &asset, &cancelled).unwrap();
        // This must reuse the verified file, without a second HTTP request.
        download_file(&client, &dir, &asset, &cancelled).unwrap();
        fs::write(dir.join(&asset.path), b"bad").unwrap();
        download_file(&client, &dir, &asset, &cancelled).unwrap();
        assert_eq!(fs::read(dir.join(&asset.path)).unwrap(), b"abc");
        worker.join().unwrap();
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn rejects_changed_assets_and_does_not_publish_partial_files() {
        let server = Server::http("127.0.0.1:0").unwrap();
        let url = format!("http://{}/asset", server.server_addr());
        let worker = std::thread::spawn(move || {
            for request in server.incoming_requests().take(3) { request.respond(Response::from_data(b"bad".to_vec())).unwrap(); }
        });
        let asset = Asset { path: "asset.txt".into(), url, bytes: 3, sha256: format!("{:x}", Sha256::digest(b"abc")) };
        let dir = directory();
        assert!(download_file(&Client::new(), &dir, &asset, &AtomicBool::new(false)).is_err());
        assert!(!dir.join(&asset.path).exists());
        assert!(!dir.join("asset.txt.part").exists());
        worker.join().unwrap();
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn cancellation_never_marks_a_file_complete() {
        let dir = directory();
        let asset = Asset { path: "asset.txt".into(), url: "http://127.0.0.1:1/never-requested".into(), bytes: 1, sha256: "0".repeat(64) };
        assert!(download_file(&Client::new(), &dir, &asset, &AtomicBool::new(true)).is_err());
        assert!(!dir.join(&asset.path).exists());
        fs::remove_dir_all(dir).unwrap();
    }
}
