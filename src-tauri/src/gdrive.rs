use crate::models::{
    AppSettings, DateDriveRecord, DriveAuthTokens, DriveFileRecord, DriveStatus, DriveSyncResult,
};
use crate::storage::{indonesian_month_name, scan_date_folder, AppStorage};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use chrono::{NaiveDate, Utc};
use reqwest::Client;
use serde::Deserialize;
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::Duration;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;
use url::Url;
use uuid::Uuid;

const DRIVE_SCOPE: &str =
    "https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.email";
const EMBEDDED_CLIENT_ID: Option<&str> = option_env!("KINERJADESK_GOOGLE_CLIENT_ID");
const EMBEDDED_CLIENT_SECRET: Option<&str> = option_env!("KINERJADESK_GOOGLE_CLIENT_SECRET");

fn sanitize_client_id(raw: &str) -> String {
    raw.trim()
        .trim_start_matches("https://")
        .trim_start_matches("http://")
        .trim_end_matches('/')
        .trim()
        .to_string()
}

pub fn resolve_oauth_credentials(settings: &AppSettings) -> Option<(String, String, bool)> {
    let cid = sanitize_client_id(&settings.google_client_id);
    let csec = settings.google_client_secret.trim();
    if !cid.is_empty() {
        return Some((cid, csec.to_string(), false));
    }
    if let Some(emb_id) = EMBEDDED_CLIENT_ID {
        let clean_emb = sanitize_client_id(emb_id);
        if !clean_emb.is_empty() {
            return Some((
                clean_emb,
                EMBEDDED_CLIENT_SECRET.unwrap_or("").trim().to_string(),
                true,
            ));
        }
    }
    None
}

fn auth_file_path(data_dir: &Path) -> PathBuf {
    data_dir.join("gdrive_auth.json")
}

fn links_file_path(data_dir: &Path) -> PathBuf {
    data_dir.join("gdrive_links.json")
}

pub fn load_auth_tokens(data_dir: &Path) -> Option<DriveAuthTokens> {
    let raw = fs::read_to_string(auth_file_path(data_dir)).ok()?;
    serde_json::from_str(&raw).ok()
}

pub fn save_auth_tokens(data_dir: &Path, tokens: &DriveAuthTokens) -> Result<(), String> {
    let json = serde_json::to_string_pretty(tokens)
        .map_err(|e| format!("Gagal serialisasi token Google Drive: {e}"))?;
    fs::write(auth_file_path(data_dir), json)
        .map_err(|e| format!("Gagal menyimpan token Google Drive: {e}"))
}

pub fn clear_auth_tokens(data_dir: &Path) -> Result<(), String> {
    let p = auth_file_path(data_dir);
    if p.exists() {
        fs::remove_file(p).map_err(|e| format!("Gagal menghapus token Google Drive: {e}"))?;
    }
    Ok(())
}

pub fn load_drive_links(data_dir: &Path) -> HashMap<String, DateDriveRecord> {
    fs::read_to_string(links_file_path(data_dir))
        .ok()
        .and_then(|raw| serde_json::from_str(&raw).ok())
        .unwrap_or_default()
}

pub fn save_drive_links(
    data_dir: &Path,
    links: &HashMap<String, DateDriveRecord>,
) -> Result<(), String> {
    let p = links_file_path(data_dir);
    let tmp = p.with_extension("json.tmp");
    let json = serde_json::to_string_pretty(links)
        .map_err(|e| format!("Gagal serialisasi cache Drive: {e}"))?;
    fs::write(&tmp, json).map_err(|e| format!("Gagal menulis cache Drive: {e}"))?;
    fs::rename(&tmp, &p).map_err(|e| format!("Gagal menyimpan cache Drive: {e}"))
}

pub fn get_drive_status(storage: &AppStorage) -> DriveStatus {
    let settings = storage.settings.lock().unwrap().clone();
    let creds = resolve_oauth_credentials(&settings);
    let tokens = load_auth_tokens(&storage.data_dir);

    DriveStatus {
        connected: tokens.is_some(),
        email: tokens.map(|t| t.email),
        has_client_config: creds.is_some(),
        uses_embedded_client: creds.map(|(_, _, emb)| emb).unwrap_or(false),
    }
}

