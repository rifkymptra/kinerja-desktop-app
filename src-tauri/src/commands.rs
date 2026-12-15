use crate::desktop_pin::{self, DesktopPinState};
use crate::docking::DockManager;
use crate::exporter::export_performance_excel;
use crate::gdrive;
use crate::models::{
    ActivityItem, AppSettings, DateDriveRecord, DateFolderInfo, DockStatePayload, DriveStatus,
    DriveSyncResult, ExportRequest, ExportResult, PetMoveResult, TodoItem,
};
use crate::storage::{
    copy_files_into_date_folder, date_evidence_folder, delete_file_in_date_folder, open_in_system,
    save_pasted_image_to_date_folder, scan_date_folder, scan_month_evidence_counts,
    set_windows_autostart, AppStorage,
};
use chrono::Local;
use std::collections::HashMap;
use std::path::PathBuf;
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, State};
use uuid::Uuid;

fn emit_data_updated(app: &AppHandle, kind: &str) {
    let _ = app.emit("data-updated", kind);
}

// ======================= TODOS =======================

#[tauri::command]
pub fn get_todos(storage: State<'_, AppStorage>) -> Vec<TodoItem> {
    storage.todos.lock().unwrap().clone()
}

#[tauri::command]
pub fn save_todo(
    app: AppHandle,
    storage: State<'_, AppStorage>,
    mut item: TodoItem,
) -> Result<TodoItem, String> {
    if item.id.trim().is_empty() {
        item.id = Uuid::new_v4().to_string();
    }
    if item.created_at.trim().is_empty() {
        item.created_at = Local::now().to_rfc3339();
    }

    let mut todos = storage.todos.lock().unwrap();
    if let Some(existing) = todos.iter_mut().find(|t| t.id == item.id) {
        *existing = item.clone();
    } else {
        todos.insert(0, item.clone());
    }
    storage.persist_todos(&todos)?;
    drop(todos);

    emit_data_updated(&app, "todos");
    Ok(item)
}

#[tauri::command]
pub fn toggle_todo(
    app: AppHandle,
    storage: State<'_, AppStorage>,
    id: String,
) -> Result<Option<ActivityItem>, String> {
    let auto_promote = storage.settings.lock().unwrap().auto_promote_todo;
    let mut created_activity: Option<ActivityItem> = None;

    let mut todos = storage.todos.lock().unwrap();
    let Some(todo) = todos.iter_mut().find(|t| t.id == id) else {
        return Err("Tugas tidak ditemukan".to_string());
    };

    todo.completed = !todo.completed;
    if todo.completed {
        todo.completed_at = Some(Local::now().to_rfc3339());
        // Auto-promote to today's calendar activity if enabled & not yet linked
        if auto_promote && todo.linked_activity_id.is_none() {
            let now = Local::now();
            let today = now.format("%Y-%m-%d").to_string();
            let act_id = Uuid::new_v4().to_string();
            let new_act = ActivityItem {
                id: act_id.clone(),
                date: today,
                title: todo.title.clone(),
                team: if todo.team.trim().is_empty() {
                    "Umum".to_string()
                } else {
                    todo.team.clone()
                },
                description: "Diselesaikan dari daftar To-Do.".to_string(),
                evidence_files: vec![],
                from_todo_id: Some(todo.id.clone()),
                created_at: now.to_rfc3339(),
                updated_at: now.to_rfc3339(),
            };
            todo.linked_activity_id = Some(act_id);
            created_activity = Some(new_act);
        }
    } else {
        todo.completed_at = None;
    }

    storage.persist_todos(&todos)?;
    drop(todos);

    if let Some(ref act) = created_activity {
        let mut activities = storage.activities.lock().unwrap();
        activities.push(act.clone());
        storage.persist_activities(&activities)?;
        drop(activities);
        emit_data_updated(&app, "activities");
    }

    emit_data_updated(&app, "todos");
    Ok(created_activity)
}

#[tauri::command]
pub fn delete_todo(
    app: AppHandle,
    storage: State<'_, AppStorage>,
    id: String,
) -> Result<(), String> {
    let mut todos = storage.todos.lock().unwrap();
    todos.retain(|t| t.id != id);
    storage.persist_todos(&todos)?;
    drop(todos);
    emit_data_updated(&app, "todos");
    Ok(())
}

