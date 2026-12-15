import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  CheckSquare,
  Plus,
  Check,
  Trash2,
  CalendarPlus,
  CalendarCheck2,
  Sparkles,
  Pencil,
  X,
} from 'lucide-react';
import { api } from '../api';
import { useSettingsAndDock } from '../hooks/useAppSync';
import { WidgetHeader, getDockClasses } from '../components/WidgetHeader';
import type { Priority, TodoItem } from '../types';

export const TodoWidget: React.FC = () => {
  const { settings, dockState } = useSettingsAndDock();
  const [todos, setTodos] = useState<TodoItem[]>([]);
  const [filter, setFilter] = useState<'active' | 'all' | 'done'>('active');
  const [title, setTitle] = useState('');
  const [team, setTeam] = useState('Umum');
  const [priority, setPriority] = useState<Priority>('medium');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editTeam, setEditTeam] = useState('');
  const [editPriority, setEditPriority] = useState<Priority>('medium');
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2600);
  }, []);

  const loadTodos = useCallback(async () => {
    try {
      const list = await api.getTodos();
      setTodos(list);
    } catch {
      // ignore transient errors
    }
  }, []);

  useEffect(() => {
    loadTodos();
    let cancelled = false;
    let unlisten: (() => void) | undefined;
    api.onDataUpdated((kind) => {
      if (kind === 'todos' || kind === 'all') loadTodos();
    }).then((fn) => {
      if (cancelled) fn();
      else unlisten = fn;
    });
    const onFocus = () => loadTodos();
    window.addEventListener('focus', onFocus);
    return () => {
      cancelled = true;
      unlisten?.();
      window.removeEventListener('focus', onFocus);
    };
  }, [loadTodos]);

  useEffect(() => {
    if (settings?.teams?.length && !settings.teams.includes(team)) {
      setTeam(settings.teams[0]);
    }
  }, [settings, team]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = title.trim();
    if (!clean) return;
    await api.saveTodo({
      id: '',
      title: clean,
      team,
      priority,
      dueDate: null,
      completed: false,
      completedAt: null,
      linkedActivityId: null,
      createdAt: '',
    });
    setTitle('');
  };

  const handleToggle = async (id: string) => {
    const createdAct = await api.toggleTodo(id);
    if (createdAct) {
      showToast('✓ Selesai & otomatis dicatat ke Kalender hari ini');
    }
  };

  const handlePromote = async (todo: TodoItem) => {
    await api.promoteTodoToActivity(todo.id);
    showToast('✓ Dicatat ke Log Kegiatan hari ini');
  };

  const handleDelete = async (id: string) => {
    await api.deleteTodo(id);
  };

  const startEdit = (item: TodoItem) => {
    setEditingId(item.id);
    setEditTitle(item.title);
    setEditTeam(item.team);
    setEditPriority(item.priority);
  };

  const saveEdit = async (item: TodoItem) => {
    const clean = editTitle.trim();
    if (!clean) return;
    await api.saveTodo({
      ...item,
      title: clean,
      team: editTeam,
      priority: editPriority,
    });
    setEditingId(null);
  };

  const stats = useMemo(() => {
    const total = todos.length;
    const done = todos.filter((t) => t.completed).length;
    const active = total - done;
    const pct = total === 0 ? 0 : Math.round((done / total) * 100);
    return { total, done, active, pct };
  }, [todos]);

  const visibleTodos = useMemo(() => {
    const prioRank: Record<Priority, number> = { high: 0, medium: 1, low: 2 };
    return todos
      .filter((t) => {
        if (filter === 'active') return !t.completed;
        if (filter === 'done') return t.completed;
        return true;
      })
      .sort((a, b) => {
        if (a.completed !== b.completed) return a.completed ? 1 : -1;
        return prioRank[a.priority] - prioRank[b.priority];
      });
  }, [todos, filter]);

  const { shellClass, previewSide } = getDockClasses('todo', dockState);
  const teams = settings?.teams ?? ['Umum'];

  return (
    <div className={`widget-shell ${shellClass}`}>
      {previewSide && (
        <>
          <div className={`magnetic-bar side-${previewSide}`} />
          <div className="magnetic-toast">Lepas untuk menyatukan widget</div>
        </>
      )}

      <WidgetHeader
        widgetRole="todo"
        title="To-Do Kerja"
        subtitle={`${stats.active} aktif • ${stats.done} selesai`}
        icon={<CheckSquare size={14} />}
        settings={settings}
        dockState={dockState}
      />

      <div className="widget-body">
        {/* Progress Overview */}
        <div>
          <div className="progress-row">
            <span>Progres Daftar Tugas</span>
            <span style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
              {stats.done}/{stats.total} ({stats.pct}%)
            </span>
          </div>
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${stats.pct}%` }} />
          </div>
        </div>

        {/* Quick Add Form */}
        <form
          onSubmit={handleAdd}
          className="glass-card"
          style={{ display: 'flex', flexDirection: 'column', gap: 7 }}
        >
          <div style={{ display: 'flex', gap: 6 }}>
            <input
              className="input"
              placeholder="Tambah tugas baru... (Enter)"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
            <button
              type="submit"
              className="btn btn-primary"
              style={{ padding: '0 10px' }}
              title="Tambah Tugas"
            >
              <Plus size={15} />
            </button>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <select
              className="select"
              style={{ flex: 1, padding: '4px 8px', fontSize: 11.5 }}
              value={team}
              onChange={(e) => setTeam(e.target.value)}
              title="Tim Kegiatan"
            >
              {teams.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            <select
              className="select"
              style={{ width: 96, padding: '4px 8px', fontSize: 11.5 }}
              value={priority}
              onChange={(e) => setPriority(e.target.value as Priority)}
              title="Prioritas"
            >
              <option value="high">Tinggi</option>
              <option value="medium">Sedang</option>
              <option value="low">Rendah</option>
            </select>
          </div>
        </form>

        {/* Filter Tabs */}
        <div className="pill-tabs">
          <button
            className={`pill-tab ${filter === 'active' ? 'active' : ''}`}
            onClick={() => setFilter('active')}
          >
            Aktif ({stats.active})
          </button>
          <button
            className={`pill-tab ${filter === 'all' ? 'active' : ''}`}
            onClick={() => setFilter('all')}
          >
            Semua ({stats.total})
          </button>
          <button
            className={`pill-tab ${filter === 'done' ? 'active' : ''}`}
            onClick={() => setFilter('done')}
          >
            Selesai ({stats.done})
          </button>
        </div>

        {/* Todo List */}
        <div className="scroll-area">
          {visibleTodos.length === 0 ? (
            <div className="empty-state">
              <Sparkles size={22} style={{ opacity: 0.55 }} />
              <span>
                {filter === 'active'
                  ? 'Semua tugas beres! Tambahkan tugas baru di atas.'
                  : 'Belum ada tugas di daftar ini.'}
              </span>
            </div>
          ) : (
            visibleTodos.map((item) => {
              const isEditing = editingId === item.id;
              return (
                <div
                  key={item.id}
                  className={`glass-card todo-item ${item.completed ? 'completed' : ''}`}
                >
                  <button
                    className={`todo-checkbox ${item.completed ? 'checked' : ''}`}
                    onClick={() => handleToggle(item.id)}
                    title={item.completed ? 'Tandai belum selesai' : 'Tandai selesai'}
                  >
                    {item.completed && <Check size={12} strokeWidth={3} />}
                  </button>

                  {isEditing ? (
                    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 5 }}>
                      <input
                        className="input"
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') saveEdit(item);
                          if (e.key === 'Escape') setEditingId(null);
                        }}
                        autoFocus
                      />
                      <div style={{ display: 'flex', gap: 5 }}>
                        <select
                          className="select"
                          style={{ flex: 1, padding: '3px 6px', fontSize: 11 }}
                          value={editTeam}
                          onChange={(e) => setEditTeam(e.target.value)}
                        >
                          {teams.map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                        <select
                          className="select"
                          style={{ width: 82, padding: '3px 6px', fontSize: 11 }}
                          value={editPriority}
                          onChange={(e) => setEditPriority(e.target.value as Priority)}
                        >
                          <option value="high">Tinggi</option>
                          <option value="medium">Sedang</option>
                          <option value="low">Rendah</option>
                        </select>
                        <button
                          className="btn btn-primary btn-sm"
                          onClick={() => saveEdit(item)}
                        >
                          <Check size={12} />
                        </button>
                        <button
                          className="btn btn-sm"
                          onClick={() => setEditingId(null)}
                        >
                          <X size={12} />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="todo-main">
                        <div className="todo-text">{item.title}</div>
                        <div className="todo-meta">
                          <span
                            className={`priority-dot priority-${item.priority}`}
                            title={`Prioritas ${item.priority}`}
                          />
                          <span className="team-badge">{item.team || 'Umum'}</span>
                          {item.linkedActivityId && (
                            <span className="logged-chip" title="Sudah tercatat di Kalender Kinerja">
                              <CalendarCheck2 size={10} /> Di Kalender
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="todo-actions">
                        {!item.linkedActivityId && (
                          <button
                            className="icon-btn"
                            style={{ width: 22, height: 22 }}
                            onClick={() => handlePromote(item)}
                            title="Selesaikan & catat ke Kalender Kinerja hari ini"
                          >
                            <CalendarPlus size={12} />
                          </button>
                        )}
                        <button
                          className="icon-btn"
                          style={{ width: 22, height: 22 }}
                          onClick={() => startEdit(item)}
                          title="Edit tugas"
                        >
                          <Pencil size={11} />
                        </button>
                        <button
                          className="icon-btn danger"
                          style={{ width: 22, height: 22 }}
                          onClick={() => handleDelete(item.id)}
                          title="Hapus tugas"
                        >
                          <Trash2 size={11} />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Auto-promote hint */}
        {settings?.autoPromoteTodo && (
          <div
            style={{
              fontSize: 10.5,
              color: 'var(--text-muted)',
              textAlign: 'center',
              paddingTop: 2,
            }}
          >
            Auto-log aktif: centang tugas → otomatis tercatat di Kalender hari ini
          </div>
        )}
      </div>

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
};