fn open_browser_url(url: &str) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        // Escape '&' for cmd.exe start
        let escaped = url.replace('&', "^&");
        std::process::Command::new("cmd")
            .args(["/C", "start", "", &escaped])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("Gagal membuka browser untuk login Google: {e}"))?;
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = url;
        Err("Hanya didukung di Windows".to_string())
    }
}

#[derive(Deserialize)]
struct TokenResponse {
    access_token: String,
    expires_in: Option<i64>,
    refresh_token: Option<String>,
}

#[derive(Deserialize)]
struct UserInfoResponse {
    email: Option<String>,
}

/// Runs the official Google OAuth2 Desktop loopback flow with PKCE
pub async fn connect_google_drive(
    data_dir: PathBuf,
    settings: AppSettings,
) -> Result<DriveStatus, String> {
    let (client_id, client_secret, uses_embedded) = resolve_oauth_credentials(&settings)
        .ok_or_else(|| {
            "Google OAuth Client ID belum diisi. Masukkan Client ID & Client Secret di menu Pengaturan terlebih dahulu."
                .to_string()
        })?;

    // Bind ephemeral localhost port for OAuth callback
    let listener = TcpListener::bind("127.0.0.1:0")
        .await
        .map_err(|e| format!("Gagal membuka port lokal untuk login Google: {e}"))?;
    let port = listener
        .local_addr()
        .map_err(|e| format!("Gagal membaca port lokal: {e}"))?
        .port();
    let redirect_uri = format!("http://127.0.0.1:{port}/callback");

    // Generate PKCE verifier (64 url-safe chars) & S256 challenge
    let verifier_raw = format!("{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple());
    let code_verifier = URL_SAFE_NO_PAD.encode(verifier_raw.as_bytes());
    let digest = Sha256::digest(code_verifier.as_bytes());
    let code_challenge = URL_SAFE_NO_PAD.encode(digest);
    let expected_state = Uuid::new_v4().simple().to_string();

    let mut auth_url = Url::parse("https://accounts.google.com/o/oauth2/v2/auth")
        .map_err(|e| format!("URL OAuth tidak valid: {e}"))?;
    auth_url
        .query_pairs_mut()
        .append_pair("client_id", &client_id)
        .append_pair("redirect_uri", &redirect_uri)
        .append_pair("response_type", "code")
        .append_pair("scope", DRIVE_SCOPE)
        .append_pair("access_type", "offline")
        .append_pair("prompt", "consent")
        .append_pair("state", &expected_state)
        .append_pair("code_challenge", &code_challenge)
        .append_pair("code_challenge_method", "S256");

    open_browser_url(auth_url.as_str())?;

    // Wait up to 180 seconds for browser callback
    let (mut stream, _) = tokio::time::timeout(Duration::from_secs(180), listener.accept())
        .await
        .map_err(|_| "Waktu tunggu login Google habis (3 menit). Silakan coba lagi.".to_string())?
        .map_err(|e| format!("Gagal menerima callback OAuth: {e}"))?;

    let mut buf = vec![0u8; 8192];
    let n = stream
        .read(&mut buf)
        .await
        .map_err(|e| format!("Gagal membaca respons callback: {e}"))?;
    let req_str = String::from_utf8_lossy(&buf[..n]);
    let first_line = req_str.lines().next().unwrap_or("");
    let path_and_query = first_line.split_whitespace().nth(1).unwrap_or("/");

    let parsed = Url::parse(&format!("http://127.0.0.1:{port}{path_and_query}"))
        .map_err(|e| format!("Callback URL tidak valid: {e}"))?;

    let mut code: Option<String> = None;
    let mut state: Option<String> = None;
    let mut err_param: Option<String> = None;
    for (k, v) in parsed.query_pairs() {
        match k.as_ref() {
            "code" => code = Some(v.to_string()),
            "state" => state = Some(v.to_string()),
            "error" => err_param = Some(v.to_string()),
            _ => {}
        }
    }

    if let Some(err) = err_param {
        let html = build_callback_html(
            false,
            "Login Dibatalkan",
            &format!("Google mengembalikan error: {err}. Anda bisa menutup tab ini."),
        );
        let _ = write_http_response(&mut stream, &html).await;
        return Err(format!("Login Google dibatalkan atau ditolak: {err}"));
    }

    if state.as_deref() != Some(expected_state.as_str()) {
        let html = build_callback_html(
            false,
            "Verifikasi State Gagal",
            "Permintaan login tidak cocok. Silakan coba login ulang dari KinerjaDesk.",
        );
        let _ = write_http_response(&mut stream, &html).await;
        return Err("Verifikasi state OAuth gagal".to_string());
    }

    let auth_code = code.ok_or_else(|| "Kode otorisasi tidak ditemukan".to_string())?;

    let html = build_callback_html(
        true,
        "KinerjaDesk Berhasil Terhubung!",
        "Akun Google Drive Anda sudah tersambung. Anda bisa menutup tab browser ini dan kembali ke KinerjaDesk.",
    );
    let _ = write_http_response(&mut stream, &html).await;

    // Exchange authorization code for tokens
    let client = Client::new();
    let mut form = vec![
        ("code", auth_code.as_str()),
        ("client_id", client_id.as_str()),
        ("redirect_uri", redirect_uri.as_str()),
        ("grant_type", "authorization_code"),
        ("code_verifier", code_verifier.as_str()),
    ];
    if !client_secret.is_empty() {
        form.push(("client_secret", client_secret.as_str()));
    }

    let resp = client
        .post("https://oauth2.googleapis.com/token")
        .form(&form)
        .send()
        .await
        .map_err(|e| format!("Gagal menukar token ke Google: {e}"))?;

    if !resp.status().is_success() {
        let txt = resp.text().await.unwrap_or_default();
        return Err(format!("Google menolak penukaran token: {txt}"));
    }

    let token_res: TokenResponse = resp
        .json()
        .await
        .map_err(|e| format!("Respons token Google tidak valid: {e}"))?;

    // Fetch user's email
    let email = client
        .get("https://www.googleapis.com/oauth2/v2/userinfo")
        .bearer_auth(&token_res.access_token)
        .send()
        .await
        .ok()
        .and_then(|r| {
            if r.status().is_success() {
                Some(r)
            } else {
                None
            }
        });

    let user_email = if let Some(r) = email {
        r.json::<UserInfoResponse>()
            .await
            .ok()
            .and_then(|u| u.email)
            .unwrap_or_else(|| "Akun Google".to_string())
    } else {
        "Akun Google".to_string()
    };

    let expires_at = Utc::now().timestamp() + token_res.expires_in.unwrap_or(3500);
    let saved_tokens = DriveAuthTokens {
        access_token: token_res.access_token,
        refresh_token: token_res.refresh_token,
        expires_at,
        email: user_email.clone(),
    };
    save_auth_tokens(&data_dir, &saved_tokens)?;

    Ok(DriveStatus {
        connected: true,
        email: Some(user_email),
        has_client_config: true,
        uses_embedded_client: uses_embedded,
    })
}

async fn write_http_response(stream: &mut tokio::net::TcpStream, html: &str) -> std::io::Result<()> {
    let response = format!(
        "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
        html.len(),
        html
    );
    stream.write_all(response.as_bytes()).await?;
    stream.flush().await
}

fn build_callback_html(ok: bool, title: &str, body: &str) -> String {
    let color = if ok { "#06b6d4" } else { "#f43f5e" };
    let badge = if ok { "✓" } else { "!" };
    format!(
        r#"<!doctype html>
<html lang="id"><head><meta charset="utf-8"><title>{title}</title>
<style>
  body {{ margin:0; min-height:100vh; display:flex; align-items:center; justify-content:center;
    background:linear-gradient(135deg,#0f172a,#1e293b); color:#f8fafc;
    font-family:'Segoe UI',system-ui,sans-serif; }}
  .card {{ background:rgba(30,41,59,0.88); border:1px solid rgba(255,255,255,0.14);
    border-radius:18px; padding:32px 36px; max-width:430px; text-align:center;
    box-shadow:0 20px 50px rgba(0,0,0,0.4); }}
  .icon {{ width:54px; height:54px; border-radius:16px; background:{color}; color:#fff;
    font-size:28px; font-weight:800; display:flex; align-items:center; justify-content:center;
    margin:0 auto 16px; }}
  h1 {{ font-size:19px; margin:0 0 10px; }}
  p {{ font-size:13.5px; color:#cbd5e1; line-height:1.5; margin:0; }}
</style></head>
<body><div class="card"><div class="icon">{badge}</div><h1>{title}</h1><p>{body}</p></div></body></html>"#
    )
}

async fn get_valid_access_token(
    client: &Client,
    data_dir: &Path,
    settings: &AppSettings,
) -> Result<String, String> {
    let mut tokens = load_auth_tokens(data_dir)
        .ok_or_else(|| "Google Drive belum terhubung. Silakan login dulu di Pengaturan.".to_string())?;

    let now = Utc::now().timestamp();
    if tokens.expires_at > now + 60 {
        return Ok(tokens.access_token);
    }

    let refresh_token = tokens.refresh_token.clone().ok_or_else(|| {
        "Sesi Google Drive sudah berakhir. Silakan hubungkan ulang di menu Pengaturan.".to_string()
    })?;
    let (client_id, client_secret, _) = resolve_oauth_credentials(settings)
        .ok_or_else(|| "Konfigurasi Google OAuth Client ID tidak ditemukan.".to_string())?;

    let mut form = vec![
        ("client_id", client_id.as_str()),
        ("refresh_token", refresh_token.as_str()),
        ("grant_type", "refresh_token"),
    ];
    if !client_secret.is_empty() {
        form.push(("client_secret", client_secret.as_str()));
    }

    let resp = client
        .post("https://oauth2.googleapis.com/token")
        .form(&form)
        .send()
        .await
        .map_err(|e| format!("Gagal memperbarui token Google Drive: {e}"))?;

    if !resp.status().is_success() {
        let txt = resp.text().await.unwrap_or_default();
        return Err(format!(
            "Sesi Google Drive tidak dapat diperbarui (silakan login ulang): {txt}"
        ));
    }

    let refreshed: TokenResponse = resp
        .json()
        .await
        .map_err(|e| format!("Respons refresh token tidak valid: {e}"))?;

    tokens.access_token = refreshed.access_token.clone();
    tokens.expires_at = Utc::now().timestamp() + refreshed.expires_in.unwrap_or(3500);
    if refreshed.refresh_token.is_some() {
        tokens.refresh_token = refreshed.refresh_token;
    }
    save_auth_tokens(data_dir, &tokens)?;

    Ok(tokens.access_token)
}

#[derive(Deserialize)]
struct DriveFileList {
    files: Vec<DriveFileMeta>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct DriveFileMeta {
    id: String,
    #[allow(dead_code)]
    name: Option<String>,
    web_view_link: Option<String>,
}

async fn find_or_create_folder(
    client: &Client,
    token: &str,
    name: &str,
    parent_id: Option<&str>,
) -> Result<(String, String), String> {
    let escaped_name = name.replace('\'', "\\'");
    let mut query = format!(
        "mimeType = 'application/vnd.google-apps.folder' and name = '{escaped_name}' and trashed = false"
    );
    if let Some(pid) = parent_id {
        query.push_str(&format!(" and '{pid}' in parents"));
    } else {
        query.push_str(" and 'root' in parents");
    }

    let list_resp = client
        .get("https://www.googleapis.com/drive/v3/files")
        .bearer_auth(token)
        .query(&[
            ("q", query.as_str()),
            ("fields", "files(id,name,webViewLink)"),
            ("pageSize", "1"),
        ])
        .send()
        .await
        .map_err(|e| format!("Gagal mencari folder di Google Drive: {e}"))?;

    if list_resp.status().is_success() {
        if let Ok(list) = list_resp.json::<DriveFileList>().await {
            if let Some(found) = list.files.into_iter().next() {
                let url = found
                    .web_view_link
                    .unwrap_or_else(|| format!("https://drive.google.com/drive/folders/{}", found.id));
                return Ok((found.id, url));
            }
        }
    }

    // Create folder
    let mut meta = serde_json::json!({
        "name": name,
        "mimeType": "application/vnd.google-apps.folder"
    });
    if let Some(pid) = parent_id {
        meta["parents"] = serde_json::json!([pid]);
    }

    let create_resp = client
        .post("https://www.googleapis.com/drive/v3/files")
        .bearer_auth(token)
        .query(&[("fields", "id,name,webViewLink")])
        .json(&meta)
        .send()
        .await
        .map_err(|e| format!("Gagal membuat folder '{name}' di Google Drive: {e}"))?;

    if !create_resp.status().is_success() {
        let txt = create_resp.text().await.unwrap_or_default();
        return Err(format!("Google Drive gagal membuat folder '{name}': {txt}"));
    }

    let created: DriveFileMeta = create_resp
        .json()
        .await
        .map_err(|e| format!("Respons folder Google Drive tidak valid: {e}"))?;
    let url = created
        .web_view_link
        .unwrap_or_else(|| format!("https://drive.google.com/drive/folders/{}", created.id));
    Ok((created.id, url))
}

async fn ensure_anyone_reader_permission(
    client: &Client,
    token: &str,
    folder_id: &str,
) -> Result<(), String> {
    let perm_url = format!("https://www.googleapis.com/drive/v3/files/{folder_id}/permissions");
    let resp = client
        .post(&perm_url)
        .bearer_auth(token)
        .json(&serde_json::json!({
            "role": "reader",
            "type": "anyone"
        }))
        .send()
        .await
        .map_err(|e| format!("Gagal mengatur izin berbagi folder Drive: {e}"))?;

    if !resp.status().is_success() {
        let txt = resp.text().await.unwrap_or_default();
        return Err(format!("Gagal mengaktifkan link berbagi Drive: {txt}"));
    }
    Ok(())
}

async fn ensure_date_drive_folder(
    client: &Client,
    token: &str,
    date_str: &str,
    auto_share: bool,
    links: &mut HashMap<String, DateDriveRecord>,
) -> Result<DateDriveRecord, String> {
    if let Some(existing) = links.get_mut(date_str) {
        if !existing.folder_id.is_empty() {
            if auto_share && !existing.shared {
                if ensure_anyone_reader_permission(client, token, &existing.folder_id)
                    .await
                    .is_ok()
                {
                    existing.shared = true;
                }
            }
            return Ok(existing.clone());
        }
    }

    let parsed = NaiveDate::parse_from_str(date_str, "%Y-%m-%d")
        .map_err(|_| format!("Format tanggal tidak valid: {date_str}"))?;
    let year = parsed.format("%Y").to_string();
    let month_num: u32 = parsed.format("%m").to_string().parse().unwrap_or(1);
    let month_folder = format!("{:02}-{}", month_num, indonesian_month_name(month_num));

    let (root_id, _) = find_or_create_folder(client, token, "KinerjaDesk", None).await?;
    let (bukti_id, _) =
        find_or_create_folder(client, token, "Bukti_Dukung", Some(&root_id)).await?;
    let (year_id, _) = find_or_create_folder(client, token, &year, Some(&bukti_id)).await?;
    let (month_id, _) =
        find_or_create_folder(client, token, &month_folder, Some(&year_id)).await?;
    let (date_id, date_url) =
        find_or_create_folder(client, token, date_str, Some(&month_id)).await?;

    let mut shared = false;
    if auto_share {
        if ensure_anyone_reader_permission(client, token, &date_id)
            .await
            .is_ok()
        {
            shared = true;
        }
    }

    let record = DateDriveRecord {
        date: date_str.to_string(),
        folder_id: date_id,
        folder_url: date_url,
        shared,
        files: HashMap::new(),
    };
    links.insert(date_str.to_string(), record.clone());
    Ok(record)
}

fn guess_mime_type(path: &Path) -> &'static str {
    let ext = path
        .extension()
        .map(|e| e.to_string_lossy().to_lowercase())
        .unwrap_or_default();
    match ext.as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "bmp" => "image/bmp",
        "pdf" => "application/pdf",
        "txt" | "log" | "md" => "text/plain",
        "csv" => "text/csv",
        "json" => "application/json",
        "doc" => "application/msword",
        "docx" => "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "xls" => "application/vnd.ms-excel",
        "xlsx" => "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "ppt" => "application/vnd.ms-powerpoint",
        "pptx" => "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        "zip" => "application/zip",
        _ => "application/octet-stream",
    }
}

async fn upload_file_multipart(
    client: &Client,
    token: &str,
    folder_id: &str,
    file_name: &str,
    file_path: &Path,
) -> Result<DriveFileRecord, String> {
    let bytes = fs::read(file_path).map_err(|e| format!("Gagal membaca file {file_name}: {e}"))?;
    let size_bytes = bytes.len() as u64;
    let mime = guess_mime_type(file_path);

    let boundary = format!("kinerjadesk_boundary_{}", Uuid::new_v4().simple());
    let metadata = serde_json::json!({
        "name": file_name,
        "parents": [folder_id]
    })
    .to_string();

    let mut body: Vec<u8> = Vec::with_capacity(bytes.len() + 512);
    body.extend_from_slice(format!("--{boundary}\r\n").as_bytes());
    body.extend_from_slice(b"Content-Type: application/json; charset=UTF-8\r\n\r\n");
    body.extend_from_slice(metadata.as_bytes());
    body.extend_from_slice(format!("\r\n--{boundary}\r\n").as_bytes());
    body.extend_from_slice(format!("Content-Type: {mime}\r\n\r\n").as_bytes());
    body.extend_from_slice(&bytes);
    body.extend_from_slice(format!("\r\n--{boundary}--\r\n").as_bytes());

    let resp = client
        .post("https://www.googleapis.com/upload/drive/v3/files")
        .bearer_auth(token)
        .query(&[
            ("uploadType", "multipart"),
            ("fields", "id,name,webViewLink"),
        ])
        .header(
            "Content-Type",
            format!("multipart/related; boundary={boundary}"),
        )
        .body(body)
        .send()
        .await
        .map_err(|e| format!("Gagal mengunggah {file_name} ke Google Drive: {e}"))?;

    if !resp.status().is_success() {
        let txt = resp.text().await.unwrap_or_default();
        return Err(format!("Google Drive menolak unggahan {file_name}: {txt}"));
    }

    let meta: DriveFileMeta = resp
        .json()
        .await
        .map_err(|e| format!("Respons upload Drive tidak valid: {e}"))?;
    let file_url = meta
        .web_view_link
        .unwrap_or_else(|| format!("https://drive.google.com/file/d/{}/view", meta.id));

    Ok(DriveFileRecord {
        file_id: meta.id,
        file_url,
        size_bytes,
    })
}

/// Syncs all local evidence files in a date folder to Google Drive (creating the Drive folder if needed)
pub async fn sync_date_folder_to_drive(
    data_dir: PathBuf,
    evidence_root: PathBuf,
    settings: AppSettings,
    date_str: String,
) -> Result<DriveSyncResult, String> {
    let client = Client::new();
    let token = get_valid_access_token(&client, &data_dir, &settings).await?;

    let local_info = scan_date_folder(&evidence_root, &date_str)?;
    let mut links = load_drive_links(&data_dir);
    let mut record = ensure_date_drive_folder(
        &client,
        &token,
        &date_str,
        settings.auto_share_drive_link,
        &mut links,
    )
    .await?;

    let mut uploaded_count = 0usize;
    let mut skipped_count = 0usize;

    for file in &local_info.files {
        if let Some(prev) = record.files.get(&file.name) {
            if prev.size_bytes == file.size_bytes && !prev.file_id.is_empty() {
                skipped_count += 1;
                continue;
            }
        }

        let uploaded = upload_file_multipart(
            &client,
            &token,
            &record.folder_id,
            &file.name,
            Path::new(&file.path),
        )
        .await?;
        record.files.insert(file.name.clone(), uploaded);
        uploaded_count += 1;
    }

    let folder_url = record.folder_url.clone();
    let total_files = local_info.files.len();
    links.insert(date_str.clone(), record);
    save_drive_links(&data_dir, &links)?;

    Ok(DriveSyncResult {
        date: date_str,
        folder_url,
        uploaded_count,
        skipped_count,
        total_files,
    })
}
