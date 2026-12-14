use crate::models::{ActivityItem, AppSettings, DateFolderInfo, EvidenceFileInfo, TodoItem};
use base64::{engine::general_purpose::STANDARD as BASE64, Engine};
use chrono::{DateTime, Local, NaiveDate};
use serde::{de::DeserializeOwned, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

pub struct AppStorage {
    pub data_dir: PathBuf,
    pub todos: Mutex<Vec<TodoItem>>,
    pub activities: Mutex<Vec<ActivityItem>>,
    pub settings: Mutex<AppSettings>,
}

impl AppStorage {
    pub fn new(app_data_dir: PathBuf) -> Self {
        let _ = fs::create_dir_all(&app_data_dir);

        let todos: Vec<TodoItem> = read_json(&app_data_dir.join("todos.json")).unwrap_or_default();
        let activities: Vec<ActivityItem> =
            read_json(&app_data_dir.join("activities.json")).unwrap_or_default();
        let mut settings: AppSettings =
            read_json(&app_data_dir.join("settings.json")).unwrap_or_default();

        if settings.evidence_root_dir.trim().is_empty() {
            settings.evidence_root_dir = AppSettings::default().evidence_root_dir;
        }
        if settings.teams.is_empty() {
            settings.teams = AppSettings::default().teams;
        }

        // Persist initial defaults if settings file doesn't exist yet
        let settings_path = app_data_dir.join("settings.json");
        if !settings_path.exists() {
            let _ = write_json_atomic(&settings_path, &settings);
        }

        Self {
            data_dir: app_data_dir,
            todos: Mutex::new(todos),
            activities: Mutex::new(activities),
            settings: Mutex::new(settings),
        }
    }

    pub fn persist_todos(&self, todos: &[TodoItem]) -> Result<(), String> {
        write_json_atomic(&self.data_dir.join("todos.json"), todos)
    }

    pub fn persist_activities(&self, activities: &[ActivityItem]) -> Result<(), String> {
        write_json_atomic(&self.data_dir.join("activities.json"), activities)
    }

    pub fn persist_settings(&self, settings: &AppSettings) -> Result<(), String> {
        write_json_atomic(&self.data_dir.join("settings.json"), settings)
    }

    pub fn evidence_root(&self) -> PathBuf {
        let s = self.settings.lock().unwrap();
        PathBuf::from(&s.evidence_root_dir)
    }
}

fn read_json<T: DeserializeOwned>(path: &Path) -> Option<T> {
    let raw = fs::read_to_string(path).ok()?;
    serde_json::from_str(&raw).ok()
}

fn write_json_atomic<T: Serialize + ?Sized>(path: &Path, data: &T) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Gagal membuat folder data: {e}"))?;
    }
    let tmp_path = path.with_extension("json.tmp");
    let json =
        serde_json::to_string_pretty(data).map_err(|e| format!("Gagal serialisasi JSON: {e}"))?;
    fs::write(&tmp_path, json).map_err(|e| format!("Gagal menulis file sementara: {e}"))?;
    fs::rename(&tmp_path, path).map_err(|e| format!("Gagal menyimpan file: {e}"))?;
    Ok(())
}

pub fn indonesian_month_name(month: u32) -> &'static str {
    match month {
        1 => "Januari",
        2 => "Februari",
        3 => "Maret",
        4 => "April",
        5 => "Mei",
        6 => "Juni",
        7 => "Juli",
        8 => "Agustus",
        9 => "September",
        10 => "Oktober",
        11 => "November",
        12 => "Desember",
        _ => "Lainnya",
    }
}

/// Builds a clean organized folder path:
/// `<evidence_root>/<YYYY>/<MM>-<NamaBulan>/<YYYY-MM-DD>`
pub fn date_evidence_folder(evidence_root: &Path, date_str: &str) -> Result<PathBuf, String> {
    let parsed = NaiveDate::parse_from_str(date_str, "%Y-%m-%d")
        .map_err(|_| format!("Format tanggal tidak valid: {date_str} (harus YYYY-MM-DD)"))?;
    let year = parsed.format("%Y").to_string();
    let month_num: u32 = parsed.format("%m").to_string().parse().unwrap_or(1);
    let month_folder = format!("{:02}-{}", month_num, indonesian_month_name(month_num));
    Ok(evidence_root
        .join(year)
        .join(month_folder)
        .join(date_str))
}

