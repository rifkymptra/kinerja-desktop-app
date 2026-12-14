import React from 'react';
import {
  FileSpreadsheet,
  Lock,
  Unlock,
  Pin,
  PinOff,
  Magnet,
  Unlink,
  Sun,
  Moon,
  Minus,
  Settings,
} from 'lucide-react';
import { api } from '../api';
import type { AppSettings, DockStatePayload } from '../types';

interface WidgetHeaderProps {
  widgetRole: 'todo' | 'calendar';
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  settings: AppSettings | null;
  dockState: DockStatePayload;
}

export const WidgetHeader: React.FC<WidgetHeaderProps> = ({
  title,
  subtitle,
  icon,
  settings,
  dockState,
}) => {
  const locked = settings?.locked ?? false;
  const isTop = settings?.pinMode === 'top';
  const isDark = (settings?.theme ?? 'dark') === 'dark';
  const isDocked = dockState.dockedEdge !== null;

  const togglePin = () => {
    api.setPinMode(isTop ? 'desktop' : 'top');
  };

  const toggleLock = () => {
    api.setLocked(!locked);
  };

  const toggleDock = () => {
    if (isDocked) {
      api.undockWidgets();
    } else {
      api.dockWidgetsNow();
    }
  };

  const toggleTheme = () => {
    if (!settings) return;
    api.updateSettings({ ...settings, theme: isDark ? 'light' : 'dark' });
  };

  return (
    <header className="widget-header">
      <div
        className={`widget-drag-zone ${locked ? 'is-locked' : ''}`}
        data-tauri-drag-region={locked ? undefined : true}
        title={
          locked
            ? 'Posisi terkunci (klik ikon gembok untuk membuka)'
            : 'Seret untuk memindahkan • Dekatkan ke widget lain untuk menyatu'
        }
      >
        <div
          className="widget-badge-icon"
          data-tauri-drag-region={locked ? undefined : true}
        >
          {icon}
        </div>
        <div
          className="widget-title-group"
          data-tauri-drag-region={locked ? undefined : true}
        >
          <span
            className="widget-title"
            data-tauri-drag-region={locked ? undefined : true}
          >
            {title}
          </span>
          <span
            className="widget-subtitle"
            data-tauri-drag-region={locked ? undefined : true}
          >
            {subtitle}
          </span>
        </div>
      </div>

      <div className="header-actions">
        <button
          className={`icon-btn ${isDocked ? 'active' : ''}`}
          onClick={toggleDock}
          title={
            isDocked
              ? 'Lepas (Pisahkan kedua widget)'
              : 'Gabungkan kedua widget (atau seret hingga berdekatan)'
          }
        >
          {isDocked ? <Unlink size={13} /> : <Magnet size={13} />}
        </button>

        <button
          className={`icon-btn ${isTop ? 'active' : ''}`}
          onClick={togglePin}
          title={
            isTop
              ? 'Mode Melayang di Atas — Klik untuk tempel kembali di desktop'
              : 'Mode Nempel Desktop — Klik untuk melayang di atas aplikasi lain'
          }
        >
          {isTop ? <Pin size={13} /> : <PinOff size={13} />}
        </button>

        <button
          className={`icon-btn ${locked ? 'active' : ''}`}
          onClick={toggleLock}
          title={locked ? 'Buka kunci posisi widget' : 'Kunci posisi widget'}
        >
          {locked ? <Lock size={13} /> : <Unlock size={13} />}
        </button>

        <button
          className="icon-btn"
          onClick={toggleTheme}
          title={isDark ? 'Ganti ke Tema Terang' : 'Ganti ke Tema Gelap'}
        >
          {isDark ? <Sun size={13} /> : <Moon size={13} />}
        </button>

        <button
          className="icon-btn"
          onClick={() => api.openManagerWindow('report')}
          title="Laporan Kinerja & Ekspor Excel"
        >
          <FileSpreadsheet size={13} />
        </button>

        <button
          className="icon-btn"
          onClick={() => api.openManagerWindow('settings')}
          title="Pengaturan Widget"
        >
          <Settings size={13} />
        </button>

        <button
          className="icon-btn"
          onClick={() => api.hideWidgets()}
          title="Sembunyikan ke System Tray (Ctrl+Shift+K untuk memunculkan lagi)"
        >
          <Minus size={14} />
        </button>
      </div>
    </header>
  );
};

export function getDockClasses(
  role: 'todo' | 'calendar',
  dockState: DockStatePayload
): { shellClass: string; previewSide: 'left' | 'right' | 'top' | 'bottom' | null } {
  let shellClass = '';
  const edge = dockState.dockedEdge;
  if (edge) {
    if (role === 'todo') {
      if (edge === 'todoLeft') shellClass = 'docked-right';
      else if (edge === 'todoRight') shellClass = 'docked-left';
      else if (edge === 'todoTop') shellClass = 'docked-bottom';
      else if (edge === 'todoBottom') shellClass = 'docked-top';
    } else {
      if (edge === 'todoLeft') shellClass = 'docked-left';
      else if (edge === 'todoRight') shellClass = 'docked-right';
      else if (edge === 'todoTop') shellClass = 'docked-top';
      else if (edge === 'todoBottom') shellClass = 'docked-bottom';
    }
  }

  let previewSide: 'left' | 'right' | 'top' | 'bottom' | null = null;
  const p = dockState.previewEdge;
  if (p) {
    if (role === 'todo') {
      if (p === 'todoLeft') previewSide = 'right';
      else if (p === 'todoRight') previewSide = 'left';
      else if (p === 'todoTop') previewSide = 'bottom';
      else if (p === 'todoBottom') previewSide = 'top';
    } else {
      if (p === 'todoLeft') previewSide = 'left';
      else if (p === 'todoRight') previewSide = 'right';
      else if (p === 'todoTop') previewSide = 'top';
      else if (p === 'todoBottom') previewSide = 'bottom';
    }
  }

  return { shellClass, previewSide };
}
