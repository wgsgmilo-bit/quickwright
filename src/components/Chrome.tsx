import { useEffect, useRef, useState } from 'react';
import { Icon, type IconName } from './Icon';
import { Logo, LogoMark } from './Logo';
import { useStore, type DockPanel, type TabId } from '../store';
import { openProjectWithFeedback, saveProjectWithFeedback } from '../lib/projectActions';

export const CREATOR_CREDIT = 'Created by Milo (WGSGSBit)';
export const CREATOR_GITHUB = 'wgsgmilo-bit';
export const APP_VERSION = '1.0.0';
export const REPO_URL = `https://github.com/${CREATOR_GITHUB}/quickwright`;

const TABS: { id: TabId; label: string; icon: IconName; soon?: boolean }[] = [
  { id: 'animate', label: 'Animate', icon: 'motion' },
  { id: 'rig', label: 'Rig', icon: 'rig' },
  { id: 'audio', label: 'Audio', icon: 'waveform' },
  { id: 'backgrounds', label: 'Backgrounds', icon: 'image' },
  { id: 'draw', label: 'Draw', icon: 'brush', soon: true },
  { id: 'futures', label: '2.5D', icon: 'cube', soon: true },
];

const TAB_LABELS: Record<TabId, string> = {
  animate: 'Animate',
  rig: 'Rig',
  audio: 'Audio',
  backgrounds: 'Backgrounds',
  draw: 'Draw',
  futures: '2.5D',
};

/* ------------------------------------------------------------------ */
/* Splash screen                                                       */
/* ------------------------------------------------------------------ */

