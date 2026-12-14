use crate::models::{DockEdge, DockStatePayload, WindowBounds};
use crate::storage::AppStorage;
use std::collections::HashMap;
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewWindow};

const SNAP_DISTANCE_LOGICAL: f64 = 28.0;
const ALIGN_MAGNET_LOGICAL: f64 = 48.0;
const UNDOCK_GAP_LOGICAL: f64 = 18.0;

#[derive(Debug, Clone, Copy)]
struct Rect {
    x: i32,
    y: i32,
    w: i32,
    h: i32,
}

impl Rect {
    fn right(&self) -> i32 {
        self.x + self.w
    }
    fn bottom(&self) -> i32 {
        self.y + self.h
    }
}

fn get_rect(win: &WebviewWindow) -> Option<Rect> {
    let pos = win.outer_position().ok()?;
    let size = win.outer_size().ok()?;
    Some(Rect {
        x: pos.x,
        y: pos.y,
        w: size.width as i32,
        h: size.height as i32,
    })
}

struct DockInner {
    docked_edge: Option<DockEdge>,
    preview_edge: Option<DockEdge>,
    align_offset: i32,
    move_seq: u64,
    save_seq: u64,
    expected_pos: HashMap<String, (i32, i32, Instant)>,
    suppress_until: Option<Instant>,
}

pub struct DockManager {
    inner: Mutex<DockInner>,
}

impl DockManager {
    pub fn new(initial_edge: Option<DockEdge>, initial_align_offset: i32) -> Self {
        Self {
            inner: Mutex::new(DockInner {
                docked_edge: initial_edge,
                preview_edge: None,
                align_offset: initial_align_offset,
                move_seq: 0,
                save_seq: 0,
                expected_pos: HashMap::new(),
                suppress_until: None,
            }),
        }
    }

    pub fn current_payload(&self) -> DockStatePayload {
        let g = self.inner.lock().unwrap();
        DockStatePayload {
            docked_edge: g.docked_edge,
            preview_edge: g.preview_edge,
        }
    }

    pub fn emit_state(&self, app: &AppHandle) {
        let payload = self.current_payload();
        let _ = app.emit("dock-state-changed", payload);
    }

    pub fn suppress_briefly(&self, millis: u64) {
        let mut g = self.inner.lock().unwrap();
        g.suppress_until = Some(Instant::now() + Duration::from_millis(millis));
    }

    fn set_win_pos_guarded(&self, win: &WebviewWindow, label: &str, x: i32, y: i32) {
        {
            let mut g = self.inner.lock().unwrap();
            g.expected_pos
                .insert(label.to_string(), (x, y, Instant::now()));
        }
        let _ = win.set_position(PhysicalPosition::new(x, y));
    }

    fn is_expected_echo(&self, label: &str, x: i32, y: i32) -> bool {
        let mut g = self.inner.lock().unwrap();
        if let Some(until) = g.suppress_until {
            if Instant::now() < until {
                return true;
            }
        }
        if let Some((ex, ey, ts)) = g.expected_pos.get(label).copied() {
            if ts.elapsed() < Duration::from_millis(280)
                && (ex - x).abs() <= 3
                && (ey - y).abs() <= 3
            {
                g.expected_pos.remove(label);
                return true;
            }
            if ts.elapsed() >= Duration::from_millis(280) {
                g.expected_pos.remove(label);
            }
        }
        false
    }

