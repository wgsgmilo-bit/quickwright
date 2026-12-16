import { useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { Icon, type IconName } from './Icon';
import {
  BackgroundInspector,
  ChainInspector,
  CharacterInspector,
  Field,
  KeyInspector,
  PartInspector,
} from './Inspectors';
import { getActiveCharacter, getDisplayedRig, useStore, type DockPanel } from '../store';
import { pickFiles } from '../lib/fileio';
import { IMAGE_ACCEPT, createImageAssetFromFile } from '../lib/imageCache';
import { BODY_TYPE_INFO, PART_ROLE_LABELS, type PartRole, type Rig, type RigPart } from '../lib/types';

const PANEL_META: Record<DockPanel, { label: string; icon: IconName }> = {
  layers: { label: 'Layers', icon: 'layers' },
  assets: { label: 'Assets', icon: 'assets' },
  properties: { label: 'Properties', icon: 'sliders' },
};

const ROLE_DOT: Record<PartRole, string> = {
  head: '#7dd3fc',
  torso: '#a78bfa',
  upperArmL: '#34d399',
  lowerArmL: '#34d399',
  handL: '#f472b6',
  upperArmR: '#34d399',
  lowerArmR: '#34d399',
  handR: '#f472b6',
  upperLegL: '#fbbf24',
  lowerLegL: '#fbbf24',
  footL: '#fb923c',
  upperLegR: '#fbbf24',
  lowerLegR: '#fbbf24',
  footR: '#fb923c',
  extra: '#94a3b8',
};

function normalizePartKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** Find an empty part whose name or role matches a file name, for example "head.png" or "upper arm r.png". */
function findPartForFile(rig: Rig | undefined, fileName: string): RigPart | undefined {
  if (!rig) return undefined;
  const base = normalizePartKey(fileName.replace(/\.[^.]+$/, ''));
  if (!base) return undefined;
  return rig.parts.find((p) => {
    if (p.imageId) return false;
    return [p.name, PART_ROLE_LABELS[p.role], p.role].some((name) => normalizePartKey(name) === base);
  });
}

/* ------------------------------------------------------------------ */
/* Panel shell                                                         */
/* ------------------------------------------------------------------ */

export function PanelShell({
  title,
  icon,
  side,
  actions,
  children,
  padded = true,
  sub,
  panel,
}: {
  title: string;
  icon: IconName;
  side?: 'left' | 'right';
  actions?: ReactNode;
  children: ReactNode;
  padded?: boolean;
  sub?: string;
  panel?: DockPanel;
}) {
  const moveDockPanel = useStore((s) => s.moveDockPanel);
  const moveTo: 'left' | 'right' = side === 'left' ? 'right' : 'left';
  const panelId: DockPanel = panel ?? (title.toLowerCase() === 'assets' ? 'assets' : title.toLowerCase() === 'layers' || title.toLowerCase() === 'backgrounds' ? 'layers' : 'properties');
  return (
    <div className="panel">
      <div className="panel__head">
        <span className="panel__title">
          <Icon name={icon} size={15} />
          {title}
          {sub ? <span className="panel__sub">{sub}</span> : null}
        </span>
        <div className="panel__actions">
          {actions}
          {side ? (
            <button
              type="button"
              className="icon-btn icon-btn--xs panel__move"
              title={`Move panel to the ${moveTo} dock`}
              onClick={() => moveDockPanel(panelId, moveTo)}
            >
              <Icon name={moveTo === 'left' ? 'panelLeft' : 'panelRight'} size={14} />
            </button>
          ) : null}
        </div>
      </div>
      <div className={`panel__scroll ${padded ? 'panel__scroll--padded' : ''}`}>{children}</div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Dock column                                                         */
/* ------------------------------------------------------------------ */

export function DockColumn({ side }: { side: 'left' | 'right' }) {
  const dock = useStore((s) => (side === 'left' ? s.leftDock : s.rightDock));
  const activeRaw = useStore((s) => (side === 'left' ? s.leftActive : s.rightActive));
  const collapsed = useStore((s) => (side === 'left' ? s.leftCollapsed : s.rightCollapsed));
  const width = useStore((s) => (side === 'left' ? s.leftWidth : s.rightWidth));
  const activate = useStore((s) => s.activateDockPanel);
  const toggleCollapsed = useStore((s) => s.toggleDockCollapsed);
  const setDockWidth = useStore((s) => s.setDockWidth);
  const dragRef = useRef<{ pointerId: number; startX: number; startW: number } | null>(null);

  const active = activeRaw && dock.includes(activeRaw) ? activeRaw : dock[0];

  const onResizeDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    dragRef.current = { pointerId: e.pointerId, startX: e.clientX, startW: width };
  };
  const onResizeMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const dx = e.clientX - d.startX;
    setDockWidth(side, side === 'left' ? d.startW + dx : d.startW - dx);
  };
  const onResizeUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId !== e.pointerId) return;
    dragRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  };

  if (collapsed) {
    return (
      <aside className={`dock dock--${side} dock--collapsed`} aria-label={`${side} dock`}>
        <button
          type="button"
          className="dock-rail__btn"
          title={`Expand ${side} dock`}
          onClick={() => toggleCollapsed(side)}
        >
          <Icon name={side === 'left' ? 'chevronRight' : 'chevronLeft'} size={17} />
        </button>
        {dock.map((p) => (
          <button
            key={p}
            type="button"
            className={`dock-rail__btn ${active === p ? 'is-active' : ''}`}
            title={PANEL_META[p].label}
            onClick={() => {
              activate(side, p);
            }}
          >
            <Icon name={PANEL_META[p].icon} size={17} />
          </button>
        ))}
      </aside>
    );
  }

  return (
    <aside className={`dock dock--${side}`} style={{ width }} aria-label={`${side} dock`}>
      <div className="dock__tabs" role="tablist">
        {dock.map((p) => (
          <button
            key={p}
            type="button"
            role="tab"
            aria-selected={active === p}
            className={`dock__tab ${active === p ? 'is-active' : ''}`}
            onClick={() => activate(side, p)}
          >
            <Icon name={PANEL_META[p].icon} size={15} />
            <span>{PANEL_META[p].label}</span>
          </button>
        ))}
        <span className="tl-spacer" />
        <button
          type="button"
          className="icon-btn icon-btn--xs dock__collapse"
          title={`Collapse ${side} dock`}
          onClick={() => toggleCollapsed(side)}
        >
          <Icon name={side === 'left' ? 'chevronLeft' : 'chevronRight'} size={16} />
        </button>
      </div>
      <div className="dock__body">
        {dock.length === 0 || !active ? (
          <div className="inspector-empty">
            <Icon name="panelLeft" size={20} />
            <strong>Empty dock</strong>
            <p>Move a panel here from the other dock&apos;s header.</p>
          </div>
        ) : active === 'layers' ? (
          <LayersPanel side={side} />
        ) : active === 'assets' ? (
          <AssetsPanel side={side} />
        ) : (
          <PropertiesPanel side={side} />
        )}
      </div>
      <div
        className="dock__resizer"
        title="Drag to resize"
        onPointerDown={onResizeDown}
        onPointerMove={onResizeMove}
        onPointerUp={onResizeUp}
        onPointerCancel={onResizeUp}
      />
    </aside>
  );
}