export function Splash({ hiding }: { hiding: boolean }) {
  return (
    <div className={`splash ${hiding ? 'is-hiding' : ''}`} aria-label="Quickwright splash screen">
      <div className="splash__aurora" aria-hidden="true" />
      <div className="splash__grid" aria-hidden="true" />
      <div className="splash__content">
        <div className="splash__mark">
          <span className="splash__orbit splash__orbit--one" aria-hidden="true" />
          <span className="splash__orbit splash__orbit--two" aria-hidden="true" />
          <LogoMark size={104} />
        </div>
        <h1 className="splash__title">
          Quick<span>wright</span>
        </h1>
        <p className="splash__tagline">
          Bring your characters to life<span className="splash__tagline-dot">.</span>
        </p>
        <p className="splash__desc">Rig-based 2D animation studio for desktop and Android</p>
        <div className="splash__loader" aria-hidden="true">
          <span />
        </div>
        <p className="splash__credit">{CREATOR_CREDIT}</p>
        <p className="splash__meta">
          v{APP_VERSION} · MIT License · Open source
        </p>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Project name input                                                  */
/* ------------------------------------------------------------------ */

function ProjectName() {
  const projectId = useStore((s) => s.project.id);
  const name = useStore((s) => s.project.name);
  const [draft, setDraft] = useState(name);
  const focusedRef = useRef(false);

  useEffect(() => {
    if (!focusedRef.current) setDraft(name);
  }, [name, projectId]);

  const commit = () => {
    focusedRef.current = false;
    const next = draft.trim();
    if (next && next !== name) useStore.getState().renameProject(next);
    else setDraft(name);
  };

  return (
    <input
      className="project-name"
      value={draft}
      aria-label="Project name"
      title="Project name — click to rename"
      spellCheck={false}
      onFocus={() => {
        focusedRef.current = true;
      }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur();
        if (e.key === 'Escape') {
          setDraft(name);
          (e.currentTarget as HTMLInputElement).blur();
        }
      }}
    />
  );
}

/* ------------------------------------------------------------------ */
/* Top bar                                                             */
/* ------------------------------------------------------------------ */

export function TopBar() {
  const history = useStore((s) => s.history);
  const saveStatus = useStore((s) => s.saveStatus);
  const lastSavedAt = useStore((s) => s.lastSavedAt);
  const projectName = useStore((s) => s.project.name);
  const undo = useStore((s) => s.undo);
  const redo = useStore((s) => s.redo);
  const openModal = useStore((s) => s.openModal);
  const [menuOpen, setMenuOpen] = useState(false);

  const doNew = () => {
    setMenuOpen(false);
    openModal('new');
  };

  const doOpen = async () => {
    setMenuOpen(false);
    await openProjectWithFeedback();
  };

  const doSave = async () => {
    setMenuOpen(false);
    await saveProjectWithFeedback();
  };

  const canUndo = history.past.length > 0;
  const canRedo = history.future.length > 0;
  const undoLabel = canUndo ? history.labels[history.labels.length - 1] : '';

  const statusText =
    saveStatus === 'saved'
      ? 'Autosaved'
      : saveStatus === 'saving'
        ? 'Saving…'
        : saveStatus === 'dirty'
          ? 'Unsaved changes'
          : 'Autosave failed';
  const statusTitle =
    saveStatus === 'saved' && lastSavedAt
      ? `Autosaved locally at ${new Date(lastSavedAt).toLocaleTimeString()} — use Save for a .qwr file`
      : 'Quickwright autosaves to this device while you work';

  return (
    <header className="topbar">
      <div className="topbar__brand">
        <Logo compact size={34} />
        <div className="topbar__project">
          <ProjectName />
          <span className="topbar__sub">{CREATOR_CREDIT}</span>
        </div>
      </div>

      <div className="topbar__file topbar__desktop-actions">
        <button type="button" className="btn btn--ghost btn--sm" onClick={doNew} title="New project">
          <Icon name="plus" size={15} />
          <span className="hide-md">New</span>
        </button>
        <button type="button" className="btn btn--ghost btn--sm" onClick={doOpen} title="Open a .qwr project file (Ctrl/Cmd+O)">
          <Icon name="folder" size={15} />
          <span className="hide-md">Open</span>
        </button>
        <button type="button" className="btn btn--ghost btn--sm" onClick={doSave} title="Save project as a .qwr file (Ctrl/Cmd+S)">
          <Icon name="save" size={15} />
          <span className="hide-md">Save</span>
        </button>
        <span className={`save-pill save-pill--${saveStatus}`} title={statusTitle}>
          <span className="dot" />
          <span className="save-pill__text">{statusText}</span>
        </span>
      </div>

      <div className="topbar__actions">
        <div className="history-group topbar__desktop-actions">
          <button type="button" className="icon-btn icon-btn--sm" disabled={!canUndo} onClick={undo} title={canUndo ? `Undo: ${undoLabel} (Ctrl/Cmd+Z)` : 'Nothing to undo'}>
            <Icon name="undo" size={16} />
          </button>
          <button type="button" className="icon-btn icon-btn--sm" disabled={!canRedo} onClick={redo} title={canRedo ? `Redo (Ctrl/Cmd+Shift+Z)` : 'Nothing to redo'}>
            <Icon name="redo" size={16} />
          </button>
        </div>
        <div className="topbar__utility topbar__desktop-actions">
          <button type="button" className="icon-btn icon-btn--sm" title="Rig library" onClick={() => openModal('rigLibrary')}>
            <Icon name="assets" size={16} />
          </button>
          <button type="button" className="icon-btn icon-btn--sm" title="Tutorial" onClick={() => openModal('tutorial')}>
            <Icon name="book" size={16} />
          </button>
          <button type="button" className="icon-btn icon-btn--sm" title="Keyboard shortcuts" onClick={() => openModal('shortcuts')}>
            <Icon name="keyboard" size={16} />
          </button>
          <button type="button" className="icon-btn icon-btn--sm" title="About Quickwright" onClick={() => openModal('about')}>
            <Icon name="info" size={16} />
          </button>
        </div>
        <button type="button" className="btn btn--primary btn--sm topbar__export" onClick={() => openModal('export')} title="Export PNG sequence, GIF or video (Ctrl/Cmd+E)">
          <Icon name="export" size={15} />
          <span>Export</span>
        </button>
        <button
          type="button"
          className="icon-btn topbar__more-btn"
          title="More"
          aria-label="More actions"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((v) => !v)}
        >
          <Icon name="more" size={19} />
        </button>
      </div>

      {menuOpen && (
        <>
          <div className="menu-backdrop" onClick={() => setMenuOpen(false)} />
          <div className="menu-pop glass" role="menu">
            <div className="menu-pop__label">{projectName}</div>
            <button type="button" role="menuitem" onClick={doNew}><Icon name="plus" size={15} /> New project</button>
            <button type="button" role="menuitem" onClick={doOpen}><Icon name="folder" size={15} /> Open project…</button>
            <button type="button" role="menuitem" onClick={doSave}><Icon name="save" size={15} /> Save .qwr file</button>
            <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); openModal('export'); }}><Icon name="export" size={15} /> Export…</button>
            <span className="menu-pop__sep" />
            <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); openModal('rigLibrary'); }}><Icon name="assets" size={15} /> Rig library</button>
            <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); openModal('tutorial'); }}><Icon name="book" size={15} /> Tutorial</button>
            <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); openModal('shortcuts'); }}><Icon name="keyboard" size={15} /> Keyboard shortcuts</button>
            <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); openModal('about'); }}><Icon name="info" size={15} /> About Quickwright</button>
            <span className="menu-pop__sep" />
            <button type="button" role="menuitem" disabled={!canUndo} onClick={() => { setMenuOpen(false); undo(); }}><Icon name="undo" size={15} /> Undo</button>
            <button type="button" role="menuitem" disabled={!canRedo} onClick={() => { setMenuOpen(false); redo(); }}><Icon name="redo" size={15} /> Redo</button>
          </div>
        </>
      )}
    </header>
  );
}