    pub fn on_window_moved(&self, app: &AppHandle, moved_label: &str) {
        if moved_label != "todo" && moved_label != "calendar" {
            return;
        }

        let Some(todo_win) = app.get_webview_window("todo") else {
            return;
        };
        let Some(cal_win) = app.get_webview_window("calendar") else {
            return;
        };

        // Ignore moves when hidden or minimized
        if !todo_win.is_visible().unwrap_or(false) || !cal_win.is_visible().unwrap_or(false) {
            return;
        }

        let Some(todo_rect) = get_rect(&todo_win) else {
            return;
        };
        let Some(cal_rect) = get_rect(&cal_win) else {
            return;
        };

        // Windows minimized sentinel position (-32000)
        if todo_rect.x < -10000 || cal_rect.x < -10000 {
            return;
        }

        let moved_rect = if moved_label == "todo" {
            todo_rect
        } else {
            cal_rect
        };

        if self.is_expected_echo(moved_label, moved_rect.x, moved_rect.y) {
            return;
        }

        let (docked_edge, align_offset) = {
            let g = self.inner.lock().unwrap();
            (g.docked_edge, g.align_offset)
        };

        if let Some(edge) = docked_edge {
            // Move partner smoothly with the dragged window
            if moved_label == "todo" {
                let (cx, cy) = match edge {
                    DockEdge::TodoLeft => (todo_rect.right(), todo_rect.y - align_offset),
                    DockEdge::TodoRight => (todo_rect.x - cal_rect.w, todo_rect.y - align_offset),
                    DockEdge::TodoTop => (todo_rect.x - align_offset, todo_rect.bottom()),
                    DockEdge::TodoBottom => (todo_rect.x - align_offset, todo_rect.y - cal_rect.h),
                };
                if (cx - cal_rect.x).abs() > 0 || (cy - cal_rect.y).abs() > 0 {
                    self.set_win_pos_guarded(&cal_win, "calendar", cx, cy);
                }
            } else {
                let (tx, ty) = match edge {
                    DockEdge::TodoLeft => (cal_rect.x - todo_rect.w, cal_rect.y + align_offset),
                    DockEdge::TodoRight => (cal_rect.right(), cal_rect.y + align_offset),
                    DockEdge::TodoTop => (cal_rect.x + align_offset, cal_rect.y - todo_rect.h),
                    DockEdge::TodoBottom => (cal_rect.x + align_offset, cal_rect.bottom()),
                };
                if (tx - todo_rect.x).abs() > 0 || (ty - todo_rect.y).abs() > 0 {
                    self.set_win_pos_guarded(&todo_win, "todo", tx, ty);
                }
            }
            self.schedule_persist(app);
            return;
        }

        // Undocked: check magnetic proximity
        let scale = todo_win.scale_factor().unwrap_or(1.0);
        let threshold = (SNAP_DISTANCE_LOGICAL * scale).round() as i32;
        let candidate = detect_snap_candidate(todo_rect, cal_rect, threshold);

        let (preview_changed, seq) = {
            let mut g = self.inner.lock().unwrap();
            let changed = g.preview_edge != candidate;
            g.preview_edge = candidate;
            g.move_seq = g.move_seq.wrapping_add(1);
            (changed, g.move_seq)
        };

        if preview_changed {
            self.emit_state(app);
        }

        if candidate.is_some() {
            let app_clone = app.clone();
            let anchor_label = moved_label.to_string();
            std::thread::spawn(move || {
                std::thread::sleep(Duration::from_millis(165));
                let mgr = app_clone.state::<DockManager>();
                let should_snap = {
                    let g = mgr.inner.lock().unwrap();
                    g.move_seq == seq && g.docked_edge.is_none() && g.preview_edge.is_some()
                };
                if should_snap {
                    mgr.commit_snap(&app_clone, &anchor_label);
                }
            });
        } else {
            self.schedule_persist(app);
        }
    }