/* ------------------------------------------------------------------ */
/* Layers panel                                                        */
/* ------------------------------------------------------------------ */

export function LayersPanel({ side }: { side?: 'left' | 'right' }) {
  const tab = useStore((s) => s.tab);
  if (tab === 'backgrounds') return <BackgroundLayersPanel side={side} />;
  return <CharacterLayersPanel side={side} />;
}

function CharacterLayersPanel({ side }: { side?: 'left' | 'right' }) {
  const project = useStore((s) => s.project);
  const tab = useStore((s) => s.tab);
  const selectedPartId = useStore((s) => s.selectedPartId);
  const activeChar = useStore((s) => getActiveCharacter(s));
  const rig = useStore((s) => getDisplayedRig(s));
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [importingPartId, setImportingPartId] = useState<string | null>(null);

  const parts = useMemo(() => (rig ? [...rig.parts].sort((a, b) => b.z - a.z) : []), [rig]);
  const faceHost = rig?.face.parentPartId ?? null;

  const commitRename = (rigId: string) => {
    if (renameDraft.trim()) useStore.getState().renameBody(rigId, renameDraft.trim());
    setRenamingId(null);
  };

  const importForPart = async (partId: string, partName: string) => {
    setImportingPartId(partId);
    try {
      const files = await pickFiles(IMAGE_ACCEPT, false);
      if (!files[0]) return;
      const asset = await createImageAssetFromFile(files[0], partName);
      useStore.getState().assignImageToPart(partId, asset);
      useStore.getState().showToast(`Image set for ${partName}`, 'success');
    } catch (err) {
      useStore.getState().showToast(err instanceof Error ? err.message : 'Could not import that image', 'error');
    } finally {
      setImportingPartId(null);
    }
  };

  return (
    <PanelShell title="Layers" icon="layers" side={side} padded panel="layers">
      {/* Characters */}
      <div className="panel-block">
        <div className="panel-block__head">
          <span>Characters</span>
          <button type="button" className="icon-btn icon-btn--xs" title="Add character" onClick={() => useStore.getState().openModal('newCharacter')}>
            <Icon name="plus" size={14} />
          </button>
        </div>
        <div className="char-list">
          {project.characters.map((c) => {
            const active = activeChar?.id === c.id;
            return (
              <button
                key={c.id}
                type="button"
                className={`char-row ${active ? 'is-active' : ''}`}
                onClick={() => useStore.getState().setActiveCharacter(c.id)}
                title={`${c.name} — ${BODY_TYPE_INFO[c.bodyType].name}`}
              >
                <span className="char-row__avatar">{c.name.slice(0, 1).toUpperCase()}</span>
                <span className="char-row__text">
                  <strong>{c.name}</strong>
                  <em>{BODY_TYPE_INFO[c.bodyType].tagline}</em>
                </span>
                {active && <span className="char-row__now">Active</span>}
              </button>
            );
          })}
          {project.characters.length === 0 && (
            <p className="panel-empty-text">No characters yet. Add one to start rigging.</p>
          )}
        </div>
      </div>

      {activeChar && rig && (
        <>
          {/* Bodies of the active character */}
          <div className="panel-block">
            <div className="panel-block__head">
              <span>Bodies of {activeChar.name}</span>
              <span className="panel-block__actions">
                <button type="button" className="icon-btn icon-btn--xs" title="Add blank body" onClick={() => useStore.getState().addBlankBody()}>
                  <Icon name="plus" size={14} />
                </button>
                <button type="button" className="icon-btn icon-btn--xs" title="Open rig library" onClick={() => useStore.getState().openModal('rigLibrary')}>
                  <Icon name="assets" size={14} />
                </button>
              </span>
            </div>
            <div className="body-list">
              {activeChar.bodies.map((b) => {
                const active = b.id === activeChar.activeBodyId;
                return (
                  <div key={b.id} className={`body-row ${active ? 'is-active' : ''}`}>
                    {renamingId === b.id ? (
                      <input
                        className="input input--sm body-row__input"
                        autoFocus
                        value={renameDraft}
                        aria-label="Body name"
                        onChange={(e) => setRenameDraft(e.target.value)}
                        onBlur={() => commitRename(b.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') commitRename(b.id);
                          if (e.key === 'Escape') setRenamingId(null);
                        }}
                      />
                    ) : (
                      <button
                        type="button"
                        className="body-row__main"
                        onClick={() => useStore.getState().switchBody(b.id, tab === 'animate')}
                        title={
                          tab === 'animate'
                            ? 'Switch body and add a body-swap key at the playhead'
                            : 'Switch the body you are rigging'
                        }
                      >
                        <span className="body-row__dot" />
                        <span className="body-row__name">{b.name}</span>
                        <span className="body-row__meta">{b.parts.length}p</span>
                      </button>
                    )}
                    <div className="body-row__actions">
                      <button type="button" className="icon-btn icon-btn--xs" title="Rename body" onClick={() => { setRenameDraft(b.name); setRenamingId(b.id); }}>
                        <Icon name="edit" size={12} />
                      </button>
                      <button type="button" className="icon-btn icon-btn--xs" title="Duplicate body" onClick={() => useStore.getState().duplicateBody(b.id)}>
                        <Icon name="duplicate" size={12} />
                      </button>
                      <button type="button" className="icon-btn icon-btn--xs" title="Save body to rig library" onClick={() => useStore.getState().saveRigToLibrary(b.id)}>
                        <Icon name="assets" size={12} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn icon-btn--xs icon-btn--danger"
                        title={activeChar.bodies.length <= 1 ? 'A character needs at least one body' : 'Delete body'}
                        disabled={activeChar.bodies.length <= 1}
                        onClick={() => {
                          if (window.confirm(`Delete body "${b.name}"? Its parts and tracks will be removed.`)) {
                            useStore.getState().deleteBody(b.id);
                          }
                        }}
                      >
                        <Icon name="trash" size={12} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
            <p className="panel-empty-text panel-empty-text--tiny">
              {tab === 'animate'
                ? 'Switching a body in Animate adds a body-swap keyframe at the playhead.'
                : 'Switch bodies to rig each version. Use the library to reuse rigs across projects.'}
            </p>
          </div>

          {/* Parts (front-to-back) */}
          <div className="panel-block">
            <div className="panel-block__head">
              <span>Parts · {rig.name}</span>
              <button type="button" className="btn btn--soft btn--xs" title="Add a custom extra part" onClick={() => useStore.getState().addExtraPart()}>
                <Icon name="plus" size={12} /> Extra
              </button>
            </div>
            <div className="layer-list">
              {parts.map((p) => {
                const image = p.imageId ? project.images[p.imageId] : undefined;
                const active = selectedPartId === p.id;
                return (
                  <div
                    key={p.id}
                    className={`layer-row ${active ? 'is-active' : ''} ${!p.visible ? 'is-hidden' : ''}`}
                    role="button"
                    tabIndex={0}
                    onClick={() => useStore.getState().selectPart(p.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        useStore.getState().selectPart(p.id);
                      }
                    }}
                    title={`${p.name} · z ${p.z} · ${PART_ROLE_LABELS[p.role]}`}
                  >
                    <span className="layer-row__thumb">
                      {image ? <img src={image.dataUrl} alt="" draggable={false} /> : <Icon name="bone" size={14} />}
                    </span>
                    <span className="layer-row__text">
                      <strong>{p.name}</strong>
                      <em>
                        <span className="role-dot" style={{ background: ROLE_DOT[p.role] }} />
                        {PART_ROLE_LABELS[p.role]}
                        {faceHost === p.id ? ' · face host' : ''}
                      </em>
                    </span>
                    <span className="layer-row__z">{p.z}</span>
                    <button
                      type="button"
                      className="icon-btn icon-btn--xs layer-row__import"
                      title={image ? 'Replace image' : 'Import image for this part'}
                      aria-label={image ? `Replace image for ${p.name}` : `Import image for ${p.name}`}
                      disabled={importingPartId === p.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        void importForPart(p.id, p.name);
                      }}
                    >
                      <Icon name="upload" size={13} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn icon-btn--xs layer-row__eye"
                      title={p.visible ? 'Hide part' : 'Show part'}
                      onClick={(e) => {
                        e.stopPropagation();
                        useStore.getState().updatePart(p.id, { visible: !p.visible }, { label: p.visible ? 'Hide part' : 'Show part' });
                      }}
                    >
                      <Icon name={p.visible ? 'eye' : 'eyeOff'} size={14} />
                    </button>
                  </div>
                );
              })}
              {parts.length === 0 && (
                <p className="panel-empty-text">This body has no parts yet. Add an extra part or create a new character.</p>
              )}
            </div>
            <p className="panel-empty-text panel-empty-text--tiny">Front layers are listed first. Drag pivots and parts on the stage in the Rig tab.</p>
          </div>
        </>
      )}
      {project.characters.length === 0 && (
        <button type="button" className="btn btn--primary btn--sm" onClick={() => useStore.getState().openModal('new')}>
          <Icon name="plus" size={14} /> New project
        </button>
      )}
    </PanelShell>
  );
}

/* ------------------------------------------------------------------ */
/* Background layers list                                              */
/* ------------------------------------------------------------------ */

function BackgroundLayersPanel({ side }: { side?: 'left' | 'right' }) {
  const project = useStore((s) => s.project);
  const selectedLayerId = useStore((s) => s.selectedLayerId);
  const [busy, setBusy] = useState(false);

  const importBg = async () => {
    setBusy(true);
    try {
      const files = await pickFiles(IMAGE_ACCEPT, false);
      if (!files[0]) return;
      const asset = await createImageAssetFromFile(files[0]);
      useStore.getState().addBackgroundFromAsset(asset, files[0].name.replace(/\.[^.]+$/, '') || asset.name);
    } catch (err) {
      useStore.getState().showToast(err instanceof Error ? err.message : 'Could not import that image', 'error');
    } finally {
      setBusy(false);
    }
  };

  const layers = [...project.backgrounds].reverse(); // front first

  return (
    <PanelShell
      title="Backgrounds"
      icon="layers"
      side={side}
      padded
      panel="layers"
      actions={
        <button type="button" className="btn btn--primary btn--xs" onClick={importBg} disabled={busy}>
          <Icon name="plus" size={12} /> Import
        </button>
      }
    >
      <div className="layer-list">
        {layers.map((l, revIdx) => {
          const image = project.images[l.imageId];
          const active = selectedLayerId === l.id;
          const canUp = revIdx > 0;
          const canDown = revIdx < layers.length - 1;
          return (
            <div
              key={l.id}
              className={`layer-row layer-row--bg ${active ? 'is-active' : ''} ${!l.visible ? 'is-hidden' : ''}`}
              role="button"
              tabIndex={0}
              onClick={() => useStore.getState().selectLayer(l.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  useStore.getState().selectLayer(l.id);
                }
              }}
              title={`${l.name} · parallax ${Math.round(l.parallax * 100)}%`}
            >
              <span className="layer-row__thumb">{image ? <img src={image.dataUrl} alt="" draggable={false} /> : <Icon name="image" size={14} />}</span>
              <span className="layer-row__text">
                <strong>{l.name}</strong>
                <em>Parallax {Math.round(l.parallax * 100)}% · {l.fit}</em>
              </span>
              <span className="layer-row__actions">
                <button type="button" className="icon-btn icon-btn--xs" title="Move forward (closer to camera)" disabled={!canUp} onClick={(e) => { e.stopPropagation(); useStore.getState().moveBackgroundLayer(l.id, 1); }}>
                  <Icon name="arrowUp" size={13} />
                </button>
                <button type="button" className="icon-btn icon-btn--xs" title="Move backward (further from camera)" disabled={!canDown} onClick={(e) => { e.stopPropagation(); useStore.getState().moveBackgroundLayer(l.id, -1); }}>
                  <Icon name="arrowDown" size={13} />
                </button>
                <button
                  type="button"
                  className="icon-btn icon-btn--xs"
                  title={l.visible ? 'Hide layer' : 'Show layer'}
                  onClick={(e) => {
                    e.stopPropagation();
                    useStore.getState().updateBackgroundLayer(l.id, { visible: !l.visible });
                  }}
                >
                  <Icon name={l.visible ? 'eye' : 'eyeOff'} size={13} />
                </button>
              </span>
            </div>
          );
        })}
      </div>
      {project.backgrounds.length === 0 && (
        <div className="panel-empty">
          <span className="panel-empty__art">
            <Icon name="image" size={26} />
          </span>
          <strong>No background layers</strong>
          <p>Build a scrolling world from stacked PNG, JPG, WebP or SVG layers. Give each layer a parallax depth, then key the camera.</p>
          <button type="button" className="btn btn--primary btn--sm" onClick={importBg} disabled={busy}>
            <Icon name="upload" size={14} /> Import background image
          </button>
        </div>
      )}
      <p className="panel-empty-text panel-empty-text--tiny">
        Use your own artwork. Front layers are listed first; parallax 0% stays fixed while the camera moves.
      </p>
    </PanelShell>
  );
}

/* ------------------------------------------------------------------ */
/* Assets panel                                                        */
/* ------------------------------------------------------------------ */

export function AssetsPanel({ side }: { side?: 'left' | 'right' }) {
  const project = useStore((s) => s.project);
  const selectedPartId = useStore((s) => s.selectedPartId);
  const rig = useStore((s) => getDisplayedRig(s));
  const [busy, setBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const selectedPart = rig?.parts.find((p) => p.id === selectedPartId);

  const images = useMemo(
    () => Object.values(project.images).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)),
    [project.images],
  );

  const usage = useMemo(() => {
    const map = new Map<string, string[]>();
    const add = (id: string | null | undefined, label: string) => {
      if (!id) return;
      const arr = map.get(id) ?? [];
      arr.push(label);
      map.set(id, arr);
    };
    for (const c of project.characters) {
      for (const r of c.bodies) {
        for (const p of r.parts) add(p.imageId, `${c.name} · ${p.name}`);
        for (const slot of ['eyes', 'brows', 'mouth'] as const) {
          for (const v of r.face.variants[slot] ?? []) add(v.imageId, `${c.name} · ${slot}`);
        }
      }
    }
    for (const b of project.backgrounds) add(b.imageId, `Background · ${b.name}`);
    return map;
  }, [project.characters, project.backgrounds]);

  const handleFiles = async (files: File[]) => {
    const list = files.filter((f) => /^image\//i.test(f.type) || /\.(png|jpe?g|webp|svg)$/i.test(f.name));
    if (list.length === 0) {
      useStore.getState().showToast('Choose PNG, JPG, WebP or SVG images.', 'error');
      return;
    }
    setBusy(true);
    let ok = 0;
    let placed = 0;
    for (const f of list) {
      try {
        const asset = await createImageAssetFromFile(f);
        const st = useStore.getState();
        st.addImageOnly(asset);
        ok += 1;
        // A file named like a part ("head.png", "upper arm r.png") fills that empty part automatically.
        const target = findPartForFile(getDisplayedRig(st), f.name);
        if (target) {
          st.assignImageToPart(target.id, null, asset.id);
          placed += 1;
        }
      } catch (err) {
        useStore.getState().showToast(err instanceof Error ? err.message : `Could not import ${f.name}`, 'error');
      }
    }
    setBusy(false);
    if (ok > 0) {
      const placedNote = placed > 0 ? ` · ${placed} placed on matching part${placed > 1 ? 's' : ''}` : '';
      useStore.getState().showToast(`Imported ${ok} image${ok > 1 ? 's' : ''}${placedNote}`, 'success');
    }
  };

  const importImages = async () => {
    const files = await pickFiles(IMAGE_ACCEPT, true);
    if (files.length) await handleFiles(files);
  };

  const assignToPart = (imageId: string) => {
    if (!selectedPart) {
      useStore.getState().showToast('Select a body part on stage or in Layers first, then pick an asset.', 'info');
      return;
    }
    useStore.getState().assignImageToPart(selectedPart.id, null, imageId);
    useStore.getState().showToast(`Assigned image to ${selectedPart.name}`, 'success');
  };

  return (
    <PanelShell
      title="Assets"
      icon="assets"
      side={side}
      padded
      panel="assets"
      sub={`${images.length} image${images.length === 1 ? '' : 's'}`}
    >
      <div
        className={`asset-drop ${dragOver ? 'is-dragover' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          void handleFiles(Array.from(e.dataTransfer.files));
        }}
      >
        <button type="button" className="btn btn--primary btn--sm" onClick={importImages} disabled={busy}>
          <Icon name="upload" size={14} /> {busy ? 'Importing…' : 'Import images'}
        </button>
        <span>Drop PNG · JPG · WebP · SVG here</span>
      </div>
      <p className="panel-empty-text panel-empty-text--tiny">
        {selectedPart
          ? `Tap an asset to assign it to “${selectedPart.name}”.`
          : 'Select a part on stage to assign assets to it, or add any asset as a background layer.'}
      </p>

      {images.length === 0 ? (
        <div className="panel-empty">
          <span className="panel-empty__art">
            <Icon name="assets" size={26} />
          </span>
          <strong>Your art library is empty</strong>
          <p>Import one picture per body part. Quickwright accepts transparent PNGs, JPGs, WebPs and SVGs, and keeps every image inside the project file.</p>
        </div>
      ) : (
        <div className="asset-grid">
          {images.map((img) => {
            const used = usage.get(img.id) ?? [];
            const onPart = selectedPart?.imageId === img.id;
            return (
              <div key={img.id} className={`asset-card ${onPart ? 'is-assigned' : ''}`}>
                <button
                  type="button"
                  className="asset-card__thumb"
                  title={selectedPart ? `Assign to ${selectedPart.name}` : img.name}
                  onClick={() => assignToPart(img.id)}
                >
                  <img src={img.dataUrl} alt={img.name} draggable={false} />
                  {used.length === 0 && <span className="asset-card__unused">Unused</span>}
                </button>
                <div className="asset-card__meta">
                  <strong title={used.length ? `Used by: ${used.join(', ')}` : img.name}>{img.name}</strong>
                  <span>
                    {img.width}×{img.height} · {img.bytes > 1024 * 1024 ? `${(img.bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(img.bytes / 1024))} KB`}
                  </span>
                </div>
                <div className="asset-card__actions">
                  <button type="button" className="icon-btn icon-btn--xs" title="Assign to selected part" disabled={!selectedPart} onClick={() => assignToPart(img.id)}>
                    <Icon name="check" size={13} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn icon-btn--xs"
                    title="Add as a background layer"
                    onClick={() => {
                      useStore.getState().addBackgroundFromExisting(img.id);
                      useStore.getState().showToast('Added as background layer', 'success');
                    }}
                  >
                    <Icon name="image" size={13} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn icon-btn--xs icon-btn--danger"
                    title={used.length ? 'Image is in use — detach it first' : 'Delete asset'}
                    onClick={() => {
                      if (useStore.getState().deleteImageAsset(img.id)) {
                        useStore.getState().showToast('Asset deleted', 'info');
                      }
                    }}
                  >
                    <Icon name="trash" size={13} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </PanelShell>
  );
}

/* ------------------------------------------------------------------ */
/* Properties panel                                                    */
/* ------------------------------------------------------------------ */

export function PropertiesPanel({ side }: { side?: 'left' | 'right' }) {
  const tab = useStore((s) => s.tab);
  const selectedKeys = useStore((s) => s.selectedKeys);
  const selectedChainId = useStore((s) => s.selectedChainId);
  const selectedPartId = useStore((s) => s.selectedPartId);

  const hasKeys = selectedKeys.length > 0;
  let title = 'Properties';
  let icon: IconName = 'sliders';
  if (hasKeys) {
    title = 'Keyframe';
    icon = 'keyframe';
  } else if (tab === 'backgrounds') {
    title = 'Background';
    icon = 'image';
  } else if (selectedChainId) {
    title = 'IK chain';
    icon = 'bone';
  } else if (selectedPartId) {
    title = 'Part';
    icon = 'bone';
  } else {
    title = 'Character';
    icon = 'user';
  }

  return (
    <PanelShell title={title} icon={icon} side={side} padded={false} panel="properties">
      {hasKeys ? (
        <KeyInspector />
      ) : tab === 'backgrounds' ? (
        <BackgroundInspector />
      ) : selectedChainId ? (
        <ChainInspector />
      ) : selectedPartId ? (
        <PartInspector />
      ) : (
        <CharacterInspector />
      )}
    </PanelShell>
  );
}

/* ------------------------------------------------------------------ */
/* Compact keyframe / clip sheets used on mobile                       */
/* ------------------------------------------------------------------ */

export function MobileKeySheet() {
  return (
    <div className="mobile-sheet__content">
      <KeyInspector />
    </div>
  );
}

export { Field };
