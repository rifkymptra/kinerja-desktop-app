use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TodoItem {
    pub id: String,
    pub title: String,
    pub team: String,
    pub priority: String, // "low" | "medium" | "high"
    pub due_date: Option<String>,
    pub completed: bool,
    pub completed_at: Option<String>,
    pub linked_activity_id: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ActivityItem {
    pub id: String,
    pub date: String, // YYYY-MM-DD
    pub title: String,
    pub team: String,
    pub description: String,
    #[serde(default)]
    pub evidence_files: Vec<String>,
    pub from_todo_id: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum DockEdge {
    /// Todo is docked on the LEFT side of Calendar
    TodoLeft,
    /// Todo is docked on the RIGHT side of Calendar
    TodoRight,
    /// Todo is docked ABOVE Calendar
    TodoTop,
    /// Todo is docked BELOW Calendar
    TodoBottom,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct DockStatePayload {
    pub docked_edge: Option<DockEdge>,
    pub preview_edge: Option<DockEdge>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowBounds {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub theme: String,        // "dark" | "light"
    pub opacity: f64,         // 0.35..0.98
    pub accent: String,       // "cyan" | "indigo" | "emerald" | "amber"
    pub evidence_root_dir: String,
    pub teams: Vec<String>,
    pub shortcut: String,     // e.g. "CommandOrControl+Shift+K"
    pub auto_promote_todo: bool,
    pub auto_start: bool,
    pub locked: bool,
    pub pin_mode: String,     // "desktop" | "top"
    pub docked_edge: Option<DockEdge>,
    #[serde(default)]
    pub dock_align_offset: i32,
    #[serde(default)]
    pub window_bounds: HashMap<String, WindowBounds>,
    #[serde(default)]
    pub google_client_id: String,
    #[serde(default)]
    pub google_client_secret: String,
    #[serde(default = "default_true")]
    pub auto_upload_drive: bool,
    #[serde(default = "default_true")]
    pub auto_share_drive_link: bool,
}

fn default_true() -> bool {
    true
}

impl Default for AppSettings {
    fn default() -> Self {
        let default_evidence = dirs::document_dir()
            .unwrap_or_else(|| std::path::PathBuf::from("."))
            .join("KinerjaDesk")
            .join("Bukti_Dukung")
            .to_string_lossy()
            .to_string();

        Self {
            theme: "dark".to_string(),
            opacity: 0.78,
            accent: "cyan".to_string(),
            evidence_root_dir: default_evidence,
            teams: vec![
                "IT Infrastruktur".to_string(),
                "Helpdesk & Support".to_string(),
                "Pengembangan Sistem".to_string(),
                "Keamanan Informasi".to_string(),
                "Koordinasi & Rapat".to_string(),
                "Umum".to_string(),
            ],
            shortcut: "CommandOrControl+Shift+K".to_string(),
            auto_promote_todo: true,
            auto_start: false,
            locked: false,
            pin_mode: "desktop".to_string(),
            docked_edge: None,
            dock_align_offset: 0,
            window_bounds: HashMap::new(),
            google_client_id: option_env!("KINERJADESK_GOOGLE_CLIENT_ID")
                .unwrap_or("")
                .to_string(),
            google_client_secret: option_env!("KINERJADESK_GOOGLE_CLIENT_SECRET")
                .unwrap_or("")
                .to_string(),
            auto_upload_drive: true,
            auto_share_drive_link: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DriveAuthTokens {
    pub access_token: String,
    pub refresh_token: Option<String>,
    pub expires_at: i64, // unix timestamp seconds
    pub email: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DriveStatus {
    pub connected: bool,
    pub email: Option<String>,
    pub has_client_config: bool,
    pub uses_embedded_client: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct DriveFileRecord {
    pub file_id: String,
    pub file_url: String,
    pub size_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct DateDriveRecord {
    pub date: String,
    pub folder_id: String,
    pub folder_url: String,
    pub shared: bool,
    #[serde(default)]
    pub files: HashMap<String, DriveFileRecord>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DriveSyncResult {
    pub date: String,
    pub folder_url: String,
    pub uploaded_count: usize,
    pub skipped_count: usize,
    pub total_files: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EvidenceFileInfo {
    pub name: String,
    pub path: String,
    pub size_bytes: u64,
    pub extension: String,
    pub modified_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DateFolderInfo {
    pub date: String,
    pub folder_path: String,
    pub exists: bool,
    pub files: Vec<EvidenceFileInfo>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportRequest {
    pub start_date: String,
    pub end_date: String,
    pub team: Option<String>,
    pub search: Option<String>,
    pub output_path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportResult {
    pub output_path: String,
    pub total_rows: usize,
    pub active_days: usize,
}
