import { useEffect, useState } from 'react';
import {
  ComingSoon,
  MobileDockBar,
  MobileTabStrip,
  Splash,
  TabBar,
  ToastHost,
  TopBar,
} from './components/Chrome';
import { StagePanel } from './components/StagePanel';
import { Timeline } from './components/Timeline';
import { AudioWorkspace } from './components/AudioWorkspace';
import { DockColumn } from './components/Panels';
import { MobileSheet } from './components/MobileSheet';
import { ModalHost } from './components/Modals';
import { useStore } from './store';
import {
  applySavedLayout,
  useAutosave,
  useFocusPause,
  useKeyboardShortcuts,
  useLayoutPersistence,
  usePlayback,
} from './hooks/useAppHooks';
import { buildStarterProject } from './lib/templates';
import { normalizeProject } from './lib/fileio';
import { preloadImages } from './lib/imageCache';
import { hasSeenTutorial, loadAutosave, loadLayout, loadRigLibrary } from './lib/storage';
import type { Project, RigLibraryEntry } from './lib/types';

const SPLASH_MIN_MS = 1250;
const SPLASH_FADE_MS = 560;

export default function App() {
  const [booted, setBooted] = useState(false);
  const [showSplash, setShowSplash] = useState(true);
  const [splashHiding, setSplashHiding] = useState(false);

  const tab = useStore((s) => s.tab);
  const timelineCollapsed = useStore((s) => s.timelineCollapsed);
  const timelineHeight = useStore((s) => s.timelineHeight);

  /* ------------------------------ boot ------------------------------ */
  useEffect(() => {
    let cancelled = false;
    let splashTimer = 0;
    (async () => {
      const startedAt = performance.now();
      let restored: Project | null = null;
      try {
        const raw = await loadAutosave();
        if (raw) restored = normalizeProject(raw);
      } catch (err) {
        console.warn('[boot] Could not restore autosave; loading the demo studio instead.', err);
      }
      let library: RigLibraryEntry[] = [];
      try {
        library = await loadRigLibrary();
      } catch {
        library = [];
      }
      const layout = loadLayout();
      const wait = SPLASH_MIN_MS - (performance.now() - startedAt);
      if (wait > 0) await new Promise<void>((resolve) => window.setTimeout(resolve, wait));
      if (cancelled) return;

      const st = useStore.getState();
      const project = restored ?? buildStarterProject();
      st.replaceProject(project);
      applySavedLayout(layout);
      useStore.getState().setLibrary(library);
      useStore.getState().setSaveStatus('saved', Date.now());
      void preloadImages(project.images).catch(() => undefined);

      setBooted(true);
      setSplashHiding(true);
      splashTimer = window.setTimeout(() => {
        if (!cancelled) setShowSplash(false);
      }, SPLASH_FADE_MS);

      if (!hasSeenTutorial()) {
        useStore.getState().openModal('tutorial');
      }
    })();
    return () => {
      cancelled = true;
      window.clearTimeout(splashTimer);
    };
  }, []);

  /* ------------------------------ runtime hooks ------------------------------ */
  usePlayback();
  useAutosave(booted);
  useLayoutPersistence(booted);
  useKeyboardShortcuts();
  useFocusPause();

  const isStudio = tab === 'animate' || tab === 'rig' || tab === 'backgrounds';
  const isAudio = tab === 'audio';
  const isComingSoon = tab === 'draw' || tab === 'futures';
  const showTimeline = booted && !isComingSoon;

  return (
    <div className={`app ${booted ? 'is-ready' : ''}`}>
      {booted && (
        <>
          <TopBar />
          <TabBar />
          <MobileTabStrip />

          <div className={`app__body ${isComingSoon ? 'app__body--coming' : ''}`}>
            {isComingSoon ? (
              <ComingSoon kind={tab === 'draw' ? 'draw' : 'futures'} />
            ) : (
              <div className={`workspace ${isAudio ? 'workspace--audio' : ''}`}>
                {!isAudio && (
                  <div className="workspace__docks workspace__docks--left">
                    <DockColumn side="left" />
                  </div>
                )}

                <main className="workspace__center">
                  {isAudio ? <AudioWorkspace /> : <StagePanel />}
                  {showTimeline && (
                    <div
                      className={`timeline-wrap ${timelineCollapsed ? 'is-collapsed' : ''}`}
                      style={
                        timelineCollapsed
                          ? undefined
                          : ({ ['--tl-h' as string]: `${timelineHeight}px` } as React.CSSProperties)
                      }
                    >
                      <Timeline />
                    </div>
                  )}
                </main>

                {!isAudio && (
                  <div className="workspace__docks workspace__docks--right">
                    <DockColumn side="right" />
                  </div>
                )}
              </div>
            )}
          </div>

          <MobileDockBar />
          <MobileSheet />
          <ModalHost />
          <ToastHost />
        </>
      )}

      {showSplash && <Splash hiding={splashHiding} />}
    </div>
  );
}
