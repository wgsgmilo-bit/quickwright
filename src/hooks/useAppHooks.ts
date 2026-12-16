import { useCallback, useEffect, useRef } from 'react';
import { useStore, type DockPanel, type TabId } from '../store';
import { audioEngine } from '../lib/audioEngine';
import { openProjectWithFeedback, saveProjectWithFeedback } from '../lib/projectActions';
import { saveAutosave, saveLayout } from '../lib/storage';
import { clamp } from '../lib/math';

/* ------------------------------------------------------------------ */
/* Playback clock (rAF) + Web Audio scheduling                         */
/* ------------------------------------------------------------------ */

/**
 * Drives the playhead with requestAnimationFrame and keeps the Web Audio mix in sync.
 * Scrubbing while playing is detected as a jump and restarts audio from the new time.
 */
export function usePlayback(): void {
  const playing = useStore((s) => s.playing);

  useEffect(() => {
    if (!playing) {
      audioEngine.stop();
      return;
    }
    const st0 = useStore.getState();
    const duration0 = st0.project.settings.duration;
    let startTime = st0.time >= duration0 - 0.01 ? 0 : st0.time;
    if (startTime !== st0.time) st0.setTime(startTime);
    let startPerf = performance.now();
    let raf = 0;
    let cancelled = false;

    const startAudio = (from: number) => {
      const project = useStore.getState().project;
      void audioEngine
        .play(project, from)
        .then(() => {
          if (cancelled || !useStore.getState().playing) audioEngine.stop();
        })
        .catch((err) => {
          console.warn('[playback] audio could not start', err);
        });
    };
    startAudio(startTime);

    const tick = () => {
      if (cancelled) return;
      const st = useStore.getState();
      if (!st.playing) return;
      const now = performance.now();
      const duration = st.project.settings.duration;
      const elapsed = (now - startPerf) / 1000;
      const expected = startTime + elapsed;
      // Scrub while playing: the store time jumped away from our clock.
      if (Math.abs(st.time - expected) > 0.12) {
        startPerf = now;
        startTime = st.time >= duration - 0.01 ? 0 : st.time;
        startAudio(startTime);
      }
      let t = startTime + (now - startPerf) / 1000;
      if (t >= duration) {
        if (st.loop) {
          startPerf = now;
          startTime = 0;
          st.setTime(0);
          startAudio(0);
          raf = requestAnimationFrame(tick);
          return;
        }
        st.setTime(duration);
        st.setPlaying(false);
        return;
      }
      st.setTime(t);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      audioEngine.stop();
    };
  }, [playing]);
}

/* ------------------------------------------------------------------ */
/* Autosave                                                            */
/* ------------------------------------------------------------------ */

/**
 * Debounced autosave to IndexedDB whenever the project changes.
 * Also flushes right away when the app goes to the background or closes, so
 * progress survives Android closing the app.
 */
export function useAutosave(booted: boolean): void {
  const project = useStore((s) => s.project);
  const timerRef = useRef<number | null>(null);
  const pendingRef = useRef(false);
  const savingRef = useRef(false);

  const flush = useCallback(async () => {
    if (savingRef.current) return;
    savingRef.current = true;
    try {
      while (pendingRef.current) {
        pendingRef.current = false;
        useStore.getState().setSaveStatus('saving');
        const ok = await saveAutosave(useStore.getState().project);
        if (ok) useStore.getState().setSaveStatus('saved', Date.now());
        else {
          useStore.getState().setSaveStatus('error');
          break;
        }
      }
    } finally {
      savingRef.current = false;
    }
  }, []);

  useEffect(() => {
    if (!booted) return;
    pendingRef.current = true;
    useStore.getState().setSaveStatus('dirty');
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      void flush();
    }, 500);
  }, [project, booted, flush]);

  useEffect(() => {
    if (!booted) return;
    const saveNow = () => {
      if (pendingRef.current) void flush();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') saveNow();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', saveNow);
    window.addEventListener('blur', saveNow);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', saveNow);
      window.removeEventListener('blur', saveNow);
      saveNow();
    };
  }, [booted, flush]);
}

