use crate::storage::AppStorage;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Duration;
use tauri::{AppHandle, Manager, WebviewWindow};

pub struct DesktopPinState {
    pub user_hidden: AtomicBool,
}

impl DesktopPinState {
    pub fn new() -> Self {
        Self {
            user_hidden: AtomicBool::new(false),
        }
    }

    pub fn set_user_hidden(&self, hidden: bool) {
        self.user_hidden.store(hidden, Ordering::SeqCst);
    }

    pub fn is_user_hidden(&self) -> bool {
        self.user_hidden.load(Ordering::SeqCst)
    }
}

#[cfg(target_os = "windows")]
mod win32 {
    use super::*;
    use std::ptr::null_mut;
    use windows_sys::Win32::Foundation::HWND;
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        FindWindowExW, FindWindowW, GetForegroundWindow, GetParent, GetWindow, GetWindowLongPtrW,
        IsIconic, SetWindowLongPtrW, SetWindowPos, ShowWindow, GWLP_HWNDPARENT, GWL_EXSTYLE,
        GWL_STYLE, GW_HWNDPREV, HWND_BOTTOM, HWND_TOP, SWP_ASYNCWINDOWPOS, SWP_NOACTIVATE,
        SWP_NOMOVE, SWP_NOOWNERZORDER, SWP_NOSIZE, SW_SHOWNOACTIVATE, WS_EX_APPWINDOW,
        WS_EX_TOOLWINDOW, WS_MAXIMIZEBOX, WS_MINIMIZEBOX,
    };

    fn wide(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(std::iter::once(0)).collect()
    }

    /// Finds the top-level desktop host window (either Progman or the WorkerW hosting SHELLDLL_DefView).
    pub fn find_desktop_shell_host() -> HWND {
        unsafe {
            let progman_cls = wide("Progman");
            let defview_cls = wide("SHELLDLL_DefView");
            let worker_cls = wide("WorkerW");

            let progman = FindWindowW(progman_cls.as_ptr(), null_mut());
            if !progman.is_null() {
                let def = FindWindowExW(progman, null_mut(), defview_cls.as_ptr(), null_mut());
                if !def.is_null() {
                    return progman;
                }
            }

            let mut worker: HWND = null_mut();
            loop {
                worker = FindWindowExW(null_mut(), worker, worker_cls.as_ptr(), null_mut());
                if worker.is_null() {
                    break;
                }
                let def = FindWindowExW(worker, null_mut(), defview_cls.as_ptr(), null_mut());
                if !def.is_null() {
                    return worker;
                }
            }

            progman
        }
    }

    fn is_desktop_foreground(owner: HWND) -> bool {
        if owner.is_null() {
            return false;
        }
        unsafe {
            let fg = GetForegroundWindow();
            if fg.is_null() {
                return false;
            }
            if fg == owner {
                return true;
            }
            let parent = GetParent(fg);
            if parent == owner {
                return true;
            }
            if !parent.is_null() && GetParent(parent) == owner {
                return true;
            }
            false
        }
    }

    fn ensure_widget_styles(hwnd: HWND) {
        unsafe {
            let style = GetWindowLongPtrW(hwnd, GWL_STYLE);
            let new_style = style & !(WS_MINIMIZEBOX as isize) & !(WS_MAXIMIZEBOX as isize);
            if new_style != style {
                SetWindowLongPtrW(hwnd, GWL_STYLE, new_style);
            }

            let ex = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
            let new_ex = (ex | (WS_EX_TOOLWINDOW as isize)) & !(WS_EX_APPWINDOW as isize);
            if new_ex != ex {
                SetWindowLongPtrW(hwnd, GWL_EXSTYLE, new_ex);
            }
        }
    }

    /// MUST be called on the main UI thread (or via run_on_main_thread) to avoid Win32 deadlocks.
    pub fn apply_desktop_pin_on_main(win: &WebviewWindow) {
        let _ = win.set_always_on_top(false);
        let _ = win.set_always_on_bottom(false);

        let Ok(raw_hwnd) = win.hwnd() else {
            return;
        };
        let hwnd = raw_hwnd.0 as HWND;
        ensure_widget_styles(hwnd);

        let owner = find_desktop_shell_host();
        unsafe {
            if !owner.is_null() {
                let current_owner = GetWindowLongPtrW(hwnd, GWLP_HWNDPARENT);
                if current_owner != (owner as isize) {
                    SetWindowLongPtrW(hwnd, GWLP_HWNDPARENT, owner as isize);
                }
            }

            if IsIconic(hwnd) != 0 {
                ShowWindow(hwnd, SW_SHOWNOACTIVATE);
            }

            let z_target = if is_desktop_foreground(owner) {
                HWND_TOP
            } else {
                HWND_BOTTOM
            };
            SetWindowPos(
                hwnd,
                z_target,
                0,
                0,
                0,
                0,
                SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOOWNERZORDER | SWP_ASYNCWINDOWPOS,
            );
        }
    }

    pub fn apply_top_pin_on_main(win: &WebviewWindow) {
        if let Ok(raw_hwnd) = win.hwnd() {
            let hwnd = raw_hwnd.0 as HWND;
            unsafe {
                if GetWindowLongPtrW(hwnd, GWLP_HWNDPARENT) != 0 {
                    SetWindowLongPtrW(hwnd, GWLP_HWNDPARENT, 0);
                }
            }
        }
        let _ = win.set_always_on_bottom(false);
        let _ = win.set_always_on_top(true);
    }

    fn is_window_above(candidate_above: HWND, target: HWND) -> bool {
        if candidate_above.is_null() || target.is_null() {
            return false;
        }
        unsafe {
            let mut cur = GetWindow(target, GW_HWNDPREV);
            let mut guard = 0;
            while !cur.is_null() && guard < 256 {
                if cur == candidate_above {
                    return true;
                }
                cur = GetWindow(cur, GW_HWNDPREV);
                guard += 1;
            }
            false
        }
    }

    /// Runs strictly on the main UI thread so Win32 SetWindowPos / SetWindowLongPtrW NEVER deadlock!
    pub fn check_and_repair_desktop_pin_on_main(app: &AppHandle) {
        let pin_state = app.state::<DesktopPinState>();

        let (is_desktop_mode, pet_desktop_mode) = {
            let storage = app.state::<AppStorage>();
            let Ok(s) = storage.settings.try_lock() else {
                return;
            };
            (s.pin_mode != "top", s.pet_enabled && s.pet_pin_mode != "top")
        };
        if !is_desktop_mode && !pet_desktop_mode {
            return;
        }

        // Skip touching windows while Windows is locked / display sleeping
        if unsafe { GetForegroundWindow().is_null() } {
            return;
        }

        let owner = find_desktop_shell_host();
        if owner.is_null() {
            return;
        }
        let desktop_fg = is_desktop_foreground(owner);

        let mut targets: Vec<&str> = Vec::new();
        if is_desktop_mode && !pin_state.is_user_hidden() {
            targets.push("todo");
            targets.push("calendar");
        }
        if pet_desktop_mode {
            targets.push("pet");
        }

        for label in targets {
            let Some(win) = app.get_webview_window(label) else {
                continue;
            };
            let Ok(raw_hwnd) = win.hwnd() else {
                continue;
            };
            let hwnd = raw_hwnd.0 as HWND;

            unsafe {
                let mut needs_z_fix = false;

                let current_owner = GetWindowLongPtrW(hwnd, GWLP_HWNDPARENT);
                if current_owner != (owner as isize) {
                    ensure_widget_styles(hwnd);
                    SetWindowLongPtrW(hwnd, GWLP_HWNDPARENT, owner as isize);
                    needs_z_fix = true;
                }

                if IsIconic(hwnd) != 0 {
                    ShowWindow(hwnd, SW_SHOWNOACTIVATE);
                    needs_z_fix = true;
                }

                let covered_by_desktop = is_window_above(owner, hwnd);
                if covered_by_desktop {
                    needs_z_fix = true;
                }

                if needs_z_fix {
                    let z_target = if desktop_fg || covered_by_desktop {
                        HWND_TOP
                    } else {
                        HWND_BOTTOM
                    };
                    SetWindowPos(
                        hwnd,
                        z_target,
                        0,
                        0,
                        0,
                        0,
                        SWP_NOMOVE
                            | SWP_NOSIZE
                            | SWP_NOACTIVATE
                            | SWP_NOOWNERZORDER
                            | SWP_ASYNCWINDOWPOS,
                    );
                }
            }
        }
    }
}