pub fn scan_date_folder(evidence_root: &Path, date_str: &str) -> Result<DateFolderInfo, String> {
    let folder = date_evidence_folder(evidence_root, date_str)?;
    let exists = folder.exists() && folder.is_dir();
    let mut files = Vec::new();

    if exists {
        if let Ok(entries) = fs::read_dir(&folder) {
            for entry in entries.flatten() {
                let path = entry.path();
                if path.is_file() {
                    let name = entry.file_name().to_string_lossy().to_string();
                    // Skip hidden temp files
                    if name.starts_with('.') || name.starts_with("~$") {
                        continue;
                    }
                    let meta = entry.metadata().ok();
                    let size_bytes = meta.as_ref().map(|m| m.len()).unwrap_or(0);
                    let modified_at = meta
                        .and_then(|m| m.modified().ok())
                        .map(|t| {
                            let dt: DateTime<Local> = t.into();
                            dt.format("%Y-%m-%d %H:%M").to_string()
                        })
                        .unwrap_or_default();
                    let extension = path
                        .extension()
                        .map(|e| e.to_string_lossy().to_lowercase())
                        .unwrap_or_default();

                    files.push(EvidenceFileInfo {
                        name,
                        path: path.to_string_lossy().to_string(),
                        size_bytes,
                        extension,
                        modified_at,
                    });
                }
            }
        }
    }

    files.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));

    Ok(DateFolderInfo {
        date: date_str.to_string(),
        folder_path: folder.to_string_lossy().to_string(),
        exists,
        files,
    })
}

pub fn scan_month_evidence_counts(
    evidence_root: &Path,
    year: i32,
    month: u32,
) -> HashMap<String, usize> {
    let mut counts = HashMap::new();
    let month_folder = format!("{:02}-{}", month, indonesian_month_name(month));
    let month_dir = evidence_root.join(year.to_string()).join(month_folder);
    if !month_dir.is_dir() {
        return counts;
    }

    if let Ok(entries) = fs::read_dir(&month_dir) {
        for entry in entries.flatten() {
            let p = entry.path();
            if p.is_dir() {
                let date_name = entry.file_name().to_string_lossy().to_string();
                if NaiveDate::parse_from_str(&date_name, "%Y-%m-%d").is_ok() {
                    let file_count = fs::read_dir(&p)
                        .ok()
                        .map(|rd| {
                            rd.flatten()
                                .filter(|e| {
                                    let name = e.file_name().to_string_lossy().to_string();
                                    e.path().is_file()
                                        && !name.starts_with('.')
                                        && !name.starts_with("~$")
                                })
                                .count()
                        })
                        .unwrap_or(0);
                    if file_count > 0 {
                        counts.insert(date_name, file_count);
                    }
                }
            }
        }
    }

    counts
}

fn unique_dest_path(folder: &Path, file_name: &str) -> PathBuf {
    let candidate = folder.join(file_name);
    if !candidate.exists() {
        return candidate;
    }

    let path = Path::new(file_name);
    let stem = path
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| "file".to_string());
    let ext = path
        .extension()
        .map(|e| format!(".{}", e.to_string_lossy()))
        .unwrap_or_default();

    for i in 1..1000 {
        let next = folder.join(format!("{stem}_{i}{ext}"));
        if !next.exists() {
            return next;
        }
    }
    folder.join(format!("{stem}_{}{ext}", Local::now().timestamp()))
}

pub fn copy_files_into_date_folder(
    evidence_root: &Path,
    date_str: &str,
    source_paths: &[String],
) -> Result<Vec<String>, String> {
    let folder = date_evidence_folder(evidence_root, date_str)?;
    fs::create_dir_all(&folder).map_err(|e| format!("Gagal membuat folder bukti dukung: {e}"))?;

    let mut copied_names = Vec::new();
    for src in source_paths {
        let src_path = Path::new(src);
        if !src_path.is_file() {
            continue;
        }
        let file_name = src_path
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .ok_or_else(|| "Nama file tidak valid".to_string())?;

        // If the source is already inside the destination folder, just register its name
        if let (Ok(canon_src_parent), Ok(canon_folder)) = (
            src_path
                .parent()
                .map(fs::canonicalize)
                .unwrap_or(Err(std::io::Error::new(
                    std::io::ErrorKind::NotFound,
                    "no parent",
                ))),
            fs::canonicalize(&folder),
        ) {
            if canon_src_parent == canon_folder {
                copied_names.push(file_name);
                continue;
            }
        }

        let dest = unique_dest_path(&folder, &file_name);
        fs::copy(src_path, &dest).map_err(|e| format!("Gagal menyalin {file_name}: {e}"))?;
        if let Some(final_name) = dest.file_name() {
            copied_names.push(final_name.to_string_lossy().to_string());
        }
    }

    Ok(copied_names)
}

