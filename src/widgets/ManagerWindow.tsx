import React, { useEffect, useState, useMemo, useCallback } from 'react';
import {
  FileSpreadsheet,
  Settings,
  Download,
  Copy,
  FolderOpen,
  Search,
  X,
  Plus,
  Trash2,
  Palette,
  Sliders,
  FolderKanban,
  Users,
  RotateCcw,
  Magnet,
  Unlink,
  ExternalLink,
  CheckCircle2,
  Cloud,
  CloudUpload,
  CloudOff,
  Eye,
  EyeOff,
  Cat,
} from 'lucide-react';
import { api } from '../api';
import { useSettingsAndDock } from '../hooks/useAppSync';
import { PetCharacter, PET_CHARACTERS } from '../components/PetCharacter';
import {
  formatDateLongID,
  formatDateShortID,
  getCurrentWeekRange,
  getMonthRange,
  MONTH_NAMES_ID,
} from '../utils/date';
import type { ActivityItem, AppSettings, DateDriveRecord, DriveStatus } from '../types';

export const ManagerWindow: React.FC = () => {
  const { settings, setSettings, dockState, refreshSettings } = useSettingsAndDock();
  const [tab, setTab] = useState<'report' | 'settings'>('report');
  const [activities, setActivities] = useState<ActivityItem[]>([]);

  const now = new Date();
  const initialRange = getMonthRange(now.getFullYear(), now.getMonth());
  const [startDate, setStartDate] = useState(initialRange.start);
  const [endDate, setEndDate] = useState(initialRange.end);
  const [teamFilter, setTeamFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [exporting, setExporting] = useState(false);
  const [lastExportedPath, setLastExportedPath] = useState<string | null>(null);
  const [driveStatus, setDriveStatus] = useState<DriveStatus | null>(null);
  const [driveLinks, setDriveLinks] = useState<Record<string, DateDriveRecord>>({});
  const [connectingDrive, setConnectingDrive] = useState(false);
  const [syncingRange, setSyncingRange] = useState(false);
  const [showSecret, setShowSecret] = useState(false);
  const [showCustomOAuth, setShowCustomOAuth] = useState(false);
  const [clientIdDraft, setClientIdDraft] = useState('');
  const [clientSecretDraft, setClientSecretDraft] = useState('');

  // Settings local form state
  const [newTeamName, setNewTeamName] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3200);
  }, []);

  const loadActivities = useCallback(async () => {
    try {
      const list = await api.getActivities();
      setActivities(list);
    } catch {
      // ignore transient errors
    }
  }, []);

  const loadDriveInfo = useCallback(async () => {
    try {
      const [st, links] = await Promise.all([api.getDriveStatus(), api.getDriveLinks()]);
      setDriveStatus(st);
      setDriveLinks(links);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadActivities();
    loadDriveInfo();
    let cancelled = false;
    let unData: (() => void) | undefined;
    let unTab: (() => void) | undefined;

    api.onDataUpdated((kind) => {
      if (kind === 'activities' || kind === 'all') loadActivities();
      if (kind === 'gdrive' || kind === 'settings' || kind === 'all') loadDriveInfo();
    }).then((fn) => {
      if (cancelled) fn();
      else unData = fn;
    });

    api.onManagerTab((t) => {
      if (t === 'report' || t === 'settings') setTab(t);
      refreshSettings();
      loadActivities();
      loadDriveInfo();
    }).then((fn) => {
      if (cancelled) fn();
      else unTab = fn;
    });

    return () => {
      cancelled = true;
      unData?.();
      unTab?.();
    };
  }, [loadActivities, loadDriveInfo, refreshSettings]);

  useEffect(() => {
    if (settings) {
      setClientIdDraft(settings.googleClientId || '');
      setClientSecretDraft(settings.googleClientSecret || '');
    }
  }, [settings]);

  const filteredActivities = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activities
      .filter((a) => a.date >= startDate && a.date <= endDate)
      .filter((a) => (teamFilter === 'ALL' ? true : a.team === teamFilter))
      .filter((a) =>
        !q
          ? true
          : a.title.toLowerCase().includes(q) ||
            a.description.toLowerCase().includes(q) ||
            a.team.toLowerCase().includes(q)
      )
      .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
  }, [activities, startDate, endDate, teamFilter, search]);

  const kpis = useMemo(() => {
    const days = new Set(filteredActivities.map((a) => a.date));
    const teamsSet = new Set(filteredActivities.map((a) => a.team || 'Umum'));
    return {
      totalActivities: filteredActivities.length,
      activeDays: days.size,
      teamsCount: teamsSet.size,
    };
  }, [filteredActivities]);

  const setPresetWeek = () => {
    const r = getCurrentWeekRange();
    setStartDate(r.start);
    setEndDate(r.end);
  };

  const setPresetThisMonth = () => {
    const d = new Date();
    const r = getMonthRange(d.getFullYear(), d.getMonth());
    setStartDate(r.start);
    setEndDate(r.end);
  };

  const setPresetLastMonth = () => {
    const d = new Date();
    const prev = new Date(d.getFullYear(), d.getMonth() - 1, 1);
    const r = getMonthRange(prev.getFullYear(), prev.getMonth());
    setStartDate(r.start);
    setEndDate(r.end);
  };

  const handleExportExcel = async () => {
    setExporting(true);
    try {
      const defPath = await api.getDefaultExportPath(startDate, endDate);
      const savePath = await api.pickSaveExcelPath(defPath);
      if (!savePath) {
        setExporting(false);
        return;
      }
      const res = await api.exportExcelReport({
        startDate,
        endDate,
        team: teamFilter === 'ALL' ? null : teamFilter,
        search: search.trim() || null,
        outputPath: savePath,
      });
      setLastExportedPath(res.outputPath);
      showToast(`✓ Excel berhasil diekspor (${res.totalRows} kegiatan, ${res.activeDays} hari)`);
    } catch (err) {
      showToast(`Gagal ekspor Excel: ${String(err)}`);
    } finally {
      setExporting(false);
    }
  };

  const handleCopySummary = async () => {
    if (filteredActivities.length === 0) {
      showToast('Tidak ada kegiatan untuk disalin pada periode ini');
      return;
    }

    const grouped: Record<string, ActivityItem[]> = {};
    for (const a of filteredActivities) {
      if (!grouped[a.date]) grouped[a.date] = [];
      grouped[a.date].push(a);
    }

    const lines: string[] = [
      `LAPORAN KINERJA (${formatDateShortID(startDate)} s.d. ${formatDateShortID(endDate)})`,
      teamFilter !== 'ALL' ? `Tim: ${teamFilter}` : 'Tim: Semua Tim',
      '========================================',
      '',
    ];

    for (const date of Object.keys(grouped).sort()) {
      lines.push(`📅 ${formatDateLongID(date)}`);
      grouped[date].forEach((act, idx) => {
        lines.push(`  ${idx + 1}. ${act.title} [${act.team || 'Umum'}]`);
        if (act.description.trim()) {
          lines.push(`     ${act.description.trim().replace(/\n/g, '\n     ')}`);
        }
      });
      if (driveLinks[date]?.folderUrl) {
        lines.push(`  📎 Bukti Dukung (Drive): ${driveLinks[date].folderUrl}`);
      }
      lines.push('');
    }

    await navigator.clipboard.writeText(lines.join('\n'));
    showToast('✓ Ringkasan laporan disalin ke clipboard!');
  };

  const handleSaveDriveCredentials = async () => {
    if (!settings) return;
    await patchSettings({
      googleClientId: clientIdDraft.trim(),
      googleClientSecret: clientSecretDraft.trim(),
    });
    await loadDriveInfo();
    showToast('✓ Kredensial Google OAuth disimpan');
  };

  const handleConnectDrive = async () => {
    if (!settings) return;
    // Save latest typed credentials first if changed
    if (
      clientIdDraft.trim() !== (settings.googleClientId || '') ||
      clientSecretDraft.trim() !== (settings.googleClientSecret || '')
    ) {
      await patchSettings({
        googleClientId: clientIdDraft.trim(),
        googleClientSecret: clientSecretDraft.trim(),
      });
    }
    setConnectingDrive(true);
    try {
      const st = await api.connectGoogleDrive();
      setDriveStatus(st);
      await loadDriveInfo();
      showToast(`☁️ Berhasil terhubung ke Google Drive (${st.email ?? 'Akun Google'})`);
    } catch (err) {
      showToast(`Gagal menghubungkan Drive: ${String(err)}`);
    } finally {
      setConnectingDrive(false);
    }
  };

  const handleDisconnectDrive = async () => {
    try {
      const st = await api.disconnectGoogleDrive();
      setDriveStatus(st);
      showToast('Koneksi Google Drive diputus');
    } catch (err) {
      showToast(`Gagal memutus Drive: ${String(err)}`);
    }
  };

  const handleSyncRangeDrive = async () => {
    if (!driveStatus?.connected) {
      setTab('settings');
      showToast('Hubungkan akun Google Drive terlebih dahulu di Pengaturan');
      return;
    }
    setSyncingRange(true);
    try {
      const results = await api.syncRangeToDrive(startDate, endDate);
      await loadDriveInfo();
      const totalUp = results.reduce((sum, r) => sum + r.uploadedCount, 0);
      showToast(
        `☁️ Sinkron ${results.length} tanggal selesai (${totalUp} file baru diunggah ke Drive)`
      );
    } catch (err) {
      showToast(`Gagal sinkronisasi Drive: ${String(err)}`);
    } finally {
      setSyncingRange(false);
    }
  };

  const patchSettings = async (patch: Partial<AppSettings>) => {
    if (!settings) return;
    const next = { ...settings, ...patch };
    setSettings(next);
    try {
      const saved = await api.updateSettings(next);
      setSettings(saved);
    } catch (err) {
      showToast(`Gagal menyimpan pengaturan: ${String(err)}`);
    }
  };

  const handlePickEvidenceRoot = async () => {
    if (!settings) return;
    const picked = await api.pickFolder(settings.evidenceRootDir);
    if (picked) {
      await patchSettings({ evidenceRootDir: picked });
      showToast('✓ Lokasi folder bukti dukung diperbarui');
    }
  };

  const handleAddTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    const clean = newTeamName.trim();
    if (!clean) return;
    if (settings.teams.some((t) => t.toLowerCase() === clean.toLowerCase())) {
      showToast('Nama tim sudah ada');
      return;
    }
    await patchSettings({ teams: [...settings.teams, clean] });
    setNewTeamName('');
  };

  const handleRemoveTeam = async (team: string) => {
    if (!settings) return;
    if (settings.teams.length <= 1) {
      showToast('Minimal harus ada 1 tim kegiatan');
      return;
    }
    await patchSettings({ teams: settings.teams.filter((t) => t !== team) });
  };

  const teams = settings?.teams ?? ['Umum'];
  const previewMonth = MONTH_NAMES_ID[now.getMonth()];
  const previewMonthNum = String(now.getMonth() + 1).padStart(2, '0');
  const previewDate = `${now.getFullYear()}-${previewMonthNum}-${String(now.getDate()).padStart(2, '0')}`;

  return (
    <div className="widget-shell" style={{ borderRadius: 16 }}>
      {/* Top Drag Header */}
      <header className="widget-header" style={{ padding: '11px 16px' }}>
        <div className="widget-drag-zone" data-tauri-drag-region>
          <div className="widget-badge-icon" data-tauri-drag-region>
            {tab === 'report' ? <FileSpreadsheet size={14} /> : <Settings size={14} />}
          </div>
          <div className="widget-title-group" data-tauri-drag-region>
            <span className="widget-title" data-tauri-drag-region>
              KinerjaDesk — Pusat Laporan & Pengaturan
            </span>
            <span className="widget-subtitle" data-tauri-drag-region>
              Ekspor pelaporan kinerja Excel, kelola folder bukti dukung, & kustomisasi widget
            </span>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div className="pill-tabs" style={{ width: 280 }}>
            <button
              className={`pill-tab ${tab === 'report' ? 'active' : ''}`}
              onClick={() => setTab('report')}
            >
              <FileSpreadsheet size={13} /> Laporan & Ekspor
            </button>
            <button
              className={`pill-tab ${tab === 'settings' ? 'active' : ''}`}
              onClick={() => setTab('settings')}
            >
              <Settings size={13} /> Pengaturan
            </button>
          </div>
          <button
            className="icon-btn danger"
            onClick={() => api.closeManagerWindow()}
            title="Tutup jendela ini"
          >
            <X size={15} />
          </button>
        </div>
      </header>

      {tab === 'report' ? (
        <div className="manager-body">
          {/* Filter Bar */}
          <div
            className="glass-card"
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              padding: '10px 12px',
            }}
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
              <div style={{ display: 'flex', gap: 4 }}>
                <button className="btn btn-sm" onClick={setPresetWeek}>
                  Minggu Ini
                </button>
                <button className="btn btn-sm" onClick={setPresetThisMonth}>
                  Bulan Ini
                </button>
                <button className="btn btn-sm" onClick={setPresetLastMonth}>
                  Bulan Lalu
                </button>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                <input
                  type="date"
                  className="input"
                  style={{ width: 132, padding: '4px 8px', fontSize: 11.5 }}
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
                <span style={{ color: 'var(--text-muted)', fontSize: 11 }}>s.d.</span>
                <input
                  type="date"
                  className="input"
                  style={{ width: 132, padding: '4px 8px', fontSize: 11.5 }}
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                />
              </div>

              <select
                className="select"
                style={{ width: 165, padding: '5px 8px', fontSize: 11.5 }}
                value={teamFilter}
                onChange={(e) => setTeamFilter(e.target.value)}
              >
                <option value="ALL">Semua Tim Kegiatan</option>
                {teams.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>

              <div style={{ position: 'relative', width: 175 }}>
                <Search
                  size={12}
                  style={{
                    position: 'absolute',
                    left: 9,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: 'var(--text-muted)',
                  }}
                />
                <input
                  className="input"
                  style={{ padding: '5px 8px 5px 27px', fontSize: 11.5 }}
                  placeholder="Cari kegiatan..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>

            <div style={{ display: 'flex', gap: 7 }}>
              {driveStatus?.connected && (
                <button
                  className="btn"
                  onClick={handleSyncRangeDrive}
                  disabled={syncingRange}
                  title="Sinkronkan seluruh bukti dukung pada periode ini ke Google Drive sebelum ekspor Excel"
                >
                  <CloudUpload size={13} />
                  {syncingRange ? 'Menyinkronkan...' : 'Sync ke Drive'}
                </button>
              )}
              <button className="btn" onClick={handleCopySummary}>
                <Copy size={13} /> Copy Teks
              </button>
              <button
                className="btn btn-primary"
                onClick={handleExportExcel}
                disabled={exporting}
              >
                <Download size={13} /> {exporting ? 'Mengekspor...' : 'Ekspor Excel (.xlsx)'}
              </button>
            </div>
          </div>

          {/* Last Exported Banner */}
          {lastExportedPath && (
            <div
              className="glass-card"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                borderColor: 'rgba(16, 185, 129, 0.45)',
                background: 'var(--success-soft)',
                padding: '8px 12px',
              }}
            >
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 7,
                  fontSize: 12,
                  color: 'var(--text-primary)',
                }}
              >
                <CheckCircle2 size={15} style={{ color: 'var(--success)' }} />
                File tersimpan: <strong>{lastExportedPath}</strong>
              </span>
              <button
                className="btn btn-sm"
                onClick={() => api.openEvidenceFile(lastExportedPath)}
              >
                <ExternalLink size={12} /> Buka File Excel
              </button>
            </div>
          )}

          {/* KPI Summary */}
          <div className="kpi-grid">
            <div className="kpi-card">
              <span className="kpi-label">Total Kegiatan</span>
              <span className="kpi-value" style={{ color: 'var(--accent)' }}>
                {kpis.totalActivities}
              </span>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">Hari Aktif Tercatat</span>
              <span className="kpi-value">{kpis.activeDays}</span>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">Tim Terlibat</span>
              <span className="kpi-value">{kpis.teamsCount}</span>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">Periode Filter</span>
              <span className="kpi-value" style={{ fontSize: 13.5, marginTop: 4 }}>
                {formatDateShortID(startDate)} – {formatDateShortID(endDate)}
              </span>
            </div>
          </div>

          {/* Preview Table */}
          <div className="report-table-wrap">
            {filteredActivities.length === 0 ? (
              <div className="empty-state" style={{ padding: '48px 16px' }}>
                <FileSpreadsheet size={30} style={{ opacity: 0.4 }} />
                <span>Belum ada kegiatan tercatat pada rentang tanggal & filter ini.</span>
              </div>
            ) : (
              <table className="report-table">
                <thead>
                  <tr>
                    <th style={{ width: 42 }}>No</th>
                    <th style={{ width: 120 }}>Tanggal</th>
                    <th style={{ width: 200 }}>Nama Kegiatan</th>
                    <th style={{ width: 145 }}>Tim Kegiatan</th>
                    <th>Deskripsi Kegiatan</th>
                    <th style={{ width: 112 }}>Bukti Dukung</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredActivities.map((act, idx) => (
                    <tr key={act.id}>
                      <td style={{ color: 'var(--text-muted)' }}>{idx + 1}</td>
                      <td style={{ whiteSpace: 'nowrap', fontWeight: 600 }}>
                        {formatDateShortID(act.date)}
                      </td>
                      <td style={{ fontWeight: 600 }}>{act.title}</td>
                      <td>
                        <span className="team-badge">{act.team || 'Umum'}</span>
                      </td>
                      <td
                        style={{
                          color: 'var(--text-secondary)',
                          whiteSpace: 'pre-wrap',
                          wordBreak: 'break-word',
                        }}
                      >
                        {act.description || '-'}
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: 4 }}>
                          {driveLinks[act.date]?.folderUrl && (
                            <button
                              className="btn btn-sm"
                              style={{
                                borderColor: 'rgba(16, 185, 129, 0.45)',
                                color: 'var(--success)',
                              }}
                              onClick={() => api.openUrlInBrowser(driveLinks[act.date].folderUrl)}
                              title="Buka folder bukti dukung di Google Drive"
                            >
                              <Cloud size={12} /> Drive
                            </button>
                          )}
                          <button
                            className="btn btn-sm"
                            onClick={() => api.openDateFolder(act.date)}
                            title={`Buka folder lokal bukti dukung ${act.date}`}
                          >
                            <FolderOpen size={12} /> Lokal
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      ) : (
        <div className="manager-body">
          {!settings ? (
            <div className="empty-state" style={{ flex: 1 }}>
              <span>Memuat pengaturan...</span>
              <button className="btn btn-sm" onClick={() => refreshSettings()}>
                Muat Ulang
              </button>
            </div>
          ) : (
            <div className="settings-grid">
              {/* Desktop Pet Pendamping (Full Width) */}
              <div className="settings-section" style={{ gridColumn: '1 / -1' }}>
                <div className="setting-row" style={{ flexWrap: 'wrap', gap: 10 }}>
                  <div className="settings-section-title">
                    <Cat size={15} style={{ color: 'var(--accent)' }} />
                    Desktop Pet Pendamping (Pengingat & Roasting Kerjaan)
                  </div>
                  <div className="pill-tabs" style={{ width: 390 }}>
                    <button
                      className={`pill-tab ${
                        settings.petEnabled && settings.petPinMode === 'top' ? 'active' : ''
                      }`}
                      onClick={() => patchSettings({ petEnabled: true, petPinMode: 'top' })}
                      title="Pet selalu terlihat di atas semua aplikasi"
                    >
                      Di Atas Aplikasi Lain
                    </button>
                    <button
                      className={`pill-tab ${
                        settings.petEnabled && settings.petPinMode === 'desktop' ? 'active' : ''
                      }`}
                      onClick={() => patchSettings({ petEnabled: true, petPinMode: 'desktop' })}
                      title="Pet hanya muncul di layar Desktop (di belakang aplikasi kerja, tahan Show Desktop)"
                    >
                      Hanya di Desktop
                    </button>
                    <button
                      className={`pill-tab ${!settings.petEnabled ? 'active' : ''}`}
                      onClick={() => patchSettings({ petEnabled: false })}
                      title="Sembunyikan pet sepenuhnya"
                    >
                      Tidak Muncul
                    </button>
                  </div>
                </div>

                {/* 5-Character Visual Picker */}
                <div
                  className="pet-picker-grid"
                  style={{ opacity: settings.petEnabled ? 1 : 0.45, transition: 'opacity 0.2s' }}
                >
                  {PET_CHARACTERS.map((pet) => {
                    const active = settings.petCharacter === pet.id;
                    return (
                      <button
                        key={pet.id}
                        type="button"
                        className={`pet-pick-card ${active ? 'active' : ''}`}
                        onClick={() => patchSettings({ petCharacter: pet.id })}
                      >
                        <PetCharacter character={pet.id} mood={active ? 'happy' : 'idle'} size={52} />
                        <span style={{ fontSize: 11.5, fontWeight: 700 }}>{pet.name}</span>
                        <span
                          style={{
                            fontSize: 10,
                            color: 'var(--text-muted)',
                            textAlign: 'center',
                            lineHeight: 1.25,
                          }}
                        >
                          {pet.tagline}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gap: 12,
                    paddingTop: 2,
                    opacity: settings.petEnabled ? 1 : 0.45,
                    transition: 'opacity 0.2s',
                  }}
                >
                  <div className="setting-row">
                    <span>Gaya Bicara / Roasting</span>
                    <div className="pill-tabs" style={{ width: 268 }}>
                      <button
                        className={`pill-tab ${settings.petRoastLevel === 'polite' ? 'active' : ''}`}
                        onClick={() => patchSettings({ petRoastLevel: 'polite' })}
                      >
                        Sopan
                      </button>
                      <button
                        className={`pill-tab ${settings.petRoastLevel === 'chill' ? 'active' : ''}`}
                        onClick={() => patchSettings({ petRoastLevel: 'chill' })}
                      >
                        Santai
                      </button>
                      <button
                        className={`pill-tab ${settings.petRoastLevel === 'savage' ? 'active' : ''}`}
                        onClick={() => patchSettings({ petRoastLevel: 'savage' })}
                      >
                        Savage
                      </button>
                      <button
                        className={`pill-tab ${settings.petRoastLevel === 'orator' ? 'active' : ''}`}
                        onClick={() => patchSettings({ petRoastLevel: 'orator' })}
                        title="Mode satir & meme orasi Indonesia"
                      >
                        Orator
                      </button>
                    </div>
                  </div>

                  <div className="setting-row">
                    <span>Aktivitas Gerak</span>
                    <div className="pill-tabs" style={{ width: 268 }}>
                      <button
                        className={`pill-tab ${(settings.petRoamMode ?? 'active') === 'active' ? 'active' : ''}`}
                        onClick={() =>
                          patchSettings({ petRoamMode: 'active', petRoam: true })
                        }
                      >
                        Selalu Jalan
                      </button>
                      <button
                        className={`pill-tab ${settings.petRoamMode === 'periodic' ? 'active' : ''}`}
                        onClick={() =>
                          patchSettings({ petRoamMode: 'periodic', petRoam: true })
                        }
                      >
                        Berkala
                      </button>
                      <button
                        className={`pill-tab ${settings.petRoamMode === 'still' ? 'active' : ''}`}
                        onClick={() =>
                          patchSettings({ petRoamMode: 'still', petRoam: false })
                        }
                      >
                        Diam Santai
                      </button>
                    </div>
                  </div>

                  <div className="setting-row" style={{ gridColumn: '1 / -1' }}>
                    <span>
                      {settings.petRoamMode === 'periodic'
                        ? 'Interval Jalan & Nyeletuk'
                        : 'Interval Nyeletuk Otomatis'}
                    </span>
                    <div style={{ display: 'flex', gap: 6 }}>
                      {settings.petRoamMode === 'periodic' && (
                        <select
                          className="select"
                          style={{ width: 112, padding: '4px 8px', fontSize: 11.5 }}
                          value={settings.petRoamIntervalMinutes ?? 2}
                          onChange={(e) =>
                            patchSettings({
                              petRoamIntervalMinutes: parseInt(e.target.value, 10) || 2,
                            })
                          }
                          title="Interval jalan berkala"
                        >
                          <option value={1}>Jalan 1 mnt</option>
                          <option value={2}>Jalan 2 mnt</option>
                          <option value={5}>Jalan 5 mnt</option>
                          <option value={10}>Jalan 10 mnt</option>
                        </select>
                      )}
                      <select
                        className="select"
                        style={{ width: 125, padding: '4px 8px', fontSize: 11.5 }}
                        value={settings.petRemindMinutes}
                        onChange={(e) =>
                          patchSettings({ petRemindMinutes: parseInt(e.target.value, 10) || 25 })
                        }
                        title="Interval pengingat/roasting otomatis"
                      >
                        <option value={10}>Roast 10 mnt</option>
                        <option value={25}>Roast 25 mnt</option>
                        <option value={45}>Roast 45 mnt</option>
                        <option value={60}>Roast 1 jam</option>
                      </select>
                    </div>
                  </div>
                </div>

                <div style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                  Tip interaksi: <strong>Klik pet</strong> untuk mengelus / mancing celetukan,{' '}
                  <strong>seret</strong> untuk melihat ekspresi protesnya, atau klik pet lalu tekan{' '}
                  <strong>Panah / WASD</strong> (tahan Shift untuk lari cepat) untuk menggerakkannya
                  sendiri!
                </div>
              </div>

              {/* Google Drive OAuth2 Integration (Full Width) */}
              <div className="settings-section" style={{ gridColumn: '1 / -1' }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    flexWrap: 'wrap',
                  }}
                >
                  <div className="settings-section-title">
                    <Cloud size={15} style={{ color: 'var(--accent)' }} />
                    Integrasi Google Drive API (OAuth2 — Scope Aman drive.file)
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    {driveStatus?.connected ? (
                      <>
                        <span className="logged-chip" style={{ fontSize: 11, padding: '3px 9px' }}>
                          <CheckCircle2 size={12} /> Terhubung: {driveStatus.email}
                        </span>
                        <button className="btn btn-sm" onClick={handleDisconnectDrive}>
                          <CloudOff size={12} /> Putuskan
                        </button>
                      </>
                    ) : (
                      <button
                        className="btn btn-primary btn-sm"
                        onClick={handleConnectDrive}
                        disabled={connectingDrive}
                      >
                        <Cloud size={13} />
                        {connectingDrive
                          ? 'Menunggu login di browser...'
                          : 'Hubungkan Google Drive'}
                      </button>
                    )}
                  </div>
                </div>

                <p style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                  Bukti dukung otomatis diunggah ke folder{' '}
                  <strong>KinerjaDesk/Bukti_Dukung/YYYY/MM-Bulan/YYYY-MM-DD</strong> di Google
                  Drive dan link Drive-nya langsung masuk ke hyperlink Excel laporan kinerja.
                </p>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gap: 12,
                  }}
                >
                  <div className="setting-row">
                    <div>
                      <div style={{ fontWeight: 600 }}>Auto-Upload Bukti ke Drive</div>
                      <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                        Unggah otomatis saat drop file atau paste screenshot (Ctrl+V)
                      </div>
                    </div>
                    <button
                      className={`switch ${settings.autoUploadDrive ? 'on' : ''}`}
                      onClick={() => patchSettings({ autoUploadDrive: !settings.autoUploadDrive })}
                    >
                      <span className="switch-thumb" />
                    </button>
                  </div>

                  <div className="setting-row">
                    <div>
                      <div style={{ fontWeight: 600 }}>Aktifkan Link Berbagi Publik</div>
                      <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                        Siapa saja dengan link di Excel dapat melihat folder bukti (Viewer)
                      </div>
                    </div>
                    <button
                      className={`switch ${settings.autoShareDriveLink ? 'on' : ''}`}
                      onClick={() =>
                        patchSettings({ autoShareDriveLink: !settings.autoShareDriveLink })
                      }
                    >
                      <span className="switch-thumb" />
                    </button>
                  </div>
                </div>

                {driveStatus?.usesEmbeddedClient && !showCustomOAuth ? (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      padding: '8px 11px',
                      borderRadius: 10,
                      background: 'var(--success-soft)',
                      border: '1px solid rgba(16, 185, 129, 0.3)',
                      fontSize: 11.5,
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <CheckCircle2 size={14} style={{ color: 'var(--success)' }} />
                      Kredensial Google Drive bawaan sudah aktif — tinggal klik{' '}
                      <strong>Hubungkan Google Drive</strong>.
                    </span>
                    <button
                      className="btn btn-sm btn-ghost"
                      onClick={() => setShowCustomOAuth(true)}
                    >
                      Ganti Kredensial Kustom
                    </button>
                  </div>
                ) : (
                  <>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '1fr 1fr auto',
                        gap: 8,
                        alignItems: 'end',
                      }}
                    >
                      <div>
                        <label
                          style={{
                            display: 'block',
                            fontSize: 11,
                            color: 'var(--text-secondary)',
                            marginBottom: 4,
                          }}
                        >
                          Google OAuth Client ID{' '}
                          {driveStatus?.usesEmbeddedClient && (
                            <span style={{ color: 'var(--success)' }}>(Kosongkan untuk pakai bawaan)</span>
                          )}
                        </label>
                        <input
                          className="input"
                          placeholder="xxxx.apps.googleusercontent.com"
                          value={clientIdDraft}
                          onChange={(e) => setClientIdDraft(e.target.value)}
                        />
                      </div>
                      <div>
                        <label
                          style={{
                            display: 'block',
                            fontSize: 11,
                            color: 'var(--text-secondary)',
                            marginBottom: 4,
                          }}
                        >
                          Google OAuth Client Secret
                        </label>
                        <div style={{ position: 'relative' }}>
                          <input
                            className="input"
                            type={showSecret ? 'text' : 'password'}
                            placeholder="GOCSPX-..."
                            value={clientSecretDraft}
                            onChange={(e) => setClientSecretDraft(e.target.value)}
                            style={{ paddingRight: 32 }}
                          />
                          <button
                            type="button"
                            className="icon-btn"
                            style={{
                              position: 'absolute',
                              right: 4,
                              top: '50%',
                              transform: 'translateY(-50%)',
                              width: 22,
                              height: 22,
                            }}
                            onClick={() => setShowSecret((s) => !s)}
                          >
                            {showSecret ? <EyeOff size={12} /> : <Eye size={12} />}
                          </button>
                        </div>
                      </div>
                      <button className="btn" onClick={handleSaveDriveCredentials}>
                        Simpan Kredensial
                      </button>
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        fontSize: 10.5,
                        color: 'var(--text-muted)',
                      }}
                    >
                      <span>
                        Untuk distribusi ke rekan kantor, jalankan <code>.\build-release.ps1</code>{' '}
                        dengan file <code>.env.build</code> agar kredensial tertanam otomatis di
                        installer.
                      </span>
                      {driveStatus?.usesEmbeddedClient && (
                        <button
                          className="btn btn-sm btn-ghost"
                          onClick={() => setShowCustomOAuth(false)}
                        >
                          Sembunyikan
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>

              {/* Folder Bukti Dukung */}
              <div className="settings-section">
                <div className="settings-section-title">
                  <FolderKanban size={15} style={{ color: 'var(--accent)' }} />
                  Folder Bukti Dukung Terintegrasi
                </div>
                <p style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                  Setiap tanggal otomatis dibuatkan subfolder rapi untuk menyimpan screenshot, PDF,
                  atau dokumen pendukung kinerja. Anda juga bisa mengarahkan ke folder OneDrive /
                  Google Drive kantor agar otomatis tersinkron.
                </p>

                <div style={{ display: 'flex', gap: 6 }}>
                  <input className="input" value={settings.evidenceRootDir} readOnly />
                  <button className="btn" onClick={handlePickEvidenceRoot}>
                    Pilih Folder
                  </button>
                </div>

                <div
                  style={{
                    fontSize: 11,
                    color: 'var(--text-muted)',
                    background: 'var(--input-bg)',
                    padding: '7px 10px',
                    borderRadius: 8,
                    fontFamily: 'Consolas, monospace',
                    wordBreak: 'break-all',
                  }}
                >
                  Contoh struktur: {settings.evidenceRootDir}\{now.getFullYear()}\
                  {previewMonthNum}-{previewMonth}\{previewDate}\
                </div>

                <div>
                  <button
                    className="btn btn-sm"
                    onClick={() => api.openEvidenceFile(settings.evidenceRootDir)}
                  >
                    <FolderOpen size={12} /> Buka Folder Utama di Explorer
                  </button>
                </div>
              </div>

              {/* Tampilan Glassmorphism */}
              <div className="settings-section">
                <div className="settings-section-title">
                  <Palette size={15} style={{ color: 'var(--accent)' }} />
                  Tampilan & Transparansi Glassmorphism
                </div>

                <div className="setting-row">
                  <span>Tema Widget</span>
                  <div className="pill-tabs" style={{ width: 170 }}>
                    <button
                      className={`pill-tab ${settings.theme === 'dark' ? 'active' : ''}`}
                      onClick={() => patchSettings({ theme: 'dark' })}
                    >
                      Gelap
                    </button>
                    <button
                      className={`pill-tab ${settings.theme === 'light' ? 'active' : ''}`}
                      onClick={() => patchSettings({ theme: 'light' })}
                    >
                      Terang
                    </button>
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div className="setting-row">
                    <span>Tingkat Opasitas Latar</span>
                    <span style={{ fontWeight: 700 }}>
                      {Math.round(settings.opacity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.35}
                    max={0.98}
                    step={0.02}
                    value={settings.opacity}
                    onChange={(e) => patchSettings({ opacity: parseFloat(e.target.value) })}
                    style={{ width: '100%', accentColor: 'var(--accent)' }}
                  />
                </div>

                <div className="setting-row">
                  <span>Warna Aksen</span>
                  <div style={{ display: 'flex', gap: 8 }}>
                    {(
                      [
                        ['cyan', '#06b6d4'],
                        ['indigo', '#6366f1'],
                        ['emerald', '#10b981'],
                        ['amber', '#f59e0b'],
                      ] as const
                    ).map(([key, hex]) => (
                      <button
                        key={key}
                        className={`accent-swatch ${settings.accent === key ? 'active' : ''}`}
                        style={{ background: hex }}
                        onClick={() => patchSettings({ accent: key })}
                        title={key}
                      />
                    ))}
                  </div>
                </div>
              </div>

              {/* Perilaku & Sistem */}
              <div className="settings-section">
                <div className="settings-section-title">
                  <Sliders size={15} style={{ color: 'var(--accent)' }} />
                  Perilaku Widget & Sistem Windows
                </div>

                <div className="setting-row">
                  <div>
                    <div style={{ fontWeight: 600 }}>Auto-Log To-Do ke Kalender</div>
                    <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                      Tugas To-Do yang dicentang selesai otomatis masuk log kegiatan hari ini
                    </div>
                  </div>
                  <button
                    className={`switch ${settings.autoPromoteTodo ? 'on' : ''}`}
                    onClick={() => patchSettings({ autoPromoteTodo: !settings.autoPromoteTodo })}
                  >
                    <span className="switch-thumb" />
                  </button>
                </div>

                <div className="setting-row">
                  <div>
                    <div style={{ fontWeight: 600 }}>Auto-Start saat Windows Menyala</div>
                    <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                      Jalankan KinerjaDesk otomatis setiap kali login ke PC kantor
                    </div>
                  </div>
                  <button
                    className={`switch ${settings.autoStart ? 'on' : ''}`}
                    onClick={() => patchSettings({ autoStart: !settings.autoStart })}
                  >
                    <span className="switch-thumb" />
                  </button>
                </div>

                <div className="setting-row">
                  <div>
                    <div style={{ fontWeight: 600 }}>Shortcut Sembunyikan / Munculkan</div>
                    <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                      Tekan kapan saja atau klik ikon KinerjaDesk di System Tray
                    </div>
                  </div>
                  <span className="team-badge">Ctrl + Shift + K</span>
                </div>

                <div style={{ display: 'flex', gap: 8, paddingTop: 4 }}>
                  <button
                    className="btn btn-sm"
                    onClick={() =>
                      dockState.dockedEdge ? api.undockWidgets() : api.dockWidgetsNow()
                    }
                  >
                    {dockState.dockedEdge ? (
                      <>
                        <Unlink size={12} /> Pisahkan Widget
                      </>
                    ) : (
                      <>
                        <Magnet size={12} /> Gabungkan Widget
                      </>
                    )}
                  </button>
                  <button
                    className="btn btn-sm"
                    onClick={() => {
                      api.resetWidgetPositions();
                      showToast('Posisi widget dikembalikan ke default');
                    }}
                  >
                    <RotateCcw size={12} /> Reset Posisi
                  </button>
                </div>
              </div>

              {/* Preset Tim Kegiatan */}
              <div className="settings-section">
                <div className="settings-section-title">
                  <Users size={15} style={{ color: 'var(--accent)' }} />
                  Daftar Tim Kegiatan
                </div>
                <form onSubmit={handleAddTeam} style={{ display: 'flex', gap: 6 }}>
                  <input
                    className="input"
                    placeholder="Tambah nama tim baru..."
                    value={newTeamName}
                    onChange={(e) => setNewTeamName(e.target.value)}
                  />
                  <button type="submit" className="btn btn-primary">
                    <Plus size={14} /> Tambah
                  </button>
                </form>

                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: 6,
                    maxHeight: 140,
                    overflowY: 'auto',
                  }}
                >
                  {settings.teams.map((t) => (
                    <span
                      key={t}
                      className="evidence-chip"
                      style={{ cursor: 'default', maxWidth: 'none' }}
                    >
                      <span>{t}</span>
                      <button
                        className="evidence-chip-del"
                        onClick={() => handleRemoveTeam(t)}
                        title={`Hapus tim ${t}`}
                      >
                        <Trash2 size={11} />
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
};