/* ------------------------------------------------------------------ */
/* Tab navigation                                                      */
/* ------------------------------------------------------------------ */

export function TabBar() {
  const tab = useStore((s) => s.tab);
  const setTab = useStore((s) => s.setTab);
  return (
    <nav className="tabbar" aria-label="Workspaces">
      <div className="tabbar__inner">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`tabbar__tab tabbar__tab--${t.id} ${tab === t.id ? 'is-active' : ''}`}
            aria-current={tab === t.id ? 'page' : undefined}
            onClick={() => setTab(t.id)}
          >
            <Icon name={t.icon} size={16} />
            <span>{t.label}</span>
            {t.soon ? <em className="tabbar__soon">Soon</em> : null}
          </button>
        ))}
      </div>
      <div className="tabbar__spacer" />
      <div className="tabbar__meta">
        <Icon name="sparkles" size={13} />
        <span>Rig it. Key it. Bring it to life.</span>
      </div>
    </nav>
  );
}

export function MobileTabStrip() {
  const tab = useStore((s) => s.tab);
  const setTab = useStore((s) => s.setTab);
  return (
    <nav className="mobile-tabs" aria-label="Workspaces">
      {TABS.map((t) => (
        <button
          key={t.id}
          type="button"
          className={`mobile-tabs__tab ${tab === t.id ? 'is-active' : ''}`}
          aria-current={tab === t.id ? 'page' : undefined}
          onClick={() => setTab(t.id)}
        >
          <Icon name={t.icon} size={16} />
          <span>{t.label}</span>
          {t.soon ? <em>Soon</em> : null}
        </button>
      ))}
    </nav>
  );
}

/* ------------------------------------------------------------------ */
/* Mobile dock bar                                                     */
/* ------------------------------------------------------------------ */

const DOCK_BUTTONS: { id: DockPanel; label: string; icon: IconName }[] = [
  { id: 'layers', label: 'Layers', icon: 'layers' },
  { id: 'assets', label: 'Assets', icon: 'assets' },
  { id: 'properties', label: 'Edit', icon: 'sliders' },
];

export function MobileDockBar() {
  const tab = useStore((s) => s.tab);
  const sheet = useStore((s) => s.mobileSheet);
  const setSheet = useStore((s) => s.setMobileSheet);
  const timelineCollapsed = useStore((s) => s.timelineCollapsed);
  const setTimelineCollapsed = useStore((s) => s.setTimelineCollapsed);
  const playing = useStore((s) => s.playing);
  const togglePlay = useStore((s) => s.togglePlay);

  if (tab === 'draw' || tab === 'futures' || tab === 'audio') return null;

  return (
    <nav className="mobile-dockbar" aria-label="Panels">
      <button
        type="button"
        className={`mobile-dockbar__btn ${sheet === null && !timelineCollapsed ? 'is-primary' : ''}`}
        onClick={() => {
          setSheet(null);
          if (timelineCollapsed) setTimelineCollapsed(false);
        }}
        title="Stage"
      >
        <Icon name={playing ? 'pause' : 'play'} size={20} />
        <span>Stage</span>
      </button>
      {DOCK_BUTTONS.map((b) => (
        <button
          key={b.id}
          type="button"
          className={`mobile-dockbar__btn ${sheet === b.id ? 'is-active' : ''}`}
          onClick={() => setSheet(sheet === b.id ? null : b.id)}
          aria-pressed={sheet === b.id}
        >
          <Icon name={b.icon} size={19} />
          <span>{b.label}</span>
        </button>
      ))}
      <button
        type="button"
        className={`mobile-dockbar__btn ${!timelineCollapsed ? 'is-active' : ''}`}
        onClick={() => {
          setSheet(null);
          setTimelineCollapsed(!timelineCollapsed);
        }}
        aria-pressed={!timelineCollapsed}
      >
        <Icon name="film" size={19} />
        <span>Timeline</span>
      </button>
      <button type="button" className="mobile-dockbar__play" onClick={togglePlay} title={playing ? 'Pause' : 'Play'}>
        <Icon name={playing ? 'pause' : 'play'} size={19} />
      </button>
    </nav>
  );
}

/* ------------------------------------------------------------------ */
/* Coming soon screens                                                 */
/* ------------------------------------------------------------------ */