#[tauri::command]
pub fn promote_todo_to_activity(
    app: AppHandle,
    storage: State<'_, AppStorage>,
    todo_id: String,
    date: Option<String>,
) -> Result<ActivityItem, String> {
    let target_date = date.unwrap_or_else(|| Local::now().format("%Y-%m-%d").to_string());
    let now = Local::now().to_rfc3339();

    let mut todos = storage.todos.lock().unwrap();
    let Some(todo) = todos.iter_mut().find(|t| t.id == todo_id) else {
        return Err("Tugas tidak ditemukan".to_string());
    };

    let act_id = Uuid::new_v4().to_string();
    let act = ActivityItem {
        id: act_id.clone(),
        date: target_date,
        title: todo.title.clone(),
        team: if todo.team.trim().is_empty() {
            "Umum".to_string()
        } else {
            todo.team.clone()
        },
        description: "Dicatat dari To-Do List.".to_string(),
        evidence_files: vec![],
        from_todo_id: Some(todo.id.clone()),
        created_at: now.clone(),
        updated_at: now,
    };

    todo.completed = true;
    todo.completed_at = Some(Local::now().to_rfc3339());
    todo.linked_activity_id = Some(act_id);
    storage.persist_todos(&todos)?;
    drop(todos);

    let mut activities = storage.activities.lock().unwrap();
    activities.push(act.clone());
    storage.persist_activities(&activities)?;
    drop(activities);

    emit_data_updated(&app, "todos");
    emit_data_updated(&app, "activities");
    Ok(act)
}

// ======================= ACTIVITIES =======================

#[tauri::command]
pub fn get_activities(storage: State<'_, AppStorage>) -> Vec<ActivityItem> {
    storage.activities.lock().unwrap().clone()
}

#[tauri::command]
pub fn save_activity(
    app: AppHandle,
    storage: State<'_, AppStorage>,
    mut item: ActivityItem,
) -> Result<ActivityItem, String> {
    let now = Local::now().to_rfc3339();
    if item.id.trim().is_empty() {
        item.id = Uuid::new_v4().to_string();
    }
    if item.created_at.trim().is_empty() {
        item.created_at = now.clone();
    }
    item.updated_at = now;

    // Auto-create the date's evidence folder when logging an activity so it's immediately ready
    let evidence_root = storage.evidence_root();
    if let Ok(folder) = date_evidence_folder(&evidence_root, &item.date) {
        let _ = std::fs::create_dir_all(folder);
    }

    let mut activities = storage.activities.lock().unwrap();
    if let Some(existing) = activities.iter_mut().find(|a| a.id == item.id) {
        *existing = item.clone();
    } else {
        activities.push(item.clone());
    }
    storage.persist_activities(&activities)?;
    drop(activities);

    emit_data_updated(&app, "activities");
    Ok(item)
}

#[tauri::command]
pub fn delete_activity(
    app: AppHandle,
    storage: State<'_, AppStorage>,
    id: String,
) -> Result<(), String> {
    let mut activities = storage.activities.lock().unwrap();
    activities.retain(|a| a.id != id);
    storage.persist_activities(&activities)?;
    drop(activities);
    emit_data_updated(&app, "activities");
    Ok(())
}

// ======================= EVIDENCE FOLDERS =======================

#[tauri::command]
pub fn get_date_folder_info(
    storage: State<'_, AppStorage>,
    date: String,
) -> Result<DateFolderInfo, String> {
    let root = storage.evidence_root();
    scan_date_folder(&root, &date)
}

#[tauri::command]
pub fn get_month_evidence_counts(
    storage: State<'_, AppStorage>,
    year: i32,
    month: u32,
) -> HashMap<String, usize> {
    let root = storage.evidence_root();
    scan_month_evidence_counts(&root, year, month)
}

#[tauri::command]
pub fn open_date_folder(
    storage: State<'_, AppStorage>,
    date: String,
) -> Result<String, String> {
    let root = storage.evidence_root();
    let folder = date_evidence_folder(&root, &date)?;
    std::fs::create_dir_all(&folder)
        .map_err(|e| format!("Gagal membuat folder bukti dukung: {e}"))?;
    open_in_system(&folder)?;
    Ok(folder.to_string_lossy().to_string())
}

