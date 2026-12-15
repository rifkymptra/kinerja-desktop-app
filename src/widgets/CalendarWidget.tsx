import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  FolderOpen,
  Plus,
  Paperclip,
  Upload,
  FileText,
  Image as ImageIcon,
  Trash2,
  Pencil,
  X,
  RefreshCw,
  Check,
  ClipboardPaste,
  Cloud,
  CloudUpload,
  Link2,
} from 'lucide-react';
import { api } from '../api';
import { useSettingsAndDock } from '../hooks/useAppSync';
import { WidgetHeader, getDockClasses } from '../components/WidgetHeader';
import {
  MONTH_NAMES_ID,
  DAY_NAMES_SHORT_ID,
  buildCalendarGrid,
  formatDateLongID,
  todayISO,
  formatFileSize,
} from '../utils/date';
import type { ActivityItem, DateDriveRecord, DateFolderInfo, DriveStatus } from '../types';

const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp']);

export const CalendarWidget: React.FC = () => {
  const { settings, dockState } = useSettingsAndDock();
  const now = new Date();
  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth()); // 0..11
  const [selectedDate, setSelectedDate] = useState(todayISO());

  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [folderInfo, setFolderInfo] = useState<DateFolderInfo | null>(null);
  const [monthEvidence, setMonthEvidence] = useState<Record<string, number>>({});
  const [driveStatus, setDriveStatus] = useState<DriveStatus | null>(null);
  const [driveLinks, setDriveLinks] = useState<Record<string, DateDriveRecord>>({});
  const [syncingDrive, setSyncingDrive] = useState(false);

  const [showForm, setShowForm] = useState(false);
  const [editingActivity, setEditingActivity] = useState<ActivityItem | null>(null);
  const [actTitle, setActTitle] = useState('');
  const [actTeam, setActTeam] = useState('Umum');
  const [actDesc, setActDesc] = useState('');

  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2800);
  }, []);

  const loadActivities = useCallback(async () => {
    try {
      const list = await api.getActivities();
      setActivities(list);
    } catch {
      // ignore transient errors
    }
  }, []);

  const loadFolderInfo = useCallback(async (date: string) => {
    try {
      const info = await api.getDateFolderInfo(date);
      setFolderInfo(info);
    } catch {
      setFolderInfo(null);
    }
  }, []);

  const loadMonthEvidence = useCallback(async (year: number, monthIdx: number) => {
    try {
      const counts = await api.getMonthEvidenceCounts(year, monthIdx + 1);
      setMonthEvidence(counts);
    } catch {
      setMonthEvidence({});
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

  const selectedDateRef = useRef(selectedDate);
  const viewYearRef = useRef(viewYear);
  const viewMonthRef = useRef(viewMonth);
  const editingActivityRef = useRef(editingActivity);
  selectedDateRef.current = selectedDate;
  viewYearRef.current = viewYear;
  viewMonthRef.current = viewMonth;
  editingActivityRef.current = editingActivity;

  useEffect(() => {
    loadActivities();
    loadDriveInfo();
    let cancelled = false;
    let unlisten: (() => void) | undefined;
    api.onDataUpdated((kind) => {
      if (kind === 'activities' || kind === 'all') loadActivities();
      if (kind === 'gdrive' || kind === 'settings' || kind === 'all') loadDriveInfo();
      if (kind === 'evidence' || kind === 'settings' || kind === 'all') {
        loadFolderInfo(selectedDateRef.current);
        loadMonthEvidence(viewYearRef.current, viewMonthRef.current);
      }
    }).then((fn) => {
      if (cancelled) fn();
      else unlisten = fn;
    });
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [loadActivities, loadDriveInfo, loadFolderInfo, loadMonthEvidence]);

  useEffect(() => {
    loadFolderInfo(selectedDate);
  }, [selectedDate, loadFolderInfo]);

  useEffect(() => {
    loadMonthEvidence(viewYear, viewMonth);
  }, [viewYear, viewMonth, loadMonthEvidence]);

  useEffect(() => {
    if (settings?.teams?.length && !settings.teams.includes(actTeam)) {
      setActTeam(settings.teams[0]);
    }
  }, [settings, actTeam]);

  // OS Drag & Drop directly onto the Calendar widget -> copy to selectedDate evidence folder!
  useEffect(() => {
    let cancelled = false;
    let unlisten: (() => void) | undefined;
    api
      .onFileDrop(async (ev) => {
        if (ev.type === 'enter' || ev.type === 'over') {
          setIsDraggingFiles(true);
        } else if (ev.type === 'leave') {
          setIsDraggingFiles(false);
        } else if (ev.type === 'drop') {
          setIsDraggingFiles(false);
          if (ev.paths && ev.paths.length > 0) {
            const curDate = selectedDateRef.current;
            try {
              const updated = await api.copyFilesToDateFolder(
                curDate,
                ev.paths,
                editingActivityRef.current?.id
              );
              setFolderInfo(updated);
              loadMonthEvidence(viewYearRef.current, viewMonthRef.current);
              showToast(`📎 ${ev.paths.length} file disimpan ke bukti dukung ${curDate}`);
            } catch (err) {
              showToast(`Gagal menyimpan file: ${String(err)}`);
            }
          }
        }
      })
      .then((fn) => {
        if (cancelled) fn();
        else unlisten = fn;
      });
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [loadMonthEvidence, showToast]);

  // Global Ctrl+V screenshot paste into the selected date's evidence folder!
  useEffect(() => {
    const onPaste = async (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          e.preventDefault();
          const blob = item.getAsFile();
          if (!blob) continue;
          const reader = new FileReader();
          reader.onload = async () => {
            const base64 = String(reader.result || '');
            try {
              const updated = await api.savePastedImage(
                selectedDate,
                base64,
                actTitle.trim() || 'screenshot',
                editingActivity?.id
              );
              setFolderInfo(updated);
              loadMonthEvidence(viewYear, viewMonth);
              showToast(`📸 Screenshot tersimpan di folder ${selectedDate}`);
            } catch (err) {
              showToast(`Gagal menyimpan screenshot: ${String(err)}`);
            }
          };
          reader.readAsDataURL(blob);
          break;
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [selectedDate, actTitle, editingActivity, viewYear, viewMonth, loadMonthEvidence, showToast]);

  const calendarCells = useMemo(
    () => buildCalendarGrid(viewYear, viewMonth),
    [viewYear, viewMonth]
  );

  const activitiesByDate = useMemo(() => {
    const map: Record<string, ActivityItem[]> = {};
    for (const a of activities) {
      if (!map[a.date]) map[a.date] = [];
      map[a.date].push(a);
    }
    return map;
  }, [activities]);

  const selectedActivities = activitiesByDate[selectedDate] ?? [];

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const goToday = () => {
    const d = new Date();
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
    setSelectedDate(todayISO());
  };

  const openNewForm = () => {
    setEditingActivity(null);
    setActTitle('');
    setActTeam(settings?.teams?.[0] ?? 'Umum');
    setActDesc('');
    setShowForm(true);
  };

  const openEditForm = (act: ActivityItem) => {
    setEditingActivity(act);
    setActTitle(act.title);
    setActTeam(act.team);
    setActDesc(act.description);
    setShowForm(true);
  };

  const handleSaveActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = actTitle.trim();
    if (!cleanTitle) return;

    await api.saveActivity({
      id: editingActivity?.id ?? '',
      date: selectedDate,
      title: cleanTitle,
      team: actTeam.trim() || 'Umum',
      description: actDesc.trim(),
      evidenceFiles: editingActivity?.evidenceFiles ?? [],
      fromTodoId: editingActivity?.fromTodoId ?? null,
      createdAt: editingActivity?.createdAt ?? '',
      updatedAt: '',
    });

    setShowForm(false);
    setEditingActivity(null);
    setActTitle('');
    setActDesc('');
    loadFolderInfo(selectedDate);
    showToast(editingActivity ? '✓ Kegiatan diperbarui' : '✓ Kegiatan tercatat & folder bukti siap');
  };

  const handleDeleteActivity = async (id: string) => {
    await api.deleteActivity(id);
    showToast('Kegiatan dihapus');
  };

  const handleOpenFolder = async () => {
    try {
      await api.openDateFolder(selectedDate);
      loadFolderInfo(selectedDate);
    } catch (err) {
      showToast(`Gagal membuka folder: ${String(err)}`);
    }
  };

  const handlePickEvidenceFiles = async () => {
    const paths = await api.pickFiles();
    if (paths.length === 0) return;
    try {
      const updated = await api.copyFilesToDateFolder(
        selectedDate,
        paths,
        editingActivity?.id
      );
      setFolderInfo(updated);
      loadMonthEvidence(viewYear, viewMonth);
      showToast(`📎 ${paths.length} file ditambahkan ke bukti dukung`);
    } catch (err) {
      showToast(`Gagal menyalin file: ${String(err)}`);
    }
  };

  const handleDeleteEvidence = async (e: React.MouseEvent, fileName: string) => {
    e.stopPropagation();
    try {
      const updated = await api.deleteEvidenceFile(selectedDate, fileName);
      setFolderInfo(updated);
      loadMonthEvidence(viewYear, viewMonth);
      showToast(`File ${fileName} dihapus`);
    } catch (err) {
      showToast(`Gagal menghapus file: ${String(err)}`);
    }
  };

  const handleSyncDateDrive = async () => {
    if (!driveStatus?.connected) {
      api.openManagerWindow('settings');
      return;
    }
    setSyncingDrive(true);
    try {
      const res = await api.syncDateToDrive(selectedDate);
      await loadDriveInfo();
      showToast(
        res.uploadedCount > 0
          ? `☁️ ${res.uploadedCount} file diunggah ke Google Drive`
          : `☁️ Folder Google Drive ${selectedDate} sudah sinkron`
      );
    } catch (err) {
      showToast(`Gagal sync Drive: ${String(err)}`);
    } finally {
      setSyncingDrive(false);
    }
  };

  const selectedDriveRecord = driveLinks[selectedDate];

  const handleCopyDriveLink = async () => {
    if (!selectedDriveRecord?.folderUrl) return;
    await navigator.clipboard.writeText(selectedDriveRecord.folderUrl);
    showToast('🔗 Link folder Google Drive disalin!');
  };

  const { shellClass, previewSide } = getDockClasses('calendar', dockState);
  const teams = settings?.teams ?? ['Umum'];
  const monthActivityCount = useMemo(() => {
    const prefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-`;
    return activities.filter((a) => a.date.startsWith(prefix)).length;
  }, [activities, viewYear, viewMonth]);

  return (
    <div className={`widget-shell ${shellClass}`}>
      {previewSide && (
        <>
          <div className={`magnetic-bar side-${previewSide}`} />
          <div className="magnetic-toast">Lepas untuk menyatukan widget</div>
        </>
      )}

      {isDraggingFiles && (
        <div className="drop-overlay">
          <Upload size={32} style={{ color: 'var(--accent)' }} />
          <div style={{ fontWeight: 700, fontSize: 14 }}>
            Lepas File Bukti Dukung di Sini
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
            Otomatis disimpan ke folder tanggal <strong>{selectedDate}</strong>
          </div>
        </div>
      )}

      <WidgetHeader
        widgetRole="calendar"
        title="Kalender Kinerja"
        subtitle={`${monthActivityCount} kegiatan di ${MONTH_NAMES_ID[viewMonth]} ${viewYear}`}
        icon={<CalendarDays size={14} />}
        settings={settings}
        dockState={dockState}
      />

      <div className="widget-body" style={{ gap: 8 }}>
        {/* Calendar Navigation */}
        <div className="cal-nav">
          <button className="icon-btn" onClick={goPrevMonth} title="Bulan sebelumnya">
            <ChevronLeft size={15} />
          </button>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className="cal-month-label">
              {MONTH_NAMES_ID[viewMonth]} {viewYear}
            </span>
            <button className="btn btn-sm" onClick={goToday}>
              Hari Ini
            </button>
          </div>
          <button className="icon-btn" onClick={goNextMonth} title="Bulan berikutnya">
            <ChevronRight size={15} />
          </button>
        </div>

        {/* Monthly Calendar Grid */}
        <div className="cal-grid">
          {DAY_NAMES_SHORT_ID.map((d) => (
            <div key={d} className="cal-weekday">
              {d}
            </div>
          ))}
          {calendarCells.map((cell) => {
            const count = activitiesByDate[cell.iso]?.length ?? 0;
            const hasEv = (monthEvidence[cell.iso] ?? 0) > 0;
            const isSelected = cell.iso === selectedDate;
            return (
              <button
                key={cell.iso}
                className={[
                  'cal-cell',
                  !cell.inCurrentMonth ? 'other-month' : '',
                  cell.isWeekend ? 'weekend' : '',
                  cell.isToday ? 'today' : '',
                  isSelected ? 'selected' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                onClick={() => {
                  setSelectedDate(cell.iso);
                  setShowForm(false);
                }}
                title={`${formatDateLongID(cell.iso)}${count ? ` • ${count} kegiatan` : ''}${hasEv ? ` • ${monthEvidence[cell.iso]} file bukti` : ''}`}
              >
                <span>{cell.day}</span>
                <span className="cal-indicators">
                  {Array.from({ length: Math.min(count, 3) }).map((_, i) => (
                    <span key={i} className="cal-dot" />
                  ))}
                  {hasEv && <span className="cal-dot evidence" />}
                </span>
              </button>
            );
          })}
        </div>

        {/* Selected Date Action Bar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 6,
            paddingTop: 4,
            borderTop: '1px solid var(--border-subtle)',
          }}
        >
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontWeight: 700,
                fontSize: 12.5,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {formatDateLongID(selectedDate)}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 5, flexShrink: 0 }}>
            <button
              className="btn btn-sm"
              onClick={handleOpenFolder}
              title={`Buka folder bukti dukung tanggal ${selectedDate}`}
            >
              <FolderOpen size={12} /> Folder
            </button>
            <button className="btn btn-primary btn-sm" onClick={openNewForm}>
              <Plus size={12} /> Kegiatan
            </button>
          </div>
        </div>

        {/* Integrated Evidence Folder Tray */}
        <div className="evidence-box">
          <div className="evidence-header">
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                fontSize: 11,
                fontWeight: 600,
                color: 'var(--text-secondary)',
              }}
            >
              <Paperclip size={11} style={{ color: 'var(--accent)' }} />
              Bukti Dukung ({folderInfo?.files.length ?? 0})
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <span
                style={{
                  fontSize: 10,
                  color: 'var(--text-muted)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 3,
                }}
                title="Drag & drop file atau tekan Ctrl+V untuk paste screenshot langsung ke folder tanggal ini"
              >
                <ClipboardPaste size={10} /> Drop / Ctrl+V
              </span>
              <button
                className="icon-btn"
                style={{ width: 20, height: 20 }}
                onClick={() => {
                  loadFolderInfo(selectedDate);
                  loadMonthEvidence(viewYear, viewMonth);
                }}
                title="Refresh isi folder bukti dukung"
              >
                <RefreshCw size={10} />
              </button>
              <button
                className="btn btn-sm"
                style={{ padding: '2px 7px', fontSize: 10.5 }}
                onClick={handlePickEvidenceFiles}
                title="Pilih file dari komputer untuk disalin ke folder tanggal ini"
              >
                + File
              </button>
              {driveStatus?.connected && (
                <>
                  <button
                    className="icon-btn"
                    style={{ width: 22, height: 22, color: 'var(--accent)' }}
                    onClick={handleSyncDateDrive}
                    disabled={syncingDrive}
                    title={
                      syncingDrive
                        ? 'Sedang mengunggah ke Google Drive...'
                        : 'Sinkronkan bukti dukung tanggal ini ke Google Drive'
                    }
                  >
                    <CloudUpload size={12} />
                  </button>
                  {selectedDriveRecord?.folderUrl && (
                    <>
                      <button
                        className="icon-btn"
                        style={{ width: 22, height: 22, color: 'var(--success)' }}
                        onClick={() => api.openUrlInBrowser(selectedDriveRecord.folderUrl)}
                        title="Buka folder tanggal ini di Google Drive"
                      >
                        <Cloud size={12} />
                      </button>
                      <button
                        className="icon-btn"
                        style={{ width: 22, height: 22 }}
                        onClick={handleCopyDriveLink}
                        title="Salin link Google Drive tanggal ini"
                      >
                        <Link2 size={12} />
                      </button>
                    </>
                  )}
                </>
              )}
            </div>
          </div>

          {folderInfo && folderInfo.files.length > 0 ? (
            <div className="evidence-chips">
              {folderInfo.files.map((f) => {
                const isImg = IMAGE_EXTS.has(f.extension);
                return (
                  <div
                    key={f.name}
                    className="evidence-chip"
                    onClick={() => api.openEvidenceFile(f.path)}
                    title={`${f.name} (${formatFileSize(f.sizeBytes)}) — Klik untuk membuka`}
                  >
                    {isImg ? (
                      <ImageIcon size={11} style={{ color: 'var(--accent)', flexShrink: 0 }} />
                    ) : (
                      <FileText size={11} style={{ color: '#f59e0b', flexShrink: 0 }} />
                    )}
                    <span className="evidence-chip-name">{f.name}</span>
                    <button
                      className="evidence-chip-del"
                      onClick={(e) => handleDeleteEvidence(e, f.name)}
                      title="Hapus file ini dari folder bukti"
                    >
                      <X size={11} />
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
              Belum ada file. Seret file ke widget ini, tekan <strong>Ctrl+V</strong> untuk screenshot, atau klik <strong>+ File</strong>.
            </div>
          )}
        </div>

        {/* Add / Edit Activity Form OR Activity List */}
        <div className="scroll-area">
          {showForm && (
            <form
              onSubmit={handleSaveActivity}
              className="glass-card"
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 7,
                borderColor: 'rgba(var(--accent-rgb), 0.45)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <span style={{ fontWeight: 700, fontSize: 12 }}>
                  {editingActivity ? 'Edit Kegiatan' : 'Tambah Kegiatan Baru'}
                </span>
                <button
                  type="button"
                  className="icon-btn"
                  style={{ width: 22, height: 22 }}
                  onClick={() => {
                    setShowForm(false);
                    setEditingActivity(null);
                  }}
                >
                  <X size={13} />
                </button>
              </div>

              <input
                className="input"
                placeholder="Nama Kegiatan *"
                value={actTitle}
                onChange={(e) => setActTitle(e.target.value)}
                required
                autoFocus
              />

              <select
                className="select"
                value={actTeam}
                onChange={(e) => setActTeam(e.target.value)}
              >
                {teams.map((t) => (
                  <option key={t} value={t}>
                    Tim: {t}
                  </option>
                ))}
              </select>

              <textarea
                className="textarea"
                placeholder="Deskripsi kegiatan / output / hasil yang dicapai..."
                value={actDesc}
                onChange={(e) => setActDesc(e.target.value)}
              />

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    setShowForm(false);
                    setEditingActivity(null);
                  }}
                >
                  Batal
                </button>
                <button type="submit" className="btn btn-primary btn-sm">
                  <Check size={12} /> Simpan Kegiatan
                </button>
              </div>
            </form>
          )}

          {selectedActivities.length === 0 && !showForm ? (
            <div className="empty-state" style={{ padding: '14px 10px' }}>
              <span>Belum ada kegiatan tercatat pada tanggal ini.</span>
              <button className="btn btn-sm" onClick={openNewForm}>
                <Plus size={12} /> Catat Kegiatan Pertama
              </button>
            </div>
          ) : (
            selectedActivities.map((act) => (
              <div key={act.id} className="glass-card">
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    justifyContent: 'space-between',
                    gap: 6,
                  }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 650, fontSize: 12.5, wordBreak: 'break-word' }}>
                      {act.title}
                    </div>
                    <div style={{ marginTop: 4, display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                      <span className="team-badge">{act.team || 'Umum'}</span>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 2, flexShrink: 0 }}>
                    <button
                      className="icon-btn"
                      style={{ width: 22, height: 22 }}
                      onClick={() => openEditForm(act)}
                      title="Edit kegiatan"
                    >
                      <Pencil size={11} />
                    </button>
                    <button
                      className="icon-btn danger"
                      style={{ width: 22, height: 22 }}
                      onClick={() => handleDeleteActivity(act.id)}
                      title="Hapus kegiatan"
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                </div>
                {act.description && (
                  <p
                    style={{
                      marginTop: 6,
                      fontSize: 11.5,
                      color: 'var(--text-secondary)',
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-word',
                    }}
                  >
                    {act.description}
                  </p>
                )}
              </div>
            ))
          )}
        </div>
      </div>

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
};