pub fn save_pasted_image_to_date_folder(
    evidence_root: &Path,
    date_str: &str,
    base64_data: &str,
    suggested_prefix: Option<&str>,
) -> Result<String, String> {
    let folder = date_evidence_folder(evidence_root, date_str)?;
    fs::create_dir_all(&folder).map_err(|e| format!("Gagal membuat folder bukti dukung: {e}"))?;

    // Strip optional data URL prefix like "data:image/png;base64,"
    let clean_b64 = base64_data
        .split_once(",")
        .map(|(_, b)| b)
        .unwrap_or(base64_data)
        .trim();

    let bytes = BASE64
        .decode(clean_b64)
        .map_err(|e| format!("Data gambar tidak valid: {e}"))?;

    let stamp = Local::now().format("%H%M%S").to_string();
    let prefix = suggested_prefix
        .map(|p| {
            let cleaned: String = p
                .chars()
                .map(|c| if c.is_alphanumeric() || c == '-' || c == '_' { c } else { '_' })
                .take(28)
                .collect();
            let trimmed = cleaned.trim_matches('_').to_string();
            if trimmed.is_empty() {
                "screenshot".to_string()
            } else {
                trimmed
            }
        })
        .unwrap_or_else(|| "screenshot".to_string());

    let file_name = format!("{prefix}_{date_str}_{stamp}.png");
    let dest = unique_dest_path(&folder, &file_name);
    fs::write(&dest, bytes).map_err(|e| format!("Gagal menyimpan screenshot: {e}"))?;

    Ok(dest
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or(file_name))
}

pub fn delete_file_in_date_folder(
    evidence_root: &Path,
    date_str: &str,
    file_name: &str,
) -> Result<(), String> {
    // Prevent path traversal
    if file_name.contains('/') || file_name.contains('\\') || file_name.contains("..") {
        return Err("Nama file tidak valid".to_string());
    }
    let folder = date_evidence_folder(evidence_root, date_str)?;
    let target = folder.join(file_name);
    if target.exists() && target.is_file() {
        fs::remove_file(&target).map_err(|e| format!("Gagal menghapus file: {e}"))?;
    }
    Ok(())
}

pub fn open_in_system(path: &Path) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;

        if path.is_dir() {
            std::process::Command::new("explorer")
                .arg(path)
                .spawn()
                .map_err(|e| format!("Gagal membuka Explorer: {e}"))?;
        } else {
            std::process::Command::new("cmd")
                .args(["/C", "start", "", &path.to_string_lossy()])
                .creation_flags(CREATE_NO_WINDOW)
                .spawn()
                .map_err(|e| format!("Gagal membuka file: {e}"))?;
        }
        Ok(())
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = path;
        Err("Hanya didukung di Windows".to_string())
    }
}

pub fn set_windows_autostart(enabled: bool) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        use winreg::enums::*;
        use winreg::RegKey;

        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let run_key = hkcu
            .open_subkey_with_flags(
                "Software\\Microsoft\\Windows\\CurrentVersion\\Run",
                KEY_WRITE,
            )
            .map_err(|e| format!("Gagal membuka Registry Startup: {e}"))?;

        if enabled {
            let exe_path = std::env::current_exe()
                .map_err(|e| format!("Gagal mendapatkan lokasi exe: {e}"))?;
            let value = format!("\"{}\"", exe_path.to_string_lossy());
            run_key
                .set_value("KinerjaDesk", &value)
                .map_err(|e| format!("Gagal mengaktifkan auto-start: {e}"))?;
        } else {
            let _ = run_key.delete_value("KinerjaDesk");
        }
        Ok(())
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = enabled;
        Ok(())
    }
}