#[tauri::command]
pub fn open_evidence_file(path: String) -> Result<(), String> {
    let p = PathBuf::from(&path);
    if !p.exists() {
        return Err("File atau folder tidak ditemukan".to_string());
    }
    open_in_system(&p)
}

#[tauri::command]
pub fn copy_files_to_date_folder(
    app: AppHandle,
    storage: State<'_, AppStorage>,
    date: String,
    source_paths: Vec<String>,
    activity_id: Option<String>,
) -> Result<DateFolderInfo, String> {
    let root = storage.evidence_root();
    let copied = copy_files_into_date_folder(&root, &date, &source_paths)?;

    if let Some(act_id) = activity_id {
        let mut activities = storage.activities.lock().unwrap();
        if let Some(act) = activities.iter_mut().find(|a| a.id == act_id) {
            for name in &copied {
                if !act.evidence_files.iter().any(|n| n.eq_ignore_ascii_case(name)) {
                    act.evidence_files.push(name.clone());
                }
            }
            act.updated_at = Local::now().to_rfc3339();
            storage.persist_activities(&activities)?;
            drop(activities);
            emit_data_updated(&app, "activities");
        }
    }

    emit_data_updated(&app, "evidence");
    trigger_background_drive_sync(&app, &storage, &date);
    scan_date_folder(&root, &date)
}

#[tauri::command]
pub fn save_pasted_image(
    app: AppHandle,
    storage: State<'_, AppStorage>,
    date: String,
    base64_data: String,
    prefix: Option<String>,
    activity_id: Option<String>,
) -> Result<DateFolderInfo, String> {
    let root = storage.evidence_root();
    let file_name =
        save_pasted_image_to_date_folder(&root, &date, &base64_data, prefix.as_deref())?;

    if let Some(act_id) = activity_id {
        let mut activities = storage.activities.lock().unwrap();
        if let Some(act) = activities.iter_mut().find(|a| a.id == act_id) {
            if !act
                .evidence_files
                .iter()
                .any(|n| n.eq_ignore_ascii_case(&file_name))
            {
                act.evidence_files.push(file_name);
            }
            act.updated_at = Local::now().to_rfc3339();
            storage.persist_activities(&activities)?;
            drop(activities);
            emit_data_updated(&app, "activities");
        }
    }

    emit_data_updated(&app, "evidence");
    trigger_background_drive_sync(&app, &storage, &date);
    scan_date_folder(&root, &date)
}

fn trigger_background_drive_sync(app: &AppHandle, storage: &AppStorage, date: &str) {
    let settings = storage.settings.lock().unwrap().clone();
    if !settings.auto_upload_drive {
        return;
    }
    if gdrive::load_auth_tokens(&storage.data_dir).is_none() {
        return;
    }
    let data_dir = storage.data_dir.clone();
    let evidence_root = storage.evidence_root();
    let date_owned = date.to_string();
    let app_clone = app.clone();
    tauri::async_runtime::spawn(async move {
        if gdrive::sync_date_folder_to_drive(data_dir, evidence_root, settings, date_owned)
            .await
            .is_ok()
        {
            let _ = app_clone.emit("data-updated", "gdrive");
        }
    });
}

#[tauri::command]
pub fn delete_evidence_file(
    app: AppHandle,
    storage: State<'_, AppStorage>,
    date: String,
    file_name: String,
) -> Result<DateFolderInfo, String> {
    let root = storage.evidence_root();
    delete_file_in_date_folder(&root, &date, &file_name)?;

    // Also unlink from any activities on that date
    let mut activities = storage.activities.lock().unwrap();
    let mut changed = false;
    for act in activities.iter_mut().filter(|a| a.date == date) {
        let before = act.evidence_files.len();
        act.evidence_files
            .retain(|n| !n.eq_ignore_ascii_case(&file_name));
        if act.evidence_files.len() != before {
            changed = true;
        }
    }
    if changed {
        let _ = storage.persist_activities(&activities);
    }
    drop(activities);

    if changed {
        emit_data_updated(&app, "activities");
    }
    emit_data_updated(&app, "evidence");
    scan_date_folder(&root, &date)
}