    pub fn on_window_resized(&self, app: &AppHandle, resized_label: &str) {
        if resized_label != "todo" && resized_label != "calendar" {
            return;
        }

        let (docked_edge, align_offset) = {
            let g = self.inner.lock().unwrap();
            (g.docked_edge, g.align_offset)
        };

        if let Some(edge) = docked_edge {
            if let (Some(todo_win), Some(cal_win)) = (
                app.get_webview_window("todo"),
                app.get_webview_window("calendar"),
            ) {
                if let (Some(todo_rect), Some(cal_rect)) =
                    (get_rect(&todo_win), get_rect(&cal_win))
                {
                    if resized_label == "todo" {
                        let (cx, cy) = match edge {
                            DockEdge::TodoLeft => (todo_rect.right(), todo_rect.y - align_offset),
                            DockEdge::TodoRight => {
                                (todo_rect.x - cal_rect.w, todo_rect.y - align_offset)
                            }
                            DockEdge::TodoTop => (todo_rect.x - align_offset, todo_rect.bottom()),
                            DockEdge::TodoBottom => {
                                (todo_rect.x - align_offset, todo_rect.y - cal_rect.h)
                            }
                        };
                        self.set_win_pos_guarded(&cal_win, "calendar", cx, cy);
                    } else {
                        let (tx, ty) = match edge {
                            DockEdge::TodoLeft => {
                                (cal_rect.x - todo_rect.w, cal_rect.y + align_offset)
                            }
                            DockEdge::TodoRight => (cal_rect.right(), cal_rect.y + align_offset),
                            DockEdge::TodoTop => {
                                (cal_rect.x + align_offset, cal_rect.y - todo_rect.h)
                            }
                            DockEdge::TodoBottom => {
                                (cal_rect.x + align_offset, cal_rect.bottom())
                            }
                        };
                        self.set_win_pos_guarded(&todo_win, "todo", tx, ty);
                    }
                }
            }
        }

        self.schedule_persist(app);
    }

    fn commit_snap(&self, app: &AppHandle, moved_label: &str) {
        let Some(todo_win) = app.get_webview_window("todo") else {
            return;
        };
        let Some(cal_win) = app.get_webview_window("calendar") else {
            return;
        };
        let Some(todo_rect) = get_rect(&todo_win) else {
            return;
        };
        let Some(cal_rect) = get_rect(&cal_win) else {
            return;
        };

        let scale = todo_win.scale_factor().unwrap_or(1.0);
        let threshold = (SNAP_DISTANCE_LOGICAL * scale).round() as i32;
        let align_magnet = (ALIGN_MAGNET_LOGICAL * scale).round() as i32;

        let Some(edge) = detect_snap_candidate(todo_rect, cal_rect, threshold) else {
            let mut g = self.inner.lock().unwrap();
            g.preview_edge = None;
            drop(g);
            self.emit_state(app);
            return;
        };

        // Compute flush alignment, snapping top/left edges cleanly if close
        let align_offset = match edge {
            DockEdge::TodoLeft | DockEdge::TodoRight => {
                let diff = todo_rect.y - cal_rect.y;
                if diff.abs() <= align_magnet {
                    0
                } else {
                    diff
                }
            }
            DockEdge::TodoTop | DockEdge::TodoBottom => {
                let diff = todo_rect.x - cal_rect.x;
                if diff.abs() <= align_magnet {
                    0
                } else {
                    diff
                }
            }
        };

        // Move the dragged window flush against the stationary window
        if moved_label == "todo" {
            let (tx, ty) = match edge {
                DockEdge::TodoLeft => (cal_rect.x - todo_rect.w, cal_rect.y + align_offset),
                DockEdge::TodoRight => (cal_rect.right(), cal_rect.y + align_offset),
                DockEdge::TodoTop => (cal_rect.x + align_offset, cal_rect.y - todo_rect.h),
                DockEdge::TodoBottom => (cal_rect.x + align_offset, cal_rect.bottom()),
            };
            self.set_win_pos_guarded(&todo_win, "todo", tx, ty);
            // When horizontally aligned at top, match height for a seamless unified panel feel!
            if matches!(edge, DockEdge::TodoLeft | DockEdge::TodoRight) && align_offset == 0 {
                if (todo_rect.h - cal_rect.h).abs() <= (80.0 * scale) as i32 {
                    let _ = todo_win.set_size(PhysicalSize::new(
                        todo_rect.w as u32,
                        cal_rect.h as u32,
                    ));
                }
            }
        } else {
            let (cx, cy) = match edge {
                DockEdge::TodoLeft => (todo_rect.right(), todo_rect.y - align_offset),
                DockEdge::TodoRight => (todo_rect.x - cal_rect.w, todo_rect.y - align_offset),
                DockEdge::TodoTop => (todo_rect.x - align_offset, todo_rect.bottom()),
                DockEdge::TodoBottom => (todo_rect.x - align_offset, todo_rect.y - cal_rect.h),
            };
            self.set_win_pos_guarded(&cal_win, "calendar", cx, cy);
            if matches!(edge, DockEdge::TodoLeft | DockEdge::TodoRight) && align_offset == 0 {
                if (todo_rect.h - cal_rect.h).abs() <= (80.0 * scale) as i32 {
                    let _ = cal_win.set_size(PhysicalSize::new(
                        cal_rect.w as u32,
                        todo_rect.h as u32,
                    ));
                }
            }
        }

        {
            let mut g = self.inner.lock().unwrap();
            g.docked_edge = Some(edge);
            g.preview_edge = None;
            g.align_offset = align_offset;
        }

        self.emit_state(app);
        self.persist_now(app);
    }