/* ------------------------------------------------------------------ */
/* Layout persistence                                                  */
/* ------------------------------------------------------------------ */

const LAYOUT_FIELDS = [
  'leftDock',
  'rightDock',
  'leftActive',
  'rightActive',
  'leftCollapsed',
  'rightCollapsed',
  'timelineCollapsed',
  'leftWidth',
  'rightWidth',
  'timelineHeight',
  'viewMode',
] as const;

export function useLayoutPersistence(booted: boolean): void {
  const leftDock = useStore((s) => s.leftDock);
  const rightDock = useStore((s) => s.rightDock);
  const leftActive = useStore((s) => s.leftActive);
  const rightActive = useStore((s) => s.rightActive);
  const leftCollapsed = useStore((s) => s.leftCollapsed);
  const rightCollapsed = useStore((s) => s.rightCollapsed);
  const timelineCollapsed = useStore((s) => s.timelineCollapsed);
  const leftWidth = useStore((s) => s.leftWidth);
  const rightWidth = useStore((s) => s.rightWidth);
  const timelineHeight = useStore((s) => s.timelineHeight);
  const viewMode = useStore((s) => s.viewMode);

  useEffect(() => {
    if (!booted) return;
    const id = window.setTimeout(() => {
      const st = useStore.getState();
      const out: Record<string, unknown> = {};
      for (const f of LAYOUT_FIELDS) out[f] = st[f];
      saveLayout(out);
    }, 250);
    return () => window.clearTimeout(id);
  }, [booted, leftDock, rightDock, leftActive, rightActive, leftCollapsed, rightCollapsed, timelineCollapsed, leftWidth, rightWidth, timelineHeight, viewMode]);
}

export function applySavedLayout(raw: Record<string, unknown> | null): void {
  if (!raw) return;
  const validPanels: DockPanel[] = ['layers', 'assets', 'properties'];
  const patch: Record<string, unknown> = {};
  const readPanels = (v: unknown): DockPanel[] | null => {
    if (!Array.isArray(v)) return null;
    const arr = v.filter((p): p is DockPanel => validPanels.includes(p as DockPanel));
    return arr.length === v.length ? arr : null;
  };
  const ld = readPanels(raw.leftDock);
  const rd = readPanels(raw.rightDock);
  if (ld && rd && new Set([...ld, ...rd]).size === 3) {
    patch.leftDock = ld;
    patch.rightDock = rd;
  }
  const pickPanel = (v: unknown, dock: DockPanel[] | null | undefined): DockPanel | null => {
    if (typeof v !== 'string') return null;
    const source = dock ?? (patch.leftDock as DockPanel[] | undefined) ?? useStore.getState().leftDock;
    return validPanels.includes(v as DockPanel) && source.includes(v as DockPanel) ? (v as DockPanel) : null;
  };
  if (ld) patch.leftActive = pickPanel(raw.leftActive, ld) ?? ld[0] ?? null;
  if (rd) patch.rightActive = pickPanel(raw.rightActive, rd) ?? rd[0] ?? null;
  for (const key of ['leftCollapsed', 'rightCollapsed', 'timelineCollapsed'] as const) {
    if (typeof raw[key] === 'boolean') patch[key] = raw[key];
  }
  if (typeof raw.leftWidth === 'number') patch.leftWidth = clamp(Math.round(raw.leftWidth), 220, 440);
  if (typeof raw.rightWidth === 'number') patch.rightWidth = clamp(Math.round(raw.rightWidth), 220, 440);
  if (typeof raw.timelineHeight === 'number') patch.timelineHeight = clamp(Math.round(raw.timelineHeight), 170, 520);
  if (raw.viewMode === 'art' || raw.viewMode === 'rig' || raw.viewMode === 'split') patch.viewMode = raw.viewMode;
  useStore.setState(patch);
}

/* ------------------------------------------------------------------ */
/* Keyboard shortcuts                                                  */
/* ------------------------------------------------------------------ */

function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || !el.tagName) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable === true;
}

const TAB_KEYS: Record<string, TabId> = {
  '1': 'animate',
  '2': 'rig',
  '3': 'audio',
  '4': 'backgrounds',
  '5': 'draw',
  '6': 'futures',
};

