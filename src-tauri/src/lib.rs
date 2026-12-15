mod commands;
mod desktop_pin;
mod docking;
mod exporter;
mod gdrive;
mod models;
mod storage;

use commands::{apply_pet_state, apply_pin_mode_to_widgets, toggle_widgets_impl};
use desktop_pin::DesktopPinState;
use docking::DockManager;
use storage::AppStorage;
use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Emitter, Manager, PhysicalPosition, PhysicalSize, WindowEvent,
};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _shortcut, event| {
                    if event.state() == ShortcutState::Pressed {
                        toggle_widgets_impl(app);
                    }
                })
                .build(),
        )
        .setup(|app| {
            let app_data_dir = app
                .path()
                .app_data_dir()
                .unwrap_or_else(|_| std::path::PathBuf::from("."));
            let storage = AppStorage::new(app_data_dir);

            let (
                initial_dock,
                initial_offset,
                pin_mode,
                shortcut_str,
                saved_bounds,
                pet_enabled,
                pet_pin_mode,
            ) = {
                let s = storage.settings.lock().unwrap();
                (
                    s.docked_edge,
                    s.dock_align_offset,
                    s.pin_mode.clone(),
                    s.shortcut.clone(),
                    s.window_bounds.clone(),
                    s.pet_enabled,
                    s.pet_pin_mode.clone(),
                )
            };

            let dock_manager = DockManager::new(initial_dock, initial_offset);
            dock_manager.suppress_briefly(700);

            app.manage(storage);
            app.manage(dock_manager);
            app.manage(DesktopPinState::new());

            // Restore saved window bounds & pin mode
            for label in ["todo", "calendar"] {
                if let Some(win) = app.get_webview_window(label) {
                    if let Some(b) = saved_bounds.get(label) {
                        if b.width >= 260 && b.height >= 300 && b.x > -10000 && b.y > -10000 {
                            let _ = win.set_size(PhysicalSize::new(b.width, b.height));
                            let _ = win.set_position(PhysicalPosition::new(b.x, b.y));
                        }
                    }
                }
            }
            apply_pin_mode_to_widgets(app.handle(), &pin_mode);

            // Position & initialize Desktop Pet window
            if let Some(pet_win) = app.get_webview_window("pet") {
                if let Some(b) = saved_bounds.get("pet") {
                    if b.x > -10000 && b.y > -10000 {
                        let _ = pet_win.set_position(PhysicalPosition::new(b.x, b.y));
                    }
                } else if let Ok(Some(mon)) = pet_win.primary_monitor() {
                    let mpos = mon.position();
                    let msize = mon.size();
                    let scale = mon.scale_factor();
                    let pw = (250.0 * scale) as i32;
                    let ph = (225.0 * scale) as i32;
                    let taskbar_h = (56.0 * scale) as i32;
                    let x = mpos.x + msize.width as i32 - pw - (40.0 * scale) as i32;
                    let y = mpos.y + msize.height as i32 - ph - taskbar_h;
                    let _ = pet_win.set_position(PhysicalPosition::new(x.max(20), y.max(20)));
                }
            }
            apply_pet_state(app.handle(), pet_enabled, &pet_pin_mode);
            desktop_pin::start_watcher(app.handle().clone());

            // Register global shortcut (default Ctrl+Shift+K)
            if !shortcut_str.trim().is_empty() {
                let _ = app.global_shortcut().register(shortcut_str.as_str());
            }

            // Build Windows System Tray
            let toggle_item = MenuItem::with_id(
                app,
                "toggle",
                "Tampilkan / Sembunyikan Widget (Ctrl+Shift+K)",
                true,
                None::<&str>,
            )?;
            let sep1 = PredefinedMenuItem::separator(app)?;
            let pin_desktop = MenuItem::with_id(
                app,
                "pin_desktop",
                "Mode Nempel di Desktop",
                true,
                None::<&str>,
            )?;
            let pin_top = MenuItem::with_id(
                app,
                "pin_top",
                "Mode Melayang di Atas (Always on Top)",
                true,
                None::<&str>,
            )?;
            let dock_toggle = MenuItem::with_id(
                app,
                "dock_toggle",
                "Gabungkan / Pisahkan Widget",
                true,
                None::<&str>,
            )?;
            let pet_top = MenuItem::with_id(
                app,
                "pet_top",
                "Pet: Muncul di Atas Semua Aplikasi",
                true,
                None::<&str>,
            )?;
            let pet_desktop = MenuItem::with_id(
                app,
                "pet_desktop",
                "Pet: Hanya di Desktop",
                true,
                None::<&str>,
            )?;
            let pet_off = MenuItem::with_id(
                app,
                "pet_off",
                "Pet: Tidak Muncul (Nonaktif)",
                true,
                None::<&str>,
            )?;
            let sep2 = PredefinedMenuItem::separator(app)?;
            let sep_pet = PredefinedMenuItem::separator(app)?;
            let open_report = MenuItem::with_id(
                app,
                "open_report",
                "Buka Laporan Kinerja & Ekspor",
                true,
                None::<&str>,
            )?;
            let open_settings = MenuItem::with_id(
                app,
                "open_settings",
                "Pengaturan Widget",
                true,
                None::<&str>,
            )?;
            let reset_pos = MenuItem::with_id(
                app,
                "reset_pos",
                "Reset Posisi Widget",
                true,
                None::<&str>,
            )?;
            let reload_all = MenuItem::with_id(
                app,
                "reload_all",
                "Muat Ulang Widget & Pet",
                true,
                None::<&str>,
            )?;
            let sep3 = PredefinedMenuItem::separator(app)?;
            let quit_item = MenuItem::with_id(app, "quit", "Keluar KinerjaDesk", true, None::<&str>)?;

            let tray_menu = Menu::with_items(
                app,
                &[
                    &toggle_item,
                    &sep1,
                    &pin_desktop,
                    &pin_top,
                    &dock_toggle,
                    &sep2,
                    &pet_top,
                    &pet_desktop,
                    &pet_off,
                    &sep_pet,
                    &open_report,
                    &open_settings,
                    &reset_pos,
                    &reload_all,
                    &sep3,
                    &quit_item,
                ],
            )?;

            let mut tray_builder = TrayIconBuilder::with_id("kinerjadesk-tray")
                .menu(&tray_menu)
                .tooltip("KinerjaDesk — Klik untuk Tampilkan/Sembunyikan Widget")
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "toggle" => {
                        toggle_widgets_impl(app);
                    }
                    "pin_desktop" => {
                        apply_pin_mode_to_widgets(app, "desktop");
                        let st = app.state::<AppStorage>();
                        let mut s = st.settings.lock().unwrap();
                        s.pin_mode = "desktop".to_string();
                        let _ = st.persist_settings(&s);
                        let _ = app.emit("data-updated", "settings");
                    }
                    "pin_top" => {
                        apply_pin_mode_to_widgets(app, "top");
                        let st = app.state::<AppStorage>();
                        let mut s = st.settings.lock().unwrap();
                        s.pin_mode = "top".to_string();
                        let _ = st.persist_settings(&s);
                        let _ = app.emit("data-updated", "settings");
                    }
                    "dock_toggle" => {
                        let dock = app.state::<DockManager>();
                        if dock.current_payload().docked_edge.is_some() {
                            dock.undock(app);
                        } else {
                            dock.dock_now(app);
                        }
                    }
                    "pet_top" => {
                        let st = app.state::<AppStorage>();
                        {
                            let mut s = st.settings.lock().unwrap();
                            s.pet_enabled = true;
                            s.pet_pin_mode = "top".to_string();
                            let _ = st.persist_settings(&s);
                        }
                        apply_pet_state(app, true, "top");
                        let _ = app.emit("data-updated", "settings");
                    }
                    "pet_desktop" => {
                        let st = app.state::<AppStorage>();
                        {
                            let mut s = st.settings.lock().unwrap();
                            s.pet_enabled = true;
                            s.pet_pin_mode = "desktop".to_string();
                            let _ = st.persist_settings(&s);
                        }
                        apply_pet_state(app, true, "desktop");
                        let _ = app.emit("data-updated", "settings");
                    }
                    "pet_off" => {
                        let st = app.state::<AppStorage>();
                        {
                            let mut s = st.settings.lock().unwrap();
                            s.pet_enabled = false;
                            let _ = st.persist_settings(&s);
                        }
                        apply_pet_state(app, false, "top");
                        let _ = app.emit("data-updated", "settings");
                    }
                    "open_report" => {
                        if let Some(win) = app.get_webview_window("manager") {
                            let _ = win.show();
                            let _ = win.unminimize();
                            let _ = win.set_focus();
                            let _ = app.emit("data-updated", "all");
                            let _ = app.emit("manager-tab", "report");
                        }
                    }
                    "open_settings" => {
                        if let Some(win) = app.get_webview_window("manager") {
                            let _ = win.show();
                            let _ = win.unminimize();
                            let _ = win.set_focus();
                            let _ = app.emit("data-updated", "all");
                            let _ = app.emit("manager-tab", "settings");
                        }
                    }
                    "reset_pos" => {
                        let dock = app.state::<DockManager>();
                        dock.undock(app);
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
                        dock.persist_now(app);
                    }
                    "reload_all" => {
                        for label in ["todo", "calendar", "pet"] {
                            if let Some(win) = app.get_webview_window(label) {
                                let _ = win.reload();
                            }
                        }
                    }
                    "quit" => {
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        toggle_widgets_impl(tray.app_handle());
                    }
                });

            if let Some(icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(icon.clone());
            }

            let _ = tray_builder.build(app)?;

            // Broadcast initial data-ready signal so any early-mounted webviews immediately sync
            let ready_handle = app.handle().clone();
            let _ = ready_handle.emit("data-updated", "all");
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_millis(600));
                let _ = ready_handle.emit("data-updated", "all");
            });

            Ok(())
        })
        .on_window_event(|window, event| {
            let label = window.label().to_string();
            match event {
                WindowEvent::Moved(_) => {
                    if label == "todo" || label == "calendar" {
                        let dock = window.app_handle().state::<DockManager>();
                        dock.on_window_moved(window.app_handle(), &label);
                    }
                }
                WindowEvent::Resized(_) => {
                    if label == "todo" || label == "calendar" {
                        let dock = window.app_handle().state::<DockManager>();
                        dock.on_window_resized(window.app_handle(), &label);
                    }
                }
                WindowEvent::CloseRequested { api, .. } => {
                    // Keep app alive in System Tray; hide instead of destroying window
                    api.prevent_close();
                    if label == "todo" || label == "calendar" {
                        window
                            .app_handle()
                            .state::<DesktopPinState>()
                            .set_user_hidden(true);
                    } else if label == "pet" {
                        let st = window.app_handle().state::<AppStorage>();
                        let mut s = st.settings.lock().unwrap();
                        s.pet_enabled = false;
                        let _ = st.persist_settings(&s);
                        let _ = window.app_handle().emit("data-updated", "settings");
                    }
                    let _ = window.hide();
                }
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_todos,
            commands::save_todo,
            commands::toggle_todo,
            commands::delete_todo,
            commands::promote_todo_to_activity,
            commands::get_activities,
            commands::save_activity,
            commands::delete_activity,
            commands::get_date_folder_info,
            commands::get_month_evidence_counts,
            commands::open_date_folder,
            commands::open_evidence_file,
            commands::copy_files_to_date_folder,
            commands::save_pasted_image,
            commands::delete_evidence_file,
            commands::get_settings,
            commands::update_settings,
            commands::set_pin_mode,
            commands::set_locked,
            commands::toggle_widgets_visibility,
            commands::hide_widgets,
            commands::open_manager_window,
            commands::close_manager_window,
            commands::get_dock_state,
            commands::dock_widgets_now,
            commands::undock_widgets,
            commands::reset_widget_positions,
            commands::export_excel_report,
            commands::get_default_export_path,
            commands::get_drive_status,
            commands::connect_google_drive,
            commands::disconnect_google_drive,
            commands::get_drive_links,
            commands::sync_date_to_drive,
            commands::sync_range_to_drive,
            commands::open_url_in_browser,
            commands::set_pet_enabled,
            commands::move_pet_step,
            commands::get_pet_position,
            commands::set_pet_position,
            commands::save_pet_position,
        ])
        .run(tauri::generate_context!())
        .expect("error while running KinerjaDesk");
}