// ======================= SETTINGS & WINDOWS =======================

#[tauri::command]
pub fn get_settings(storage: State<'_, AppStorage>) -> AppSettings {
    storage.settings.lock().unwrap().clone()
}

#[tauri::command]
pub fn update_settings(
    app: AppHandle,
    storage: State<'_, AppStorage>,
    new_settings: AppSettings,
) -> Result<AppSettings, String> {
    let (prev_auto_start, prev_pin_mode, prev_pet_enabled, prev_pet_pin) = {
        let s = storage.settings.lock().unwrap();
        (
            s.auto_start,
            s.pin_mode.clone(),
            s.pet_enabled,
            s.pet_pin_mode.clone(),
        )
    };

    if new_settings.auto_start != prev_auto_start {
        set_windows_autostart(new_settings.auto_start)?;
    }

    if new_settings.pin_mode != prev_pin_mode {
        apply_pin_mode_to_widgets(&app, &new_settings.pin_mode);
    }

    if new_settings.pet_enabled != prev_pet_enabled || new_settings.pet_pin_mode != prev_pet_pin {
        apply_pet_state(&app, new_settings.pet_enabled, &new_settings.pet_pin_mode);
    }

    {
        let mut s = storage.settings.lock().unwrap();
        // Preserve live docking & bounds managed by DockManager
        let docked = s.docked_edge;
        let offset = s.dock_align_offset;
        let bounds = s.window_bounds.clone();
        *s = new_settings.clone();
        s.docked_edge = docked;
        s.dock_align_offset = offset;
        s.window_bounds = bounds;
        storage.persist_settings(&s)?;
    }

    let updated = storage.settings.lock().unwrap().clone();
    emit_data_updated(&app, "settings");
    Ok(updated)
}

pub fn apply_pin_mode_to_widgets(app: &AppHandle, pin_mode: &str) {
    for label in ["todo", "calendar"] {
        if let Some(win) = app.get_webview_window(label) {
            desktop_pin::apply_pin_mode(&win, pin_mode);
        }
    }
}

#[tauri::command]
pub fn set_pin_mode(
    app: AppHandle,
    storage: State<'_, AppStorage>,
    pin_mode: String,
) -> Result<(), String> {
    apply_pin_mode_to_widgets(&app, &pin_mode);
    {
        let mut s = storage.settings.lock().unwrap();
        s.pin_mode = pin_mode;
        storage.persist_settings(&s)?;
    }
    emit_data_updated(&app, "settings");
    Ok(())
}

#[tauri::command]
pub fn set_locked(
    app: AppHandle,
    storage: State<'_, AppStorage>,
    locked: bool,
) -> Result<(), String> {
    {
        let mut s = storage.settings.lock().unwrap();
        s.locked = locked;
        storage.persist_settings(&s)?;
    }
    emit_data_updated(&app, "settings");
    Ok(())
}

pub fn toggle_widgets_impl(app: &AppHandle) -> bool {
    let todo_vis = app
        .get_webview_window("todo")
        .and_then(|w| w.is_visible().ok())
        .unwrap_or(false);
    let cal_vis = app
        .get_webview_window("calendar")
        .and_then(|w| w.is_visible().ok())
        .unwrap_or(false);

    let should_show = !(todo_vis || cal_vis);

    let pin_state = app.state::<DesktopPinState>();
    if !should_show {
        pin_state.set_user_hidden(true);
    }

    for label in ["todo", "calendar"] {
        if let Some(win) = app.get_webview_window(label) {
            if should_show {
                let _ = win.show();
                let _ = win.unminimize();
            } else {
                let _ = win.hide();
            }
        }
    }

    if should_show {
        pin_state.set_user_hidden(false);
        let pin_mode = app
            .state::<AppStorage>()
            .settings
            .lock()
            .unwrap()
            .pin_mode
            .clone();
        apply_pin_mode_to_widgets(app, &pin_mode);
    }

    should_show
}

#[tauri::command]
pub fn toggle_widgets_visibility(app: AppHandle) -> bool {
    toggle_widgets_impl(&app)
}