const COMING: Record<
  'draw' | 'futures',
  { kicker: string; title: string; highlight: string; text: string; icon: IconName; features: { icon: IconName; title: string; text: string }[] }
> = {
  draw: {
    kicker: 'Roadmap · Coming soon',
    title: 'Frame-by-frame drawing is',
    highlight: 'on the workbench',
    text: 'Quickwright is rig-first today. The Draw tab will add hand-drawn cels on top of your rigs, with the same timeline, audio and export pipeline — no extra tools needed.',
    icon: 'brush',
    features: [
      { icon: 'brush', title: 'Brush engine', text: 'Pressure-sensitive inking, smoothing, eraser and shape helpers built for touch and stylus.' },
      { icon: 'film', title: 'Onion skin & cels', text: 'Frame-by-frame layers with onion skinning, held frames and cel swapping.' },
      { icon: 'layers', title: 'Rig + draw hybrid', text: 'Draw corrections over a posed rig, then keep animating with keyframes and IK.' },
    ],
  },
  futures: {
    kicker: 'Roadmap · Coming soon',
    title: '2.5D depth is',
    highlight: 'taking shape',
    text: 'Right now your backgrounds already support parallax and camera pan/zoom keys. The 2.5D tab will turn flat layers into a depth-rich stage while keeping the fast rig workflow you use today.',
    icon: 'cube',
    features: [
      { icon: 'layers', title: 'Depth layers', text: 'Place parts and backgrounds at real depth with perspective and orbit-style camera moves.' },
      { icon: 'camera', title: 'Camera paths', text: 'Dolly, truck and crane moves with depth of field and motion blur.' },
      { icon: 'sparkles', title: 'Light & shadow', text: 'Dynamic 2D lights, rim glow and drop shadows driven by keyframes.' },
    ],
  },
};

export function ComingSoon({ kind }: { kind: 'draw' | 'futures' }) {
  const c = COMING[kind];
  const setTab = useStore((s) => s.setTab);
  return (
    <section className={`coming coming--${kind}`} aria-label={`${kind === 'draw' ? 'Draw' : '2.5D'} — coming soon`}>
      <div className="coming__bg" aria-hidden="true">
        <span className="coming__orb coming__orb--a" />
        <span className="coming__orb coming__orb--b" />
        <span className="coming__ring coming__ring--a" />
        <span className="coming__ring coming__ring--b" />
      </div>
      <div className="coming__inner">
        <span className="coming__kicker">
          <Icon name="sparkles" size={14} /> {c.kicker}
        </span>
        <div className="coming__hero">
          <span className="coming__icon">
            <Icon name={c.icon} size={44} />
          </span>
          <h2 className="coming__title">
            {c.title} <span>{c.highlight}</span>
          </h2>
          <p className="coming__text">{c.text}</p>
        </div>
        <div className="coming__features">
          {c.features.map((f) => (
            <div className="coming__feature glass" key={f.title}>
              <span className="coming__feature-icon">
                <Icon name={f.icon} size={20} />
              </span>
              <div>
                <strong>{f.title}</strong>
                <p>{f.text}</p>
              </div>
            </div>
          ))}
        </div>
        <div className="coming__cta">
          <button type="button" className="btn btn--primary btn--md" onClick={() => setTab('animate')}>
            <Icon name="motion" size={16} /> Back to Animate
          </button>
          <button type="button" className="btn btn--glass btn--md" onClick={() => setTab(kind === 'draw' ? 'rig' : 'backgrounds')}>
            <Icon name={kind === 'draw' ? 'rig' : 'image'} size={16} /> {kind === 'draw' ? 'Open Rig tab' : 'Try parallax backgrounds'}
          </button>
        </div>
        <p className="coming__note">
          <Icon name="info" size={13} /> This tab is intentionally not built yet. Rigging, animation, audio, backgrounds and export are fully usable today.
        </p>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Toasts                                                              */
/* ------------------------------------------------------------------ */

export function ToastHost() {
  const toasts = useStore((s) => s.toasts);
  const dismiss = useStore((s) => s.dismissToast);
  return (
    <div className="toast-host" aria-live="polite" aria-atomic="false">
      {toasts.map((t) => (
        <div className={`toast glass toast--${t.kind}`} key={t.id} role="status">
          <span className="toast__icon">
            <Icon name={t.kind === 'success' ? 'check' : t.kind === 'error' ? 'info' : 'sparkles'} size={15} />
          </span>
          <span className="toast__msg">{t.message}</span>
          <button type="button" className="icon-btn icon-btn--xs toast__close" aria-label="Dismiss notification" onClick={() => dismiss(t.id)}>
            <Icon name="close" size={13} />
          </button>
        </div>
      ))}
    </div>
  );
}

export { TAB_LABELS, TABS };
