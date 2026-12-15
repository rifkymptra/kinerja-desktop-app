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
    #[serde(default = "default_true")]
    pub pet_enabled: bool,
    #[serde(default = "default_pet_character")]
    pub pet_character: String,
    #[serde(default = "default_pet_roast_level")]
    pub pet_roast_level: String,
    #[serde(default = "default_pet_pin_mode")]
    pub pet_pin_mode: String,
    #[serde(default = "default_true")]
    pub pet_roam: bool,
    #[serde(default = "default_pet_roam_mode")]
    pub pet_roam_mode: String, // "active" | "periodic" | "still"
    #[serde(default = "default_pet_roam_interval_minutes")]
    pub pet_roam_interval_minutes: u32,
    #[serde(default = "default_pet_remind_minutes")]
    pub pet_remind_minutes: u32,
}

fn default_true() -> bool {
    true
}

fn default_pet_character() -> String {
    "orange-cat".to_string()
}

fn default_pet_roast_level() -> String {
    "orator".to_string()
}

fn default_pet_pin_mode() -> String {
    "top".to_string()
}

fn default_pet_roam_mode() -> String {
    "active".to_string()
}

fn default_pet_roam_interval_minutes() -> u32 {
    2
}

fn default_pet_remind_minutes() -> u32 {
    25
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
            google_client_id: String::new(),
            google_client_secret: String::new(),
            auto_upload_drive: true,
            auto_share_drive_link: true,
            pet_enabled: true,
            pet_character: default_pet_character(),
            pet_roast_level: default_pet_roast_level(),
            pet_pin_mode: default_pet_pin_mode(),
            pet_roam: true,
            pet_roam_mode: default_pet_roam_mode(),
            pet_roam_interval_minutes: default_pet_roam_interval_minutes(),
            pet_remind_minutes: default_pet_remind_minutes(),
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

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct PetMoveResult {
    pub hit_x: bool,
    pub hit_y: bool,
    pub at_left: bool,
    pub at_right: bool,
    pub at_top: bool,
    pub at_bottom: bool,
}