#[tauri::command]
pub fn hide_widgets(app: AppHandle) {
    app.state::<DesktopPinState>().set_user_hidden(true);
    for label in ["todo", "calendar"] {
        if let Some(win) = app.get_webview_window(label) {
            let _ = win.hide();
        }
    }
}

#[tauri::command]
pub fn open_manager_window(app: AppHandle, tab: Option<String>) {
    if let Some(win) = app.get_webview_window("manager") {
        let _ = win.show();
        let _ = win.unminimize();
        let _ = win.set_focus();
        let _ = app.emit("data-updated", "all");
        if let Some(t) = tab {
            let _ = app.emit("manager-tab", t);
        }
    }
}

#[tauri::command]
pub fn close_manager_window(app: AppHandle) {
    if let Some(win) = app.get_webview_window("manager") {
        let _ = win.hide();
    }
}

#[tauri::command]
pub fn get_dock_state(dock: State<'_, DockManager>) -> DockStatePayload {
    dock.current_payload()
}

#[tauri::command]
pub fn dock_widgets_now(app: AppHandle, dock: State<'_, DockManager>) -> DockStatePayload {
    dock.dock_now(&app)
}

#[tauri::command]
pub fn undock_widgets(app: AppHandle, dock: State<'_, DockManager>) -> DockStatePayload {
    dock.undock(&app)
}

#[tauri::command]
pub fn reset_widget_positions(app: AppHandle, dock: State<'_, DockManager>) {
    app.state::<DesktopPinState>().set_user_hidden(false);
    dock.undock(&app);
    dock.suppress_briefly(350);
    if let Some(todo) = app.get_webview_window("todo") {
        let _ = todo.set_size(PhysicalSize::new(350, 540));
        let _ = todo.set_position(PhysicalPosition::new(80, 90));
        let _ = todo.show();
    }
    if let Some(cal) = app.get_webview_window("calendar") {
        let _ = cal.set_size(PhysicalSize::new(440, 540));
        let _ = cal.set_position(PhysicalPosition::new(456, 90));
        let _ = cal.show();
    }
    let pin_mode = app
        .state::<AppStorage>()
        .settings
        .lock()
        .unwrap()
        .pin_mode
        .clone();
    apply_pin_mode_to_widgets(&app, &pin_mode);
    dock.persist_now(&app);
}

// ======================= EXPORT =======================

#[tauri::command]
pub fn export_excel_report(
    storage: State<'_, AppStorage>,
    request: ExportRequest,
) -> Result<ExportResult, String> {
    let activities = storage.activities.lock().unwrap().clone();
    let root = storage.evidence_root();
    let drive_links = gdrive::load_drive_links(&storage.data_dir);
    export_performance_excel(&activities, &root, &drive_links, &request)
}

#[tauri::command]
pub fn get_default_export_path(
    storage: State<'_, AppStorage>,
    start_date: String,
    end_date: String,
) -> String {
    let root = storage.evidence_root();
    let reports_dir = root.join("Laporan");
    let _ = std::fs::create_dir_all(&reports_dir);
    reports_dir
        .join(format!("Laporan_Kinerja_{start_date}_sd_{end_date}.xlsx"))
        .to_string_lossy()
        .to_string()
}

// ======================= GOOGLE DRIVE =======================

#[tauri::command]
pub fn get_drive_status(storage: State<'_, AppStorage>) -> DriveStatus {
    gdrive::get_drive_status(&storage)
}

#[tauri::command]
pub async fn connect_google_drive(
    app: AppHandle,
    storage: State<'_, AppStorage>,
) -> Result<DriveStatus, String> {
    let data_dir = storage.data_dir.clone();
    let settings = storage.settings.lock().unwrap().clone();
    let status = gdrive::connect_google_drive(data_dir, settings).await?;
    emit_data_updated(&app, "gdrive");
    Ok(status)
}

#[tauri::command]
pub fn disconnect_google_drive(
    app: AppHandle,
    storage: State<'_, AppStorage>,
) -> Result<DriveStatus, String> {
    gdrive::clear_auth_tokens(&storage.data_dir)?;
    emit_data_updated(&app, "gdrive");
    Ok(gdrive::get_drive_status(&storage))
}

