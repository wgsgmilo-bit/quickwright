import { useMemo, useRef, useState } from 'react';
import { StageView, type StageViewHandle } from './StageView';
import { Icon } from './Icon';
import { useStore } from '../store';
import { BODY_TYPE_INFO } from '../lib/types';

/**
 * Stage workspace for the Animate, Rig and Backgrounds tabs.
 * Hosts the floating glass toolbar, character/body switcher and one or two StageViews (split view).
 */
export function StagePanel() {
  const tab = useStore((s) => s.tab);
  const viewMode = useStore((s) => s.viewMode);
  const setViewMode = useStore((s) => s.setViewMode);
  const stageTool = useStore((s) => s.stageTool);
  const setStageTool = useStore((s) => s.setStageTool);
  const project = useStore((s) => s.project);
  const setActiveCharacter = useStore((s) => s.setActiveCharacter);
  const switchBody = useStore((s) => s.switchBody);
  const openModal = useStore((s) => s.openModal);

  const artHandle = useRef<StageViewHandle | null>(null);
  const rigHandle = useRef<StageViewHandle | null>(null);
  const [percentArt, setPercentArt] = useState(100);
  const [percentRig, setPercentRig] = useState(100);

  const activeChar = useMemo(
    () => project.characters.find((c) => c.id === project.activeCharacterId) ?? project.characters[0],
    [project.characters, project.activeCharacterId],
  );
  const activeBody = activeChar
    ? activeChar.bodies.find((b) => b.id === activeChar.activeBodyId) ?? activeChar.bodies[0]
    : undefined;

  const isBackgrounds = tab === 'backgrounds';
  const isRig = tab === 'rig';
  const effectiveMode = isBackgrounds ? 'art' : viewMode;
  const percent = viewMode === 'rig' ? percentRig : percentArt;

  const handleZoomBy = (factor: number) => {
    if (viewMode === 'rig') rigHandle.current?.zoomBy(factor);
    else {
      artHandle.current?.zoomBy(factor);
      if (viewMode === 'split') rigHandle.current?.zoomBy(factor);
    }
  };
  const handleFit = () => {
    artHandle.current?.fit();
    rigHandle.current?.fit();
  };

  const hint = isBackgrounds
    ? 'Camera keys move every layer with its own parallax depth · Edit layers in the Backgrounds panel'
    : stageTool === 'move'
      ? 'Move rig: drag the stage to move the whole character · Tap Move rig again to go back'
      : isRig
        ? 'Drag the cyan pivot to re-aim a joint · Drag parts for the rest pose · Drag the pink face handle to move the face'
        : viewMode === 'rig'
          ? 'Rig view · the skeleton follows your animation at the playhead'
          : viewMode === 'split'
            ? 'Art and rig side by side · both views stay in sync'
            : stageTool === 'camera'
              ? 'Drag anywhere to pan the camera · Scroll or pinch to zoom the view'
              : 'Drag a part to move it and key its position · Use Move rig to move the whole character';
  const canMoveRig = !isBackgrounds;

  return (
    <section className={`stage-panel ${isBackgrounds ? 'stage-panel--bg' : ''}`} aria-label="Stage">
      <div className="stage-panel__surface">
        {effectiveMode === 'art' ? (
          <div className="stage-single">
            <StageView
              mode="art"
              restMode={isRig}
              showRigOverlay={isRig}
              interactive={!isBackgrounds}
              handleRef={artHandle}
              onViewChange={(info) => setPercentArt(info.zoomPercent)}
            />
          </div>
        ) : effectiveMode === 'rig' ? (
          <div className="stage-single">
            <StageView
              mode="rig"
              restMode={isRig}
              interactive
              handleRef={rigHandle}
              onViewChange={(info) => setPercentRig(info.zoomPercent)}
            />
          </div>
        ) : (
          <div className="stage-split">
            <div className="stage-split__pane">
              <StageView
                mode="art"
                restMode={isRig}
                interactive
                handleRef={artHandle}
                onViewChange={(info) => setPercentArt(info.zoomPercent)}
                badge="Artwork"
              />
            </div>
            <div className="stage-split__pane">
              <StageView
                mode="rig"
                restMode={isRig}
                interactive
                handleRef={rigHandle}
                onViewChange={(info) => setPercentRig(info.zoomPercent)}
                badge="Rig view"
              />
            </div>
          </div>
        )}
      </div>

      {/* Floating glass toolbar */}
      <div className="stage-toolbar glass">
        {isBackgrounds ? (
          <span className="stage-toolbar__label">
            <Icon name="image" size={15} /> Backgrounds preview
          </span>
        ) : (
          <div className="seg seg--glass stage-view-toggle" role="group" aria-label="Stage view">
            <button
              type="button"
              className={`seg__btn ${viewMode === 'art' ? 'is-active' : ''}`}
              onClick={() => setViewMode('art')}
              title="Art view"
            >
              <Icon name="art" size={15} />
              <span>Art</span>
            </button>
            <button
              type="button"
              className={`seg__btn ${viewMode === 'rig' ? 'is-active' : ''}`}
              onClick={() => setViewMode('rig')}
              title="Rig-only view"
            >
              <Icon name="skeleton" size={15} />
              <span>Rig</span>
            </button>
            <button
              type="button"
              className={`seg__btn ${viewMode === 'split' ? 'is-active' : ''}`}
              onClick={() => setViewMode('split')}
              title="Split screen: artwork + rig"
            >
              <Icon name="split" size={15} />
              <span>Split</span>
            </button>
          </div>
        )}
        {isRig && (
          <span className="stage-toolbar__label stage-toolbar__label--rest">
            <span className="dot dot--lime" /> Rest pose
          </span>
        )}

        <div className="stage-toolbar__right">
          {canMoveRig && (
            <button
              type="button"
              className={`icon-btn icon-btn--sm stage-tool ${stageTool === 'move' ? 'is-active' : ''}`}
              onClick={() => setStageTool(stageTool === 'move' ? 'select' : 'move')}
              title={stageTool === 'move' ? 'Move rig tool (drag stage to move the whole character)' : 'Move rig tool: drag the whole character'}
              aria-pressed={stageTool === 'move'}
            >
              <Icon name="move" size={16} />
              <span className="stage-tool__label">Move rig</span>
            </button>
          )}
          {tab === 'animate' && viewMode !== 'rig' && (
            <button
              type="button"
              className={`icon-btn icon-btn--sm stage-tool ${stageTool === 'camera' ? 'is-active' : ''}`}
              onClick={() => setStageTool(stageTool === 'camera' ? 'select' : 'camera')}
              title={stageTool === 'camera' ? 'Camera tool (drag stage to pan camera)' : 'Camera tool'}
              aria-pressed={stageTool === 'camera'}
            >
              <Icon name="camera" size={16} />
              <span className="stage-tool__label">Camera</span>
            </button>
          )}
          <div className="zoom-group">
            <button
              type="button"
              className="icon-btn icon-btn--sm"
              onClick={() => handleZoomBy(1 / 1.25)}
              title="Zoom out"
            >
              <Icon name="zoomOut" size={16} />
            </button>
            <button
              type="button"
              className="zoom-group__value"
              onClick={handleFit}
              title="Reset zoom to fit"
            >
              {percent}%
            </button>
            <button
              type="button"
              className="icon-btn icon-btn--sm"
              onClick={() => handleZoomBy(1.25)}
              title="Zoom in"
            >
              <Icon name="zoomIn" size={16} />
            </button>
            <span className="zoom-group__sep" />
            <button
              type="button"
              className="icon-btn icon-btn--sm"
              onClick={handleFit}
              title="Fit stage"
            >
              <Icon name="fit" size={16} />
            </button>
          </div>
        </div>
      </div>

      {/* Floating character + body context switcher */}
      {!isBackgrounds && activeChar && activeBody && (
        <div className="stage-context glass">
          <span className="stage-context__avatar" aria-hidden="true">
            {activeChar.name.slice(0, 1).toUpperCase()}
          </span>
          <select
            className="stage-select stage-select--char"
            value={activeChar.id}
            onChange={(e) => setActiveCharacter(e.target.value)}
            aria-label="Active character"
            title="Active character"
          >
            {project.characters.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} · {BODY_TYPE_INFO[c.bodyType].name}
              </option>
            ))}
          </select>
          <span className="stage-context__sep" />
          <Icon name="layers" size={14} />
          <select
            className="stage-select stage-select--body"
            value={activeBody.id}
            onChange={(e) => switchBody(e.target.value, tab === 'animate')}
            aria-label="Active body"
            title={
              tab === 'animate'
                ? 'Switch body (adds a body-swap keyframe at the playhead)'
                : 'Switch the body you are rigging'
            }
          >
            {activeChar.bodies.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="icon-btn icon-btn--sm stage-context__add"
            title="Add character"
            onClick={() => openModal('newCharacter')}
          >
            <Icon name="plus" size={15} />
          </button>
        </div>
      )}

      <div className="stage-hint" aria-hidden="true">
        {hint}
      </div>
    </section>
  );
}
