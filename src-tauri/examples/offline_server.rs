// Developer test fixture: serves only catalog-listed files from a supplied cache.
#[allow(dead_code)]
#[path = "../src/offline.rs"]
mod offline;
#[path = "../src/server.rs"]
mod server;

fn main() {
    let root = std::env::args().nth(1).expect("Usage: offline_server <cache-directory>");
    let token = uuid::Uuid::new_v4().to_string();
    let library = offline::Library::new(root.into(), String::new(), token.clone()).expect("catalog");
    let origin = server::start(library.root.clone(), library.games, token.clone()).expect("server");
    println!("{}/{}", origin, token);
    let _ = std::io::Write::flush(&mut std::io::stdout());
    loop { std::thread::park(); }
}
