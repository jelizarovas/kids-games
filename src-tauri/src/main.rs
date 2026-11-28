#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod offline;
mod server;

use offline::{Library, Progress};
use std::sync::{atomic::Ordering, Arc};
use tauri::{Emitter, Manager, State};

#[tauri::command]
fn get_library(library: State<'_, Arc<Library>>) -> Vec<Progress> { library.snapshot() }

#[tauri::command]
fn download_games(ids: Vec<String>, library: State<'_, Arc<Library>>, app: tauri::AppHandle) -> Result<(), String> {
    library.inner().download(ids, move |progress| { let _ = app.emit("download-progress", progress); })
}

#[tauri::command]
fn cancel_downloads(library: State<'_, Arc<Library>>) { library.cancelled.store(true, Ordering::SeqCst); }

#[tauri::command]
fn game_url(id: String, library: State<'_, Arc<Library>>) -> Result<String, String> { library.game_url(&id) }

#[tauri::command]
fn remove_game(id: String, library: State<'_, Arc<Library>>) -> Result<(), String> { library.remove(&id) }

#[tauri::command]
fn toggle_fullscreen(window: tauri::Window) -> Result<bool, String> {
    let next = !window.is_fullscreen().map_err(|e| e.to_string())?;
    window.set_fullscreen(next).map_err(|e| e.to_string())?;
    Ok(next)
}

fn main() {
    tauri::Builder::default()
        .setup(|app| {
            let root = app.path().app_local_data_dir()?.join("games");
            let token = uuid::Uuid::new_v4().to_string();
            let mut library = Library::new(root.clone(), String::new(), token.clone()).map_err(std::io::Error::other)?;
            library.origin = server::start(root, library.games.clone(), token).map_err(std::io::Error::other)?;
            app.manage(Arc::new(library));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![get_library, download_games, cancel_downloads, game_url, remove_game, toggle_fullscreen])
        .run(tauri::generate_context!())
        .expect("Could not start Sesame Games");
}