    pub fn dock_now(&self, app: &AppHandle) -> DockStatePayload {
        if let (Some(todo_win), Some(cal_win)) = (
            app.get_webview_window("todo"),
            app.get_webview_window("calendar"),
        ) {
            if let (Some(todo_rect), Some(cal_rect)) = (get_rect(&todo_win), get_rect(&cal_win)) {
                // Dock todo flush on the left of calendar, matching height & top edge
                let target_h = cal_rect.h.max(440);
                let tx = (cal_rect.x - todo_rect.w).max(16);
                let cx = tx + todo_rect.w;
                let y = cal_rect.y.max(16);

                self.suppress_briefly(300);
                let _ = todo_win.set_size(PhysicalSize::new(todo_rect.w as u32, target_h as u32));
                let _ = cal_win.set_size(PhysicalSize::new(cal_rect.w as u32, target_h as u32));
                self.set_win_pos_guarded(&todo_win, "todo", tx, y);
                self.set_win_pos_guarded(&cal_win, "calendar", cx, y);

                {
                    let mut g = self.inner.lock().unwrap();
                    g.docked_edge = Some(DockEdge::TodoLeft);
                    g.preview_edge = None;
                    g.align_offset = 0;
                }
            }
        }
        self.emit_state(app);
        self.persist_now(app);
        self.current_payload()
    }

    pub fn undock(&self, app: &AppHandle) -> DockStatePayload {
        let prev_edge = {
            let mut g = self.inner.lock().unwrap();
            let prev = g.docked_edge;
            g.docked_edge = None;
            g.preview_edge = None;
            g.align_offset = 0;
            prev
        };

        if let (Some(edge), Some(todo_win), Some(cal_win)) = (
            prev_edge,
            app.get_webview_window("todo"),
            app.get_webview_window("calendar"),
        ) {
            let scale = todo_win.scale_factor().unwrap_or(1.0);
            let gap = (UNDOCK_GAP_LOGICAL * scale).round() as i32;
            let half = gap / 2;

            if let (Some(todo_rect), Some(cal_rect)) = (get_rect(&todo_win), get_rect(&cal_win)) {
                self.suppress_briefly(250);
                match edge {
                    DockEdge::TodoLeft => {
                        self.set_win_pos_guarded(&todo_win, "todo", todo_rect.x - half, todo_rect.y);
                        self.set_win_pos_guarded(&cal_win, "calendar", cal_rect.x + half, cal_rect.y);
                    }
                    DockEdge::TodoRight => {
                        self.set_win_pos_guarded(&todo_win, "todo", todo_rect.x + half, todo_rect.y);
                        self.set_win_pos_guarded(&cal_win, "calendar", cal_rect.x - half, cal_rect.y);
                    }
                    DockEdge::TodoTop => {
                        self.set_win_pos_guarded(&todo_win, "todo", todo_rect.x, todo_rect.y - half);
                        self.set_win_pos_guarded(&cal_win, "calendar", cal_rect.x, cal_rect.y + half);
                    }
                    DockEdge::TodoBottom => {
                        self.set_win_pos_guarded(&todo_win, "todo", todo_rect.x, todo_rect.y + half);
                        self.set_win_pos_guarded(&cal_win, "calendar", cal_rect.x, cal_rect.y - half);
                    }
                }
            }
        }

        self.emit_state(app);
        self.persist_now(app);
        self.current_payload()
    }

