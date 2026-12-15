import React, { useEffect, useState, useRef, useCallback } from 'react';
import { MessageCircle, Footprints, Pin, PinOff, Settings, X } from 'lucide-react';
import { api } from '../api';
import { useSettingsAndDock } from '../hooks/useAppSync';
import { PetCharacter, type PetMood } from '../components/PetCharacter';
import {
  evaluateWorkComment,
  getCelebrationComment,
  getDraggedComment,
  getDroppedComment,
  getEvidenceUploadedComment,
  getPettedComment,
} from '../utils/petDialogues';
import { todayISO } from '../utils/date';
import type { ActivityItem, AppSettings, PetMoveResult, PetRoamMode, TodoItem } from '../types';

const ROAM_MODE_LABEL: Record<PetRoamMode, string> = {
  active: 'Mode: Selalu Jalan (klik untuk ganti ke Berkala)',
  periodic: 'Mode: Jalan Berkala (klik untuk ganti ke Diam Santai)',
  still: 'Mode: Diam Santai (klik untuk ganti ke Selalu Jalan)',
};

export const PetWidget: React.FC = () => {
  const { settings } = useSettingsAndDock();
  const [todos, setTodos] = useState<TodoItem[]>([]);
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [todayEvidenceCount, setTodayEvidenceCount] = useState(0);

  const [mood, setMood] = useState<PetMood>('idle');
  const [bubble, setBubble] = useState<string | null>(null);
  const [facingLeft, setFacingLeft] = useState(false);
  const [tiltDeg, setTiltDeg] = useState(0);
  const [isHovered, setIsHovered] = useState(false);

  const prevDoneCountRef = useRef<number | null>(null);
  const bubbleTimerRef = useRef<number | null>(null);
  const moodTimerRef = useRef<number | null>(null);
  const keyWalkTimerRef = useRef<number | null>(null);
  const clickToggleRef = useRef(0);
  const isHoveredRef = useRef(false);
  const isActorHoveredRef = useRef(false);
  const isDraggingRef = useRef(false);
  const isManualMovingRef = useRef(false);
  const todosRef = useRef<TodoItem[]>([]);
  const activitiesRef = useRef<ActivityItem[]>([]);
  const todayEvidenceRef = useRef(0);
  const roastLevelRef = useRef<AppSettings['petRoastLevel']>('orator');
  const characterRef = useRef<AppSettings['petCharacter']>('orange-cat');
  const dragSessionRef = useRef<{
    pointerId: number;
    startScreenX: number;
    startScreenY: number;
    startWinX: number;
    startWinY: number;
    ready: boolean;
  } | null>(null);
  const dragRafRef = useRef<number | null>(null);
  const pendingDragPosRef = useRef<{ x: number; y: number } | null>(null);
  const didDragRef = useRef(false);

  const petEnabled = settings?.petEnabled ?? true;
  const character = settings?.petCharacter ?? 'orange-cat';
  const roastLevel = settings?.petRoastLevel ?? 'orator';
  const roamMode: PetRoamMode =
    settings?.petRoamMode ?? (settings?.petRoam === false ? 'still' : 'active');
  const roamIntervalMinutes = Math.max(1, settings?.petRoamIntervalMinutes ?? 2);
  const remindMinutes = Math.max(5, settings?.petRemindMinutes ?? 25);

  isHoveredRef.current = isHovered;
  todosRef.current = todos;
  activitiesRef.current = activities;
  todayEvidenceRef.current = todayEvidenceCount;
  roastLevelRef.current = roastLevel;
  characterRef.current = character;

  const computeBaseMood = useCallback(
    (todoList: TodoItem[], actList: ActivityItem[]): PetMood => {
      const active = todoList.filter((t) => !t.completed);
      const high = active.filter((t) => t.priority === 'high');
      const todayActs = actList.filter((a) => a.date === todayISO());
      const hour = new Date().getHours();

      if (high.length >= 3) return 'panic';
      if (high.length >= 2 || (hour >= 14 && todayActs.length === 0)) return 'judging';
      if (active.length === 0) return 'chill';
      return 'idle';
    },
    []
  );

  const showReaction = useCallback(
    (nextMood: PetMood, message: string, durationMs = 7500) => {
      setMood(nextMood);
      setBubble(message);

      if (bubbleTimerRef.current) window.clearTimeout(bubbleTimerRef.current);
      if (moodTimerRef.current) window.clearTimeout(moodTimerRef.current);

      bubbleTimerRef.current = window.setTimeout(() => {
        setBubble(null);
      }, durationMs);

      moodTimerRef.current = window.setTimeout(() => {
        setMood((cur) =>
          cur === nextMood ? computeBaseMood(todosRef.current, activitiesRef.current) : cur
        );
      }, Math.min(durationMs, 5500));
    },
    [computeBaseMood]
  );

  const refreshWorkData = useCallback(
    async (triggerKind?: string) => {
      try {
        const [tList, aList, folder] = await Promise.all([
          api.getTodos(),
          api.getActivities(),
          api.getDateFolderInfo(todayISO()).catch(() => null),
        ]);
        const evCount = folder?.files.length ?? 0;
        const doneCount = tList.filter((t) => t.completed).length;

        setTodos(tList);
        setActivities(aList);
        setTodayEvidenceCount(evCount);

        if (
          triggerKind === 'todos' &&
          prevDoneCountRef.current !== null &&
          doneCount > prevDoneCountRef.current
        ) {
          const remaining = tList.filter((t) => !t.completed).length;
          const celeb = getCelebrationComment(roastLevelRef.current, remaining);
          showReaction(celeb.mood, celeb.message, 6500);
        } else if (triggerKind === 'evidence') {
          const evMsg = getEvidenceUploadedComment(roastLevelRef.current);
          showReaction(evMsg.mood, evMsg.message, 6000);
        } else if (prevDoneCountRef.current === null) {
          setMood(computeBaseMood(tList, aList));
        }

        prevDoneCountRef.current = doneCount;
      } catch {
        // ignore transient read errors
      }
    },
    [showReaction, computeBaseMood]
  );

  useEffect(() => {
    refreshWorkData();
    let cancelled = false;
    let unlisten: (() => void) | undefined;
    api
      .onDataUpdated((kind) => {
        if (kind === 'todos' || kind === 'activities' || kind === 'evidence' || kind === 'all') {
          refreshWorkData(kind);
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
  }, [refreshWorkData]);

  // Brief greeting shortly after startup
  useEffect(() => {
    const t = window.setTimeout(() => {
      const reaction = evaluateWorkComment({
        todos: todosRef.current,
        activities: activitiesRef.current,
        todayEvidenceCount: todayEvidenceRef.current,
        character: characterRef.current,
        roastLevel: roastLevelRef.current,
      });
      showReaction(reaction.mood, reaction.message, 7500);
    }, 2200);
    return () => window.clearTimeout(t);
  }, [showReaction]);

  // Periodic work-aware reminders / satire roasting
  useEffect(() => {
    if (!petEnabled) return;
    const intervalMs = remindMinutes * 60 * 1000;
    const id = window.setInterval(() => {
      if (isHoveredRef.current || isDraggingRef.current) return;
      const reaction = evaluateWorkComment({
        todos: todosRef.current,
        activities: activitiesRef.current,
        todayEvidenceCount: todayEvidenceRef.current,
        character: characterRef.current,
        roastLevel: roastLevelRef.current,
      });
      showReaction(reaction.mood, reaction.message, 8500);
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [petEnabled, remindMinutes, showReaction]);

  // Clear stuck hover states whenever the Pet window loses focus
  useEffect(() => {
    const onBlur = () => {
      setIsHovered(false);
      isActorHoveredRef.current = false;
    };
    window.addEventListener('blur', onBlur);
    return () => window.removeEventListener('blur', onBlur);
  }, []);

  // Natural 2D Movement Engine: diagonal stroll, screen climbing, playful hops, curious look-around
  useEffect(() => {
    if (!petEnabled || roamMode === 'still') {
      setTiltDeg(0);
      return;
    }

    let cancelled = false;
    let dirX: 1 | -1 = Math.random() > 0.5 ? 1 : -1;
    let lastEdge: PetMoveResult = {
      hitX: false,
      hitY: false,
      atLeft: false,
      atRight: false,
      atTop: false,
      atBottom: false,
    };

    const sleep = (ms: number) => new Promise((r) => window.setTimeout(r, ms));
    const interrupted = () =>
      cancelled ||
      document.hidden ||
      isActorHoveredRef.current ||
      isDraggingRef.current ||
      isManualMovingRef.current;

    const stepSafe = async (dx: number, dy: number): Promise<PetMoveResult | null> => {
      try {
        const res = await api.movePetStep(Math.round(dx), Math.round(dy));
        lastEdge = res;
        return res;
      } catch {
        await sleep(350);
        return null;
      }
    };

    const loop = async () => {
      // Brief grace period on startup so all widgets render smoothly first
      await sleep(roamMode === 'active' ? 1600 : roamIntervalMinutes * 60 * 1000);

      while (!cancelled) {
        if (interrupted()) {
          setTiltDeg(0);
          await sleep(600);
          continue;
        }

        const frameMs = roamMode === 'active' ? 68 : 78;

        // Choose organic behavior based on current screen position
        type Behavior = 'stroll2d' | 'climb' | 'hop' | 'look_around' | 'descend';
        let behavior: Behavior = 'stroll2d';
        const r = Math.random();

        if ((lastEdge.atLeft || lastEdge.atRight) && !lastEdge.atTop && r < 0.62) {
          // Perched by left/right screen edge -> climb up the monitor wall!
          behavior = 'climb';
        } else if (lastEdge.atTop) {
          behavior = r < 0.65 ? 'descend' : 'stroll2d';
        } else if (r < 0.42) {
          behavior = 'stroll2d';
        } else if (r < 0.64 && !lastEdge.atTop) {
          behavior = 'climb';
        } else if (r < 0.8) {
          behavior = 'hop';
        } else if (r < 0.92) {
          behavior = 'look_around';
        } else {
          behavior = lastEdge.atBottom ? 'climb' : 'descend';
        }

        if (behavior === 'look_around') {
          setTiltDeg(0);
          setMood('idle');
          setFacingLeft(true);
          await sleep(550);
          if (!interrupted()) {
            setFacingLeft(false);
            await sleep(550);
          }
          if (!interrupted() && Math.random() < 0.5) {
            setFacingLeft(true);
            await sleep(400);
          }
        } else if (behavior === 'climb') {
          // Climb up along screen edge OR diagonally upward like a playful cat!
          const alongWall = lastEdge.atLeft || lastEdge.atRight;
          if (lastEdge.atLeft) {
            setFacingLeft(true);
            dirX = -1;
          } else if (lastEdge.atRight) {
            setFacingLeft(false);
            dirX = 1;
          } else {
            if (Math.random() < 0.45) dirX = dirX === 1 ? -1 : 1;
            setFacingLeft(dirX === -1);
          }

          setMood('climb');
          setTiltDeg(alongWall ? -24 : -18);

          const steps = 22 + Math.floor(Math.random() * 26);
          for (let i = 0; i < steps; i++) {
            if (interrupted()) break;
            // Ease-in & ease-out climb speed
            const t = i / steps;
            const speedFactor = 0.55 + 0.65 * Math.sin(Math.PI * t);
            const dy = -(3.4 * speedFactor);
            const dx = alongWall
              ? Math.sin(i * 0.45) * 0.8
              : dirX * (2.2 * speedFactor);

            const res = await stepSafe(dx, dy);
            if (res?.hitY || res?.atTop) break;
            if (res?.hitX) {
              dirX = dirX === 1 ? -1 : 1;
              setFacingLeft(dirX === -1);
            }
            await sleep(frameMs);
          }
        } else if (behavior === 'hop') {
          // 2-3 playful parabolic hops!
          if (Math.random() < 0.45) dirX = dirX === 1 ? -1 : 1;
          if (lastEdge.atLeft) dirX = 1;
          if (lastEdge.atRight) dirX = -1;
          setFacingLeft(dirX === -1);
          setMood('hop');

          const hopCount = 2 + Math.floor(Math.random() * 2);
          for (let h = 0; h < hopCount; h++) {
            if (interrupted()) break;
            const arcSteps = 10;
            for (let s = 0; s < arcSteps; s++) {
              if (interrupted()) break;
              // Parabolic arc: go up on first half, descend on second half
              const phase = (s + 0.5) / arcSteps;
              const dy = (phase - 0.5) * 11; // negative first (up), positive second (down)
              const dx = dirX * 4.2;
              setTiltDeg(dy < 0 ? -12 : 9);
              const res = await stepSafe(dx, dy);
              if (res?.hitX) {
                dirX = dirX === 1 ? -1 : 1;
                setFacingLeft(dirX === -1);
              }
              await sleep(62);
            }
            setTiltDeg(0);
            await sleep(220);
          }
        } else {
          // Smooth organic 2D stroll or gentle diagonal descent with ease-in/out & gentle curve
          if (Math.random() < 0.42) dirX = dirX === 1 ? -1 : 1;
          if (lastEdge.atLeft) dirX = 1;
          if (lastEdge.atRight) dirX = -1;
          setFacingLeft(dirX === -1);
          setMood('walk');

          // Pick a natural slope angle: mostly gentle diagonal, or downward if descending
          let slope = (Math.random() - 0.5) * 1.1; // ~ -0.55..+0.55
          if (behavior === 'descend') {
            slope = 0.35 + Math.random() * 0.55; // definitely moving downward
          } else if (lastEdge.atBottom && slope > 0) {
            slope = -Math.abs(slope) * 0.8; // drift slightly upward away from taskbar
          }

          const steps =
            roamMode === 'active'
              ? 30 + Math.floor(Math.random() * 34)
              : 24 + Math.floor(Math.random() * 24);
          const baseSpeed = roamMode === 'active' ? 4.4 : 3.4;
          const waveFreq = 0.14 + Math.random() * 0.1;

          for (let i = 0; i < steps; i++) {
            if (interrupted()) break;
            // Smooth ease-in -> steady cruise -> gentle ease-out before stopping
            const t = i / steps;
            const ease =
              t < 0.16
                ? 0.45 + (t / 0.16) * 0.55
                : t > 0.82
                  ? 0.45 + ((1 - t) / 0.18) * 0.55
                  : 1.0;

            const dx = dirX * baseSpeed * ease;
            const wave = Math.sin(i * waveFreq) * 1.1;
            const dy = baseSpeed * slope * ease + wave;

            // Subtle natural uphill / downhill body tilt
            const tilt = Math.max(-14, Math.min(12, dy * 2.4));
            setTiltDeg(tilt);

            const res = await stepSafe(dx, dy);
            if (res?.hitX) {
              dirX = dirX === 1 ? -1 : 1;
              setFacingLeft(dirX === -1);
            }
            if (res?.hitY) {
              slope = -slope * 0.7;
            }
            await sleep(frameMs);
          }
        }

        setTiltDeg(0);

        if (!cancelled && !isDraggingRef.current && !isManualMovingRef.current) {
          if (roamMode === 'active' && behavior !== 'look_around' && Math.random() < 0.2) {
            setMood('happy');
            await sleep(800);
          }
          setMood(computeBaseMood(todosRef.current, activitiesRef.current));
        }

        if (cancelled) break;

        // Natural varied rest between movements
        const restMs =
          roamMode === 'active'
            ? 2400 + Math.random() * 3200
            : roamIntervalMinutes * 60 * 1000;
        await sleep(restMs);
      }
    };

    loop();
    return () => {
      cancelled = true;
      setTiltDeg(0);
    };
  }, [petEnabled, roamMode, roamIntervalMinutes, computeBaseMood]);

  // Manual Arrow / WASD movement when the Pet window is focused (zero global hook conflicts!)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isDraggingRef.current) return;
      const speed = e.shiftKey ? 18 : 10;
      let dx = 0;
      let dy = 0;

      switch (e.key) {
        case 'ArrowLeft':
        case 'a':
        case 'A':
          dx = -speed;
          setFacingLeft(true);
          break;
        case 'ArrowRight':
        case 'd':
        case 'D':
          dx = speed;
          setFacingLeft(false);
          break;
        case 'ArrowUp':
        case 'w':
        case 'W':
          dy = -speed;
          break;
        case 'ArrowDown':
        case 's':
        case 'S':
          dy = speed;
          break;
        default:
          return;
      }

      e.preventDefault();
      isManualMovingRef.current = true;
      if (dy < 0) {
        setMood('climb');
        setTiltDeg(-18);
      } else if (dy > 0) {
        setMood('walk');
        setTiltDeg(10);
      } else {
        setMood('walk');
        setTiltDeg(0);
      }
      api.movePetStep(dx, dy).catch(() => {});

      if (keyWalkTimerRef.current) window.clearTimeout(keyWalkTimerRef.current);
      keyWalkTimerRef.current = window.setTimeout(() => {
        isManualMovingRef.current = false;
        setTiltDeg(0);
        setMood(computeBaseMood(todosRef.current, activitiesRef.current));
        api.savePetPosition().catch(() => {});
      }, 360);
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [computeBaseMood]);

  const speakWorkStatus = () => {
    const reaction = evaluateWorkComment({
      todos,
      activities,
      todayEvidenceCount,
      character,
      roastLevel,
    });
    showReaction(reaction.mood, reaction.message, 8000);
  };

  const handlePetClick = () => {
    if (didDragRef.current) {
      didDragRef.current = false;
      return;
    }
    clickToggleRef.current += 1;
    if (clickToggleRef.current % 2 === 1) {
      speakWorkStatus();
    } else {
      const petted = getPettedComment(character, roastLevel);
      showReaction(petted.mood, petted.message, 5500);
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    didDragRef.current = false;

    const session = {
      pointerId: e.pointerId,
      startScreenX: e.screenX,
      startScreenY: e.screenY,
      startWinX: 0,
      startWinY: 0,
      ready: false,
    };
    dragSessionRef.current = session;

    api.getPetPosition().then((pos) => {
      if (dragSessionRef.current === session && pos) {
        session.startWinX = pos[0];
        session.startWinY = pos[1];
        session.ready = true;
      }
    });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const session = dragSessionRef.current;
    if (!session || !session.ready) return;

    const dx = e.screenX - session.startScreenX;
    const dy = e.screenY - session.startScreenY;

    if (!isDraggingRef.current) {
      if (Math.abs(dx) <= 5 && Math.abs(dy) <= 5) return;
      // Just entered active drag! Show dramatic protest face & bubble for the ENTIRE drag!
      isDraggingRef.current = true;
      didDragRef.current = true;

      if (bubbleTimerRef.current) window.clearTimeout(bubbleTimerRef.current);
      if (moodTimerRef.current) window.clearTimeout(moodTimerRef.current);
      const dragReaction = getDraggedComment(roastLevel);
      setTiltDeg(0);
      setMood('dragged');
      setBubble(dragReaction.message);
    }

    pendingDragPosRef.current = {
      x: session.startWinX + dx,
      y: session.startWinY + dy,
    };

    if (dragRafRef.current === null) {
      dragRafRef.current = window.requestAnimationFrame(() => {
        dragRafRef.current = null;
        const p = pendingDragPosRef.current;
        if (p) {
          pendingDragPosRef.current = null;
          api.setPetPosition(p.x, p.y).catch(() => {});
        }
      });
    }
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const session = dragSessionRef.current;
    if (!session) return;
    if (e.currentTarget.hasPointerCapture(session.pointerId)) {
      e.currentTarget.releasePointerCapture(session.pointerId);
    }
    dragSessionRef.current = null;

    if (dragRafRef.current !== null) {
      window.cancelAnimationFrame(dragRafRef.current);
      dragRafRef.current = null;
    }
    if (pendingDragPosRef.current) {
      const p = pendingDragPosRef.current;
      pendingDragPosRef.current = null;
      api.setPetPosition(p.x, p.y).catch(() => {});
    }

    if (isDraggingRef.current) {
      isDraggingRef.current = false;
      api.savePetPosition().catch(() => {});
      const dropReaction = getDroppedComment(roastLevel);
      showReaction(dropReaction.mood, dropReaction.message, 4500);
    }
  };

  const togglePetPinMode = async () => {
    if (!settings) return;
    const nextPin = settings.petPinMode === 'top' ? 'desktop' : 'top';
    await api.updateSettings({ ...settings, petEnabled: true, petPinMode: nextPin });
    showReaction(
      'idle',
      nextPin === 'top'
        ? 'Oke, saya standby di atas semua aplikasi!'
        : 'Siap, saya nongkrong di desktop aja ya~',
      3500
    );
  };

  const cycleRoamMode = async () => {
    if (!settings) return;
    const nextMode: PetRoamMode =
      roamMode === 'active' ? 'periodic' : roamMode === 'periodic' ? 'still' : 'active';
    await api.updateSettings({
      ...settings,
      petRoam: nextMode !== 'still',
      petRoamMode: nextMode,
    });
    const modeMsg: Record<PetRoamMode, string> = {
      active: 'Mode jalan aktif! Siap keliling desktop! 🐾',
      periodic: `Mode jalan berkala (tiap ${roamIntervalMinutes} menit) aktif.`,
      still: 'Oke, saya duduk santai di sini saja~',
    };
    showReaction(nextMode === 'still' ? 'chill' : 'happy', modeMsg[nextMode], 3500);
  };

  if (!petEnabled) {
    return null;
  }

  return (
    <div
      className="pet-stage"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => {
        setIsHovered(false);
        isActorHoveredRef.current = false;
      }}
    >
      {/* Speech Bubble */}
      <div className="pet-bubble-slot">
        {bubble && (
          <div
            className="pet-bubble"
            onClick={() => setBubble(null)}
            title="Klik untuk menutup pesan"
          >
            {bubble}
          </div>
        )}
      </div>

      {/* Interactive Character */}
      <div
        className="pet-actor"
        onMouseEnter={() => {
          isActorHoveredRef.current = true;
        }}
        onMouseLeave={() => {
          isActorHoveredRef.current = false;
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onClick={handlePetClick}
        title="Klik untuk interaksi • Seret untuk pindah • Klik lalu tekan Panah/WASD untuk menggerakkan"
      >
        <PetCharacter
          character={character}
          mood={mood}
          facingLeft={facingLeft}
          tiltDeg={tiltDeg}
          size={104}
        />
      </div>

      {/* Subtle Hover Controls */}
      <div className={`pet-controls ${isHovered ? 'visible' : ''}`}>
        <button
          className="pet-ctrl-btn"
          onClick={speakWorkStatus}
          title="Cek status kerjaan / roasting sekarang"
        >
          <MessageCircle size={12} />
        </button>
        <button
          className={`pet-ctrl-btn ${roamMode !== 'still' ? 'active' : ''}`}
          onClick={cycleRoamMode}
          title={ROAM_MODE_LABEL[roamMode]}
        >
          <Footprints size={12} />
        </button>
        <button
          className={`pet-ctrl-btn ${settings?.petPinMode === 'top' ? 'active' : ''}`}
          onClick={togglePetPinMode}
          title={
            settings?.petPinMode === 'top'
              ? 'Sedang tampil di atas aplikasi lain (klik untuk pindah ke Desktop saja)'
              : 'Sedang hanya di Desktop (klik untuk tampil di atas aplikasi lain)'
          }
        >
          {settings?.petPinMode === 'top' ? <Pin size={12} /> : <PinOff size={12} />}
        </button>
        <button
          className="pet-ctrl-btn"
          onClick={() => api.openManagerWindow('settings')}
          title="Ganti karakter & pengaturan pet"
        >
          <Settings size={12} />
        </button>
        <button
          className="pet-ctrl-btn danger"
          onClick={() => api.setPetEnabled(false)}
          title="Nonaktifkan Pet (tidak muncul sama sekali)"
        >
          <X size={12} />
        </button>
      </div>
    </div>
  );
};
