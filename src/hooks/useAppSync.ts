import { useEffect, useState, useCallback } from 'react';
import { api } from '../api';
import type { AppSettings, DockStatePayload } from '../types';

const ACCENT_PALETTE: Record<
  AppSettings['accent'],
  { primary: string; primaryRgb: string; soft: string; glow: string }
> = {
  cyan: {
    primary: '#06b6d4',
    primaryRgb: '6, 182, 212',
    soft: 'rgba(6, 182, 212, 0.16)',
    glow: 'rgba(34, 211, 238, 0.65)',
  },
  indigo: {
    primary: '#6366f1',
    primaryRgb: '99, 102, 241',
    soft: 'rgba(99, 102, 241, 0.18)',
    glow: 'rgba(129, 140, 248, 0.65)',
  },
  emerald: {
    primary: '#10b981',
    primaryRgb: '16, 185, 129',
    soft: 'rgba(16, 185, 129, 0.16)',
    glow: 'rgba(52, 211, 153, 0.65)',
  },
  amber: {
    primary: '#f59e0b',
    primaryRgb: '245, 158, 11',
    soft: 'rgba(245, 158, 11, 0.18)',
    glow: 'rgba(251, 191, 36, 0.65)',
  },
};

export function applyThemeVars(settings: AppSettings) {
  const root = document.documentElement;
  root.dataset.theme = settings.theme;
  const clampedOpacity = Math.max(0.32, Math.min(0.98, settings.opacity));
  root.style.setProperty('--glass-alpha', String(clampedOpacity));
  root.style.setProperty('--glass-alpha-card', String(Math.min(0.95, clampedOpacity * 0.55)));
  const palette = ACCENT_PALETTE[settings.accent] ?? ACCENT_PALETTE.cyan;
  root.style.setProperty('--accent', palette.primary);
  root.style.setProperty('--accent-rgb', palette.primaryRgb);
  root.style.setProperty('--accent-soft', palette.soft);
  root.style.setProperty('--accent-glow', palette.glow);
}

export function useSettingsAndDock() {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [dockState, setDockState] = useState<DockStatePayload>({
    dockedEdge: null,
    previewEdge: null,
  });

  const refreshSettings = useCallback(async () => {
    try {
      const s = await api.getSettings();
      setSettings(s);
      applyThemeVars(s);
    } catch {
      // ignore transient errors; retried by withRetry and focus/all events
    }
  }, []);

  useEffect(() => {
    refreshSettings();
    api.getDockState().then(setDockState).catch(() => {});

    let cancelled = false;
    let unlistenData: (() => void) | undefined;
    let unlistenDock: (() => void) | undefined;

    api.onDataUpdated((kind) => {
      if (kind === 'settings' || kind === 'all') {
        refreshSettings();
      }
    }).then((fn) => {
      if (cancelled) fn();
      else unlistenData = fn;
    });

    api.onDockStateChanged((state) => {
      setDockState(state);
    }).then((fn) => {
      if (cancelled) fn();
      else unlistenDock = fn;
    });

    const onFocus = () => {
      refreshSettings();
    };
    window.addEventListener('focus', onFocus);

    return () => {
      cancelled = true;
      unlistenData?.();
      unlistenDock?.();
      window.removeEventListener('focus', onFocus);
    };
  }, [refreshSettings]);

  return { settings, setSettings, dockState, refreshSettings };
}