    fn schedule_persist(&self, app: &AppHandle) {
        let seq = {
            let mut g = self.inner.lock().unwrap();
            g.save_seq = g.save_seq.wrapping_add(1);
            g.save_seq
        };
        let app_clone = app.clone();
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(500));
            let mgr = app_clone.state::<DockManager>();
            let should_save = {
                let g = mgr.inner.lock().unwrap();
                g.save_seq == seq
            };
            if should_save {
                mgr.persist_now(&app_clone);
            }
        });
    }

    pub fn persist_now(&self, app: &AppHandle) {
        let storage = app.state::<AppStorage>();
        let (docked_edge, align_offset) = {
            let g = self.inner.lock().unwrap();
            (g.docked_edge, g.align_offset)
        };

        let mut settings = storage.settings.lock().unwrap();
        settings.docked_edge = docked_edge;
        settings.dock_align_offset = align_offset;

        for label in ["todo", "calendar"] {
            if let Some(win) = app.get_webview_window(label) {
                if let Some(r) = get_rect(&win) {
                    if r.x > -10000 && r.y > -10000 && r.w > 100 && r.h > 100 {
                        settings.window_bounds.insert(
                            label.to_string(),
                            WindowBounds {
                                x: r.x,
                                y: r.y,
                                width: r.w as u32,
                                height: r.h as u32,
                            },
                        );
                    }
                }
            }
        }

        let _ = storage.persist_settings(&settings);
    }
}

fn detect_snap_candidate(todo: Rect, cal: Rect, threshold: i32) -> Option<DockEdge> {
    let v_overlap = todo.bottom().min(cal.bottom()) - todo.y.max(cal.y);
    let min_h = todo.h.min(cal.h);
    let has_v_overlap = v_overlap >= (min_h / 3);

    let h_overlap = todo.right().min(cal.right()) - todo.x.max(cal.x);
    let min_w = todo.w.min(cal.w);
    let has_h_overlap = h_overlap >= (min_w / 3);

    let mut best: Option<(i32, DockEdge)> = None;

    if has_v_overlap {
        // Todo right edge near Cal left edge -> TodoLeft
        let d_left = (todo.right() - cal.x).abs();
        if d_left <= threshold {
            best = Some((d_left, DockEdge::TodoLeft));
        }

        // Todo left edge near Cal right edge -> TodoRight
        let d_right = (todo.x - cal.right()).abs();
        if d_right <= threshold && best.map(|(d, _)| d_right < d).unwrap_or(true) {
            best = Some((d_right, DockEdge::TodoRight));
        }
    }

    if has_h_overlap {
        // Todo bottom edge near Cal top edge -> TodoTop
        let d_top = (todo.bottom() - cal.y).abs();
        if d_top <= threshold && best.map(|(d, _)| d_top < d).unwrap_or(true) {
            best = Some((d_top, DockEdge::TodoTop));
        }

        // Todo top edge near Cal bottom edge -> TodoBottom
        let d_bottom = (todo.y - cal.bottom()).abs();
        if d_bottom <= threshold && best.map(|(d, _)| d_bottom < d).unwrap_or(true) {
            best = Some((d_bottom, DockEdge::TodoBottom));
        }
    }

    best.map(|(_, edge)| edge)
}