export function useKeyboardShortcuts(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const st = useStore.getState();
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      // Dialogs handle their own Escape and capture other keys.
      if (st.modal) return;

      if (e.key === 'Escape') {
        if (st.mobileSheet) {
          st.setMobileSheet(null);
          e.preventDefault();
        }
        return;
      }

      if (mod) {
        // File shortcuts work even while typing.
        if (key === 's') {
          e.preventDefault();
          void saveProjectWithFeedback();
          return;
        }
        if (key === 'o') {
          e.preventDefault();
          void openProjectWithFeedback();
          return;
        }
        if (key === 'e') {
          e.preventDefault();
          st.openModal('export');
          return;
        }
        if (isTypingTarget(e.target)) return;
        if (key === 'z') {
          e.preventDefault();
          if (e.shiftKey) st.redo();
          else st.undo();
          return;
        }
        if (key === 'y') {
          e.preventDefault();
          st.redo();
          return;
        }
        if (key === 'c') {
          if (st.selectedKeys.length > 0) {
            e.preventDefault();
            st.copySelectedKeys();
          }
          return;
        }
        if (key === 'v') {
          e.preventDefault();
          st.pasteKeysAtPlayhead();
          return;
        }
        return;
      }

      if (e.altKey) return;
      if (isTypingTarget(e.target)) return;

      const allowRepeat = e.key === 'ArrowLeft' || e.key === 'ArrowRight';
      if (e.repeat && !allowRepeat) return;

      const fps = Math.max(1, st.project.settings.fps || 24);
      const duration = st.project.settings.duration;

      if (e.key === ' ' || e.code === 'Space') {
        // Keep Space working as "click" when a button or link has keyboard focus.
        const el = e.target as HTMLElement | null;
        if (el && el.closest && el.closest('button, a, [role="button"], [role="switch"]')) return;
        e.preventDefault();
        st.togglePlay();
        return;
      }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        if (st.playing) st.setPlaying(false);
        const cur = useStore.getState().time;
        const frame = Math.round(cur * fps) + (e.key === 'ArrowRight' ? 1 : -1);
        st.setTime(clamp(frame / fps, 0, duration));
        return;
      }
      if (e.key === 'Home') {
        e.preventDefault();
        if (st.playing) st.setPlaying(false);
        st.setTime(0);
        return;
      }
      if (e.key === 'End') {
        e.preventDefault();
        if (st.playing) st.setPlaying(false);
        st.setTime(duration);
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (st.selectedKeys.length > 0) {
          e.preventDefault();
          st.deleteKeys(st.selectedKeys);
        }
        return;
      }
      if (key === 'k') {
        const ch = st.project.characters.find((c) => c.id === st.project.activeCharacterId) ?? st.project.characters[0];
        const rig = ch?.bodies.find((b) => b.id === ch.activeBodyId) ?? ch?.bodies[0];
        if (ch && rig && st.selectedPartId && rig.parts.some((p) => p.id === st.selectedPartId)) {
          e.preventDefault();
          if (st.tab !== 'animate') st.setTab('animate');
          st.addKeyForPart(ch.id, st.selectedPartId);
        }
        return;
      }
      if (key === 'm') {
        e.preventDefault();
        st.addMarkerAtPlayhead();
        return;
      }
      if (key === 'g') {
        e.preventDefault();
        st.toggleBeatSnap();
        return;
      }
      if (key === 'v') {
        if (st.tab === 'animate' || st.tab === 'rig') {
          e.preventDefault();
          st.setViewMode(st.viewMode === 'art' ? 'rig' : st.viewMode === 'rig' ? 'split' : 'art');
        }
        return;
      }
      if (TAB_KEYS[key]) {
        e.preventDefault();
        st.setTab(TAB_KEYS[key]);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

/** Pause playback when the window loses focus or is hidden (keeps audio from drifting). */
export function useFocusPause(): void {
  useEffect(() => {
    const onVis = () => {
      if (document.hidden && useStore.getState().playing) useStore.getState().setPlaying(false);
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);
}