#[tauri::command]
pub fn get_drive_links(storage: State<'_, AppStorage>) -> HashMap<String, DateDriveRecord> {
    gdrive::load_drive_links(&storage.data_dir)
}

#[tauri::command]
pub async fn sync_date_to_drive(
    app: AppHandle,
    storage: State<'_, AppStorage>,
    date: String,
) -> Result<DriveSyncResult, String> {
    let data_dir = storage.data_dir.clone();
    let evidence_root = storage.evidence_root();
    let settings = storage.settings.lock().unwrap().clone();
    let res = gdrive::sync_date_folder_to_drive(data_dir, evidence_root, settings, date).await?;
    emit_data_updated(&app, "gdrive");
    Ok(res)
}

#[tauri::command]
pub async fn sync_range_to_drive(
    app: AppHandle,
    storage: State<'_, AppStorage>,
    start_date: String,
    end_date: String,
) -> Result<Vec<DriveSyncResult>, String> {
    let dates: Vec<String> = {
        let acts = storage.activities.lock().unwrap();
        let mut set: Vec<String> = acts
            .iter()
            .filter(|a| a.date >= start_date && a.date <= end_date)
            .map(|a| a.date.clone())
            .collect();
        set.sort();
        set.dedup();
        set
    };

    let data_dir = storage.data_dir.clone();
    let evidence_root = storage.evidence_root();
    let settings = storage.settings.lock().unwrap().clone();

    let mut results = Vec::new();
    for d in dates {
        let r = gdrive::sync_date_folder_to_drive(
            data_dir.clone(),
            evidence_root.clone(),
            settings.clone(),
            d,
        )
        .await?;
        results.push(r);
    }

    emit_data_updated(&app, "gdrive");
    Ok(results)
}

pub fn apply_pet_state(app: &AppHandle, enabled: bool, pin_mode: &str) {
    if let Some(win) = app.get_webview_window("pet") {
        if enabled {
            let _ = win.show();
            let _ = win.unminimize();
            desktop_pin::apply_pin_mode(&win, pin_mode);
        } else {
            let _ = win.hide();
        }
    }
}

#[tauri::command]
pub fn set_pet_enabled(
    app: AppHandle,
    storage: State<'_, AppStorage>,
    enabled: bool,
) -> Result<(), String> {
    let pin_mode = {
        let mut s = storage.settings.lock().unwrap();
        s.pet_enabled = enabled;
        storage.persist_settings(&s)?;
        s.pet_pin_mode.clone()
    };
    apply_pet_state(&app, enabled, &pin_mode);
    emit_data_updated(&app, "settings");
    Ok(())
}

