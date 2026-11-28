use crate::offline::{safe_path, Game};
use percent_encoding::percent_decode_str;
use std::{fs, path::PathBuf, sync::Arc};
use tiny_http::{Header, Method, Response, Server, StatusCode};

pub fn start(root: PathBuf, games: Vec<Game>, token: String) -> Result<String, String> {
    let server = Server::http("127.0.0.1:0").map_err(|e| e.to_string())?;
    let origin = format!("http://{}", server.server_addr());
    let origin_for_thread = origin.clone();
    let games = Arc::new(games);
    std::thread::spawn(move || {
        for request in server.incoming_requests() {
            // Read-only loopback server, restricted to catalog files and a per-launch token.
            if request.method() != &Method::Get && request.method() != &Method::Head {
                let _ = request.respond(Response::empty(405)); continue;
            }
            let raw = request.url().split('?').next().unwrap_or("");
            let Ok(decoded) = percent_decode_str(raw).decode_utf8() else { let _ = request.respond(Response::empty(400)); continue; };
            let prefix = format!("/{}/games/", token);
            let Some(rest) = decoded.strip_prefix(&prefix) else { let _ = request.respond(Response::empty(404)); continue; };
            if !safe_path(rest) { let _ = request.respond(Response::empty(404)); continue; }
            let Some((id, asset_path)) = rest.split_once('/') else { let _ = request.respond(Response::empty(404)); continue; };
            let Some(game) = games.iter().find(|g| g.id == id) else { let _ = request.respond(Response::empty(404)); continue; };
            if !game.files.iter().any(|f| f.path == asset_path) { let _ = request.respond(Response::empty(404)); continue; }
            let path = root.join(id).join(asset_path);
            let Ok(mut body) = fs::read(path) else { let _ = request.respond(Response::empty(404)); continue; };
            let mime = mime_guess::from_path(asset_path).first_or_octet_stream().to_string();
            if mime.starts_with("text/") || asset_path.ends_with(".js") || asset_path.ends_with(".json") {
                if let Ok(mut text) = String::from_utf8(body.clone()) {
                    for external in game.files.iter().filter(|f| f.path.starts_with("__external/")) {
                        text = text.replace(&external.url, &format!("{}/{}/games/{}/{}", origin_for_thread, token, id, external.path));
                        text = text.replace(external.url.trim_start_matches("https:"), &format!("{}/{}/games/{}/{}", origin_for_thread, token, id, external.path));
                    }
                    body = text.into_bytes();
                }
            }
            let total = body.len();
            let mut status = 200;
            let mut headers = vec![
                Header::from_bytes("Content-Type", mime.as_str()).unwrap(),
                Header::from_bytes("Accept-Ranges", "bytes").unwrap(),
                Header::from_bytes("X-Content-Type-Options", "nosniff").unwrap(),
                Header::from_bytes("Referrer-Policy", "no-referrer").unwrap(),
                Header::from_bytes("Content-Security-Policy", "default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' 'unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; connect-src 'self' data: blob:; media-src 'self' blob: data:; img-src 'self' blob: data:; font-src 'self' data:; frame-src 'none'; object-src 'none'").unwrap(),
            ];
            if let Some(range) = request.headers().iter().find(|h| h.field.equiv("Range")).and_then(|h| parse_range(h.value.as_str(), total)) {
                status = 206;
                headers.push(Header::from_bytes("Content-Range", format!("bytes {}-{}/{}", range.0, range.1, total)).unwrap());
                body = body[range.0..=range.1].to_vec();
            } else if request.headers().iter().any(|h| h.field.equiv("Range")) {
                let _ = request.respond(Response::empty(416).with_header(Header::from_bytes("Content-Range", format!("bytes */{}", total)).unwrap())); continue;
            }
            let response = Response::new(StatusCode(status), headers, std::io::Cursor::new(body.clone()), Some(body.len()), None);
            let _ = request.respond(response);
        }
    });
    Ok(origin)
}

pub fn parse_range(value: &str, len: usize) -> Option<(usize, usize)> {
    if len == 0 { return None; }
    let (start, end) = value.strip_prefix("bytes=")?.split_once('-')?;
    if start.is_empty() { let suffix = end.parse::<usize>().ok()?; return (suffix > 0).then_some((len.saturating_sub(suffix), len - 1)); }
    let start = start.parse::<usize>().ok()?;
    let end = if end.is_empty() { len - 1 } else { end.parse::<usize>().ok()?.min(len - 1) };
    (start <= end && start < len).then_some((start, end))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn supports_audio_byte_ranges_and_rejects_invalid_ranges() {
        assert_eq!(parse_range("bytes=2-4", 10), Some((2, 4)));
        assert_eq!(parse_range("bytes=2-", 10), Some((2, 9)));
        assert_eq!(parse_range("bytes=-3", 10), Some((7, 9)));
        assert_eq!(parse_range("bytes=0-999", 10), Some((0, 9)));
        for value in ["bytes=10-", "bytes=4-2", "bytes=-0", "bytes=1-2,4-5", "items=0-1"] { assert_eq!(parse_range(value, 10), None); }
        assert_eq!(parse_range("bytes=0-", 0), None);
    }
}