pub fn apply_pin_mode(win: &WebviewWindow, pin_mode: &str) {
    #[cfg(target_os = "windows")]
    {
        let win_clone = win.clone();
        let mode = pin_mode.to_string();
        let _ = win.app_handle().run_on_main_thread(move || {
            if mode == "top" {
                win32::apply_top_pin_on_main(&win_clone);
            } else {
                win32::apply_desktop_pin_on_main(&win_clone);
            }
        });
    }

    #[cfg(not(target_os = "windows"))]
    {
        if pin_mode == "top" {
            let _ = win.set_always_on_bottom(false);
            let _ = win.set_always_on_top(true);
        } else {
            let _ = win.set_always_on_top(false);
            let _ = win.set_always_on_bottom(true);
        }
    }
}

pub fn start_watcher(app: AppHandle) {
    #[cfg(target_os = "windows")]
    {
        let in_flight = Arc::new(AtomicBool::new(false));
        std::thread::spawn(move || {
            // Wait for WebView2 windows to finish booting before polling
            std::thread::sleep(Duration::from_millis(2200));
            loop {
                std::thread::sleep(Duration::from_millis(650));
                if in_flight.swap(true, Ordering::SeqCst) {
                    continue;
                }
                let app_clone = app.clone();
                let flag = in_flight.clone();
                let scheduled = app.run_on_main_thread(move || {
                    win32::check_and_repair_desktop_pin_on_main(&app_clone);
                    flag.store(false, Ordering::SeqCst);
                });
                if scheduled.is_err() {
                    in_flight.store(false, Ordering::SeqCst);
                    break;
                }
            }
        });
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = app;
    }
}
