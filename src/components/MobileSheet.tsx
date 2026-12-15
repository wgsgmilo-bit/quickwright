import { Icon } from './Icon';
import { AssetsPanel, LayersPanel, PropertiesPanel } from './Panels';
import { ClipInspector, KeyInspector } from './Inspectors';
import { useStore, type MobileSheet as SheetId } from '../store';

const SHEET_TITLES: Record<Exclude<SheetId, null>, string> = {
  layers: 'Layers & bodies',
  assets: 'Assets',
  properties: 'Properties',
  clip: 'Clip settings',
  key: 'Keyframe',
};

/** Touch-first bottom sheet for Layers, Assets, Properties and inspectors on phones. */
export function MobileSheet() {
  const sheet = useStore((s) => s.mobileSheet);
  const setSheet = useStore((s) => s.setMobileSheet);
  if (!sheet) return null;

  return (
    <div
      className="sheet-backdrop"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) setSheet(null);
      }}
    >
      <div
        className={`mobile-sheet glass mobile-sheet--${sheet}`}
        role="dialog"
        aria-modal="true"
        aria-label={SHEET_TITLES[sheet]}
      >
        <div className="mobile-sheet__grab" aria-hidden="true" />
        <div className="mobile-sheet__head">
          <h3>{SHEET_TITLES[sheet]}</h3>
          <button type="button" className="icon-btn icon-btn--sm" aria-label="Close panel" onClick={() => setSheet(null)}>
            <Icon name="close" size={17} />
          </button>
        </div>
        <div className="mobile-sheet__body">
          {sheet === 'layers' ? (
            <LayersPanel />
          ) : sheet === 'assets' ? (
            <AssetsPanel />
          ) : sheet === 'properties' ? (
            <PropertiesPanel />
          ) : sheet === 'clip' ? (
            <div className="inspector-host">
              <ClipInspector />
            </div>
          ) : (
            <div className="inspector-host">
              <KeyInspector />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
