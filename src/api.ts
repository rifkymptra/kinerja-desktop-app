import { invoke } from '@tauri-apps/api/core';
import { listen, UnlistenFn } from '@tauri-apps/api/event';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { open, save } from '@tauri-apps/plugin-dialog';
import type {
  ActivityItem,
  AppSettings,
  DateDriveRecord,
  DateFolderInfo,
  DockStatePayload,
  DriveStatus,
  DriveSyncResult,
  ExportRequest,
  ExportResult,
  PetMoveResult,
  TodoItem,
} from './types';

async function withRetry<T>(fn: () => Promise<T>, retries = 8, delayMs = 220): Promise<T> {
  let lastErr: unknown;
  for (let i = 0; i < retries; i++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (i < retries - 1) {
        await new Promise((r) => window.setTimeout(r, delayMs * (i + 1)));
      }
    }
  }
  throw lastErr;
}

export const api = {
  // Todos
  getTodos: () => withRetry(() => invoke<TodoItem[]>('get_todos')),
  saveTodo: (item: TodoItem) => invoke<TodoItem>('save_todo', { item }),
  toggleTodo: (id: string) => invoke<ActivityItem | null>('toggle_todo', { id }),
  deleteTodo: (id: string) => invoke<void>('delete_todo', { id }),
  promoteTodoToActivity: (todoId: string, date?: string) =>
    invoke<ActivityItem>('promote_todo_to_activity', { todoId, date: date ?? null }),

  // Activities
  getActivities: () => withRetry(() => invoke<ActivityItem[]>('get_activities')),
  saveActivity: (item: ActivityItem) => invoke<ActivityItem>('save_activity', { item }),
  deleteActivity: (id: string) => invoke<void>('delete_activity', { id }),

  // Evidence folders
  getDateFolderInfo: (date: string) =>
    withRetry(() => invoke<DateFolderInfo>('get_date_folder_info', { date }), 4, 200),
  getMonthEvidenceCounts: (year: number, month: number) =>
    withRetry(() => invoke<Record<string, number>>('get_month_evidence_counts', { year, month }), 4, 200),
  openDateFolder: (date: string) => invoke<string>('open_date_folder', { date }),
  openEvidenceFile: (path: string) => invoke<void>('open_evidence_file', { path }),
  copyFilesToDateFolder: (date: string, sourcePaths: string[], activityId?: string) =>
    invoke<DateFolderInfo>('copy_files_to_date_folder', {
      date,
      sourcePaths,
      activityId: activityId ?? null,
    }),
  savePastedImage: (date: string, base64Data: string, prefix?: string, activityId?: string) =>
    invoke<DateFolderInfo>('save_pasted_image', {
      date,
      base64Data,
      prefix: prefix ?? null,
      activityId: activityId ?? null,
    }),
  deleteEvidenceFile: (date: string, fileName: string) =>
    invoke<DateFolderInfo>('delete_evidence_file', { date, fileName }),

  // Settings & Windows
  getSettings: () => withRetry(() => invoke<AppSettings>('get_settings')),
  updateSettings: (newSettings: AppSettings) =>
    invoke<AppSettings>('update_settings', { newSettings }),
  setPinMode: (pinMode: 'desktop' | 'top') => invoke<void>('set_pin_mode', { pinMode }),
  setLocked: (locked: boolean) => invoke<void>('set_locked', { locked }),
  toggleWidgetsVisibility: () => invoke<boolean>('toggle_widgets_visibility'),
  hideWidgets: () => invoke<void>('hide_widgets'),
  openManagerWindow: (tab?: 'report' | 'settings') =>
    invoke<void>('open_manager_window', { tab: tab ?? null }),
  closeManagerWindow: () => invoke<void>('close_manager_window'),

  // Magnetic Docking
  getDockState: () => withRetry(() => invoke<DockStatePayload>('get_dock_state'), 6, 200),
  dockWidgetsNow: () => invoke<DockStatePayload>('dock_widgets_now'),
  undockWidgets: () => invoke<DockStatePayload>('undock_widgets'),
  resetWidgetPositions: () => invoke<void>('reset_widget_positions'),

  // Export
  exportExcelReport: (request: ExportRequest) =>
    invoke<ExportResult>('export_excel_report', { request }),
  getDefaultExportPath: (startDate: string, endDate: string) =>
    invoke<string>('get_default_export_path', { startDate, endDate }),

  // Google Drive
  getDriveStatus: () => invoke<DriveStatus>('get_drive_status'),
  connectGoogleDrive: () => invoke<DriveStatus>('connect_google_drive'),
  disconnectGoogleDrive: () => invoke<DriveStatus>('disconnect_google_drive'),
  getDriveLinks: () => invoke<Record<string, DateDriveRecord>>('get_drive_links'),
  syncDateToDrive: (date: string) => invoke<DriveSyncResult>('sync_date_to_drive', { date }),
  syncRangeToDrive: (startDate: string, endDate: string) =>
    invoke<DriveSyncResult[]>('sync_range_to_drive', { startDate, endDate }),
  openUrlInBrowser: (url: string) => invoke<void>('open_url_in_browser', { url }),

  // Desktop Pet
  setPetEnabled: (enabled: boolean) => invoke<void>('set_pet_enabled', { enabled }),
  movePetStep: (dx: number, dy = 0) => invoke<PetMoveResult>('move_pet_step', { dx, dy }),
  getPetPosition: () => invoke<[number, number] | null>('get_pet_position'),
  setPetPosition: (x: number, y: number) => invoke<void>('set_pet_position', { x, y }),
  savePetPosition: () => invoke<void>('save_pet_position'),

  // Native Dialogs
  pickFiles: async (): Promise<string[]> => {
    const selected = await open({
      multiple: true,
      directory: false,
      title: 'Pilih File Bukti Dukung',
    });
    if (!selected) return [];
    return Array.isArray(selected) ? selected : [selected];
  },

  pickFolder: async (defaultPath?: string): Promise<string | null> => {
    const selected = await open({
      multiple: false,
      directory: true,
      defaultPath,
      title: 'Pilih Folder Utama Bukti Dukung',
    });
    if (!selected || Array.isArray(selected)) return null;
    return selected;
  },

  pickSaveExcelPath: async (defaultPath: string): Promise<string | null> => {
    const selected = await save({
      defaultPath,
      title: 'Simpan Laporan Kinerja (Excel)',
      filters: [{ name: 'Excel Workbook', extensions: ['xlsx'] }],
    });
    return selected ?? null;
  },

  // Events
  onDataUpdated: (cb: (kind: string) => void): Promise<UnlistenFn> =>
    listen<string>('data-updated', (e) => cb(e.payload)),

  onDockStateChanged: (cb: (state: DockStatePayload) => void): Promise<UnlistenFn> =>
    listen<DockStatePayload>('dock-state-changed', (e) => cb(e.payload)),

  onManagerTab: (cb: (tab: string) => void): Promise<UnlistenFn> =>
    listen<string>('manager-tab', (e) => cb(e.payload)),

  onFileDrop: (cb: (event: { type: 'enter' | 'over' | 'drop' | 'leave'; paths?: string[] }) => void): Promise<UnlistenFn> => {
    return getCurrentWebview().onDragDropEvent((event) => {
      const payload = event.payload;
      if (payload.type === 'enter') {
        cb({ type: 'enter', paths: payload.paths });
      } else if (payload.type === 'over') {
        cb({ type: 'over' });
      } else if (payload.type === 'drop') {
        cb({ type: 'drop', paths: payload.paths });
      } else {
        cb({ type: 'leave' });
      }
    });
  },
};