/// Moves the pet by `(dx, dy)` logical pixels, clamping cleanly inside its monitor.
/// Automatically skips movement while Windows is locked / display asleep to protect WebView2 GPU.
#[tauri::command]
pub async fn move_pet_step(app: AppHandle, dx: i32, dy: Option<i32>) -> PetMoveResult {
    use std::sync::Mutex;
    use std::time::{Duration, Instant};

    // Skip moving when Windows workstation is locked or no foreground window exists (screen off/lock)
    #[cfg(target_os = "windows")]
    {
        let fg = unsafe { windows_sys::Win32::UI::WindowsAndMessaging::GetForegroundWindow() };
        if fg.is_null() {
            return PetMoveResult::default();
        }
    }

    static CACHED_BOUNDS: Mutex<Option<(i32, i32, i32, i32, f64, Instant)>> = Mutex::new(None);

    let Some(win) = app.get_webview_window("pet") else {
        return PetMoveResult::default();
    };

    // Fast-path cached monitor work area (refreshed every 4 seconds)
    let (min_x, max_x, min_y, max_y, scale) = {
        let mut guard = CACHED_BOUNDS.lock().unwrap();
        let valid = guard
            .as_ref()
            .filter(|(_, _, _, _, _, ts)| ts.elapsed() < Duration::from_secs(4))
            .copied();

        if let Some((lx, rx, ty, by, sc, _)) = valid {
            (lx, rx, ty, by, sc)
        } else {
            let scale = win.scale_factor().unwrap_or(1.0);
            let size = win.outer_size().unwrap_or(PhysicalSize::new(
                (250.0 * scale) as u32,
                (225.0 * scale) as u32,
            ));
            let bounds = if let Ok(Some(mon)) = win.current_monitor() {
                let mpos = mon.position();
                let msize = mon.size();
                let margin = (10.0 * scale).round() as i32;
                let left = mpos.x + margin;
                let right = mpos.x + msize.width as i32 - size.width as i32 - margin;
                let top = mpos.y + margin;
                let bottom = mpos.y + msize.height as i32
                    - size.height as i32
                    - (44.0 * scale).round() as i32;
                (left, right.max(left), top, bottom.max(top), scale)
            } else {
                (10, 1600, 10, 900, scale)
            };
            *guard = Some((bounds.0, bounds.1, bounds.2, bounds.3, bounds.4, Instant::now()));
            bounds
        }
    };

    let Ok(pos) = win.outer_position() else {
        return PetMoveResult::default();
    };

    let step_x = (dx as f64 * scale).round() as i32;
    let step_y = (dy.unwrap_or(0) as f64 * scale).round() as i32;

    let raw_x = pos.x + step_x;
    let clamped_x = raw_x.clamp(min_x, max_x);
    let hit_x = clamped_x != raw_x;

    let raw_y = pos.y + step_y;
    let clamped_y = if step_y != 0 {
        raw_y.clamp(min_y, max_y)
    } else {
        pos.y
    };
    let hit_y = step_y != 0 && clamped_y != raw_y;

    if clamped_x != pos.x || clamped_y != pos.y {
        let win_clone = win.clone();
        let _ = app.run_on_main_thread(move || {
            let _ = win_clone.set_position(PhysicalPosition::new(clamped_x, clamped_y));
        });
    }

    let edge_tol = (6.0 * scale).round() as i32;
    PetMoveResult {
        hit_x,
        hit_y,
        at_left: clamped_x <= min_x + edge_tol,
        at_right: clamped_x >= max_x - edge_tol,
        at_top: clamped_y <= min_y + edge_tol,
        at_bottom: clamped_y >= max_y - edge_tol,
    }
}

#[tauri::command]
pub fn get_pet_position(app: AppHandle) -> Option<(f64, f64)> {
    let win = app.get_webview_window("pet")?;
    let pos = win.outer_position().ok()?;
    let scale = win.scale_factor().unwrap_or(1.0);
    Some((pos.x as f64 / scale, pos.y as f64 / scale))
}

#[tauri::command]
pub fn set_pet_position(app: AppHandle, x: f64, y: f64) {
    if let Some(win) = app.get_webview_window("pet") {
        let scale = win.scale_factor().unwrap_or(1.0);
        let px = (x * scale).round() as i32;
        let py = (y * scale).round() as i32;
        let _ = app.run_on_main_thread(move || {
            let _ = win.set_position(PhysicalPosition::new(px, py));
        });
    }
}

#[tauri::command]
pub fn save_pet_position(app: AppHandle, storage: State<'_, AppStorage>) {
    if let Some(win) = app.get_webview_window("pet") {
        if let (Ok(pos), Ok(size)) = (win.outer_position(), win.outer_size()) {
            if pos.x > -10000 && pos.y > -10000 && size.width > 50 && size.height > 50 {
                let mut s = storage.settings.lock().unwrap();
                s.window_bounds.insert(
                    "pet".to_string(),
                    crate::models::WindowBounds {
                        x: pos.x,
                        y: pos.y,
                        width: size.width,
                        height: size.height,
                    },
                );
                let _ = storage.persist_settings(&s);
            }
        }
    }
}

#[tauri::command]
pub fn open_url_in_browser(url: String) -> Result<(), String> {
    if !url.starts_with("https://") && !url.starts_with("http://") {
        return Err("URL tidak valid".to_string());
    }
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        let escaped = url.replace('&', "^&");
        std::process::Command::new("cmd")
            .args(["/C", "start", "", &escaped])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("Gagal membuka browser: {e}"))?;
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    {
        Err("Hanya didukung di Windows".to_string())
    }
}
