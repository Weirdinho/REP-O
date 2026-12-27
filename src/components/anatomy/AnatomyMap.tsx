import { memo, useCallback, useId, useMemo, useState, type CSSProperties, type KeyboardEvent } from 'react';
import {
  BODY,
  HEAT_STOPS,
  SHORT_LABELS,
  clamp01,
  describeRegion,
  heatColour,
  type BodyRegion,
  type BodyView,
  type FineMuscleId,
  type MapMode,
  type MapRole,
} from '../../data/anatomy/body.ts';
import { FINE_MUSCLE_BY_ID } from '../../data/anatomy/muscles.ts';

export type { MapMode, MapRole };

export interface AnatomyMapProps {
  view: BodyView;
  /** When given, a Front/Back toggle is shown above the figure (hide it with `showToggle={false}`). */
  onViewChange?: (view: BodyView) => void;
  showToggle?: boolean;
  /** Targeting mode: role per muscle. Muscles without a role are dimmed. */
  roles?: Partial<Record<FineMuscleId, MapRole>>;
  /** Heatmap mode: 0..1 per muscle. Missing or 0 means 'no training'. */
  intensity?: Partial<Record<FineMuscleId, number>>;
  mode: MapMode;
  selected?: FineMuscleId | null;
  /** Called with the muscle id, or null when the selected muscle is tapped again. Makes regions focusable buttons. */
  onSelect?: (id: FineMuscleId | null) => void;
  showLabels?: boolean;
  compact?: boolean;
  /** Replaces the built-in tooltip text for a muscle. Return undefined to fall back to the built-in text. */
  hoverLabel?: (id: FineMuscleId) => string | undefined;
  /** Heatmap value text per muscle (e.g. '7.5 effective sets'), used in the tooltip and in screen-reader labels. */
  valueLabel?: (id: FineMuscleId) => string | undefined;
  className?: string;
}

/** Scoped theme tokens. Built on the app's `--rw-*` variables; `.dark` is the app's dark-mode class. */
const CSS = `
.rw-anat{--am-base:color-mix(in srgb,var(--rw-muted) 26%,var(--rw-surface));--am-body:color-mix(in srgb,var(--rw-muted) 11%,var(--rw-surface));--am-sep:var(--rw-surface);--am-line:#3b6f00;--am-secondary:color-mix(in srgb,var(--rw-accent) 55%,var(--am-base))}
.dark .rw-anat{--am-sep:var(--rw-bg);--am-line:var(--rw-accent)}
.rw-anat-region{outline:none;transition:fill .18s ease,opacity .18s ease}
.rw-anat-region[role=button]{cursor:pointer}
@media (prefers-reduced-motion:reduce){.rw-anat-region{transition:none}}
`;

interface RegionStyle {
  fill: string;
  stroke: string;
  strokeWidth: number;
  dash?: string;
  opacity: number;
}

interface ShapeProps {
  region: BodyRegion;
  style: RegionStyle;
  label: string;
  interactive: boolean;
  isSelected: boolean;
  onActivate: (id: FineMuscleId) => void;
  onHover: (id: FineMuscleId | null) => void;
  onFocusId: (id: FineMuscleId | null, visible: boolean) => void;
}

const RegionShape = memo(function RegionShape({ region, style, label, interactive, isSelected, onActivate, onHover, onFocusId }: ShapeProps) {
  const { id, paths } = region;
  const onKey = (e: KeyboardEvent<SVGGElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onActivate(id);
    }
  };
  const common = interactive
    ? {
        role: 'button' as const,
        tabIndex: 0,
        'aria-pressed': isSelected,
        onClick: () => onActivate(id),
        onKeyDown: onKey,
        onFocus: (e: React.FocusEvent<SVGGElement>) => onFocusId(id, e.currentTarget.matches(':focus-visible')),
        onBlur: () => onFocusId(null, false),
      }
    : { role: 'img' as const };
  return (
    <g
      className="rw-anat-region"
      data-muscle={id}
      aria-label={label}
      {...common}
      onPointerEnter={() => onHover(id)}
      onPointerLeave={() => onHover(null)}
      style={{ opacity: style.opacity }}
    >
      {paths.map((d, i) => (
        <path
          key={i}
          d={d}
          style={{ fill: style.fill, stroke: style.stroke, strokeWidth: style.strokeWidth, strokeLinejoin: 'round' }}
          strokeDasharray={style.dash}
        />
      ))}
    </g>
  );
});

export function AnatomyMap({
  view,
  onViewChange,
  showToggle,
  roles,
  intensity,
  mode,
  selected = null,
  onSelect,
  showLabels = false,
  compact = false,
  hoverLabel,
  valueLabel,
  className,
}: AnatomyMapProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const hatchId = `${uid}-hatch`;
  const data = BODY[view];
  const [hover, setHover] = useState<FineMuscleId | null>(null);
  const [focusRing, setFocusRing] = useState<FineMuscleId | null>(null);
  const interactive = !!onSelect;
  const hasState = mode === 'targeting' ? !!roles && Object.keys(roles).length > 0 : !!intensity && Object.values(intensity).some((v) => clamp01(v) > 0);

  const styleFor = useCallback(
    (id: FineMuscleId): RegionStyle => {
      if (mode === 'targeting') {
        const role = roles?.[id];
        if (role === 'primary') return { fill: 'var(--rw-accent)', stroke: 'var(--am-line)', strokeWidth: 1.8, opacity: 1 };
        if (role === 'secondary') return { fill: 'var(--am-secondary)', stroke: 'var(--am-line)', strokeWidth: 1.2, opacity: 1 };
        if (role === 'stabiliser') return { fill: `url(#${hatchId})`, stroke: 'var(--am-line)', strokeWidth: 1.4, dash: '5 4', opacity: 1 };
        return { fill: 'var(--am-base)', stroke: 'var(--am-sep)', strokeWidth: 1.4, opacity: hasState ? 0.8 : 1 };
      }
      const t = clamp01(intensity?.[id]);
      if (t > 0) return { fill: heatColour(t), stroke: 'var(--am-sep)', strokeWidth: 1.4, opacity: 1 };
      return { fill: 'var(--am-base)', stroke: 'var(--am-sep)', strokeWidth: 1.4, opacity: 1 };
    },
    [mode, roles, intensity, hasState, hatchId],
  );

  const labels = useMemo(() => {
    const m = new Map<FineMuscleId, string>();
    for (const r of data.regions) m.set(r.id, describeRegion(r.id, mode, roles?.[r.id], intensity?.[r.id], valueLabel?.(r.id)));
    return m;
  }, [data, mode, roles, intensity, valueLabel]);

  const onActivate = useCallback((id: FineMuscleId) => onSelect?.(selected === id ? null : id), [onSelect, selected]);
  const onFocusId = useCallback((id: FineMuscleId | null, visible: boolean) => {
    setHover(id);
    setFocusRing(id && visible ? id : null);
  }, []);

  const hovered = hover ? data.regions.find((r) => r.id === hover) : undefined;
  const selectedRegion = selected ? data.regions.find((r) => r.id === selected) : undefined;
  const ringRegion = focusRing ? data.regions.find((r) => r.id === focusRing) : undefined;

  const tooltipText = hovered
    ? hoverLabel?.(hovered.id) ?? `${SHORT_LABELS[hovered.id]}${tooltipSuffix(hovered.id, mode, roles, intensity, valueLabel)}`
    : null;
  const pct = hovered
    ? { left: Math.min(86, Math.max(14, ((hovered.labelAnchor.x - data.minX) / data.width) * 100)), top: ((hovered.labelAnchor.y - data.minY) / data.height) * 100 }
    : null;

  const labelled = showLabels && !compact ? data.regions.filter((r) => !hasState || isActive(r.id, mode, roles, intensity)) : [];
  const toggle = showToggle ?? !!onViewChange;

  return (
    <div className={`rw-anat ${className ?? ''}`} style={{ width: '100%' }}>
      <style>{CSS}</style>
      {toggle && onViewChange && (
        <div className="mb-3 flex justify-center">
          <ViewToggle value={view} onChange={onViewChange} compact={compact} />
        </div>
      )}
      <div className="relative mx-auto" style={{ width: '100%', maxWidth: compact ? 220 : 420, aspectRatio: `${data.width} / ${data.height}` }}>
        <svg
          viewBox={data.viewBox}
          width="100%"
          height="100%"
          role="group"
          aria-label={`Anatomical body map, ${view} view`}
          style={{ display: 'block', touchAction: 'manipulation' }}
          onClick={(e) => {
            if (onSelect && selected && e.target === e.currentTarget) onSelect(null);
          }}
        >
          <defs>
            <pattern id={hatchId} patternUnits="userSpaceOnUse" width="13" height="13" patternTransform="rotate(45)">
              <rect width="13" height="13" style={{ fill: 'var(--am-base)' }} />
              <rect width="4" height="13" style={{ fill: 'var(--am-line)' }} />
            </pattern>
          </defs>
          <g aria-hidden="true">
            <path d={data.silhouette} style={{ fill: 'var(--am-body)', stroke: 'var(--am-body)', strokeWidth: 9, strokeLinejoin: 'round' }} />
            {data.context.map((c) =>
              c.paths.map((d, i) => <path key={`${c.id}${i}`} d={d} style={{ fill: 'var(--am-body)', stroke: 'var(--am-sep)', strokeWidth: 1.2 }} />),
            )}
          </g>
          {data.regions.map((r) => (
            <RegionShape
              key={r.id}
              region={r}
              style={styleFor(r.id)}
              label={labels.get(r.id) ?? r.id}
              interactive={interactive}
              isSelected={selected === r.id}
              onActivate={onActivate}
              onHover={setHover}
              onFocusId={onFocusId}
            />
          ))}
          <g pointerEvents="none" fill="none" strokeLinejoin="round">
            {hovered && hovered.id !== selected && hovered.paths.map((d, i) => <path key={i} d={d} style={{ stroke: 'var(--am-line)', strokeWidth: 2.4 }} />)}
            {ringRegion && ringRegion.paths.map((d, i) => <path key={i} d={d} strokeDasharray="6 4" style={{ stroke: 'var(--rw-text)', strokeWidth: 2.4 }} />)}
            {selectedRegion &&
              selectedRegion.paths.map((d, i) => (
                <g key={i}>
                  <path d={d} style={{ stroke: 'var(--am-sep)', strokeWidth: 6 }} />
                  <path d={d} style={{ stroke: 'var(--rw-text)', strokeWidth: 3 }} />
                </g>
              ))}
          </g>
          {labelled.length > 0 && (
            <g pointerEvents="none" aria-hidden="true" textAnchor="middle" style={{ fontSize: 15, fontWeight: 700 } as CSSProperties}>
              {labelled.map((r) => (
                <text
                  key={r.id}
                  x={r.labelAnchor.x}
                  y={r.labelAnchor.y}
                  style={{ fill: 'var(--rw-text)', stroke: 'var(--rw-surface)', strokeWidth: 4, paintOrder: 'stroke' }}
                >
                  {SHORT_LABELS[r.id]}
                </text>
              ))}
            </g>
          )}
        </svg>
        {tooltipText && pct && (
          <div
            role="tooltip"
            className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-lg border border-[var(--rw-border)] bg-[var(--rw-surface)] px-2.5 py-1 text-xs font-semibold text-[var(--rw-text)] shadow-lg"
            style={{ left: `${pct.left}%`, top: `calc(${pct.top}% - 10px)` }}
          >
            {tooltipText}
          </div>
        )}
      </div>
    </div>
  );
}

function isActive(id: FineMuscleId, mode: MapMode, roles?: AnatomyMapProps['roles'], intensity?: AnatomyMapProps['intensity']): boolean {
  return mode === 'targeting' ? !!roles?.[id] : clamp01(intensity?.[id]) > 0;
}

function tooltipSuffix(
  id: FineMuscleId,
  mode: MapMode,
  roles: AnatomyMapProps['roles'],
  intensity: AnatomyMapProps['intensity'],
  valueLabel: AnatomyMapProps['valueLabel'],
): string {
  if (mode === 'targeting') return roles?.[id] ? ` · ${roles[id]}` : '';
  const v = valueLabel?.(id);
  if (v) return ` · ${v}`;
  return clamp01(intensity?.[id]) > 0 ? ` · ${Math.round(clamp01(intensity?.[id]) * 100)}% of peak` : ' · no training';
}

// ---------------------------------------------------------------------------------------------------------------------

export function ViewToggle({ value, onChange, compact = false }: { value: BodyView; onChange: (v: BodyView) => void; compact?: boolean }) {
  const opts: { v: BodyView; label: string }[] = [
    { v: 'front', label: 'Front' },
    { v: 'back', label: 'Back' },
  ];
  return (
    <div role="group" aria-label="Body view" className="inline-flex rounded-full border border-[var(--rw-border)] bg-[var(--rw-elevated)] p-1">
      {opts.map((o) => {
        const on = value === o.v;
        return (
          <button
            key={o.v}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(o.v)}
            className={`${compact ? 'min-h-10 min-w-20 text-xs' : 'min-h-11 min-w-24 text-sm'} rounded-full px-4 font-bold transition-colors motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--rw-text)] ${
              on ? 'bg-[var(--rw-accent)] text-[var(--rw-accent-ink)]' : 'text-[var(--rw-muted)] hover:text-[var(--rw-text)]'
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** Colour-independent key for the targeting roles: solid = primary, lighter = secondary, hatched + dashed = stabiliser. */
export function MuscleLegend({ present, className }: { present?: MapRole[]; className?: string }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const items: { role: MapRole; label: string }[] = [
    { role: 'primary', label: 'Primary' },
    { role: 'secondary', label: 'Secondary' },
    { role: 'stabiliser', label: 'Stabiliser' },
  ];
  const shown = items.filter((i) => !present || present.includes(i.role));
  return (
    <div className={`rw-anat flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-xs font-semibold text-[var(--rw-text)] ${className ?? ''}`}>
      <style>{CSS}</style>
      {shown.map((i) => (
        <span key={i.role} className="inline-flex items-center gap-1.5">
          <svg width="20" height="14" viewBox="0 0 20 14" aria-hidden="true">
            <defs>
              <pattern id={`${uid}-${i.role}`} patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(45)">
                <rect width="6" height="6" style={{ fill: 'var(--am-base)' }} />
                <rect width="2.4" height="6" style={{ fill: 'var(--am-line)' }} />
              </pattern>
            </defs>
            <rect
              x="1"
              y="1"
              width="18"
              height="12"
              rx="3"
              strokeDasharray={i.role === 'stabiliser' ? '3 2' : undefined}
              style={{
                fill: i.role === 'primary' ? 'var(--rw-accent)' : i.role === 'secondary' ? 'var(--am-secondary)' : `url(#${uid}-${i.role})`,
                stroke: 'var(--am-line)',
                strokeWidth: 1.4,
              }}
            />
          </svg>
          {i.label}
        </span>
      ))}
    </div>
  );
}

/** Low-to-high key for the heatmap, plus a neutral swatch for muscles with no training. */
export function IntensityLegend({ lowLabel = 'Low', highLabel = 'High', noTrainingLabel = 'No training', className }: { lowLabel?: string; highLabel?: string; noTrainingLabel?: string; className?: string }) {
  const gradient = useMemo(() => `linear-gradient(90deg, ${Array.from({ length: HEAT_STOPS.length * 2 - 1 }, (_, i) => heatColour(i / (HEAT_STOPS.length * 2 - 2))).join(', ')})`, []);
  return (
    <div className={`rw-anat flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs font-semibold text-[var(--rw-text)] ${className ?? ''}`}>
      <style>{CSS}</style>
      <span className="inline-flex items-center gap-1.5">
        <span className="h-3.5 w-5 rounded-[5px] border border-dashed" style={{ background: 'var(--am-base)', borderColor: 'var(--rw-muted)' }} aria-hidden="true" />
        {noTrainingLabel}
      </span>
      <span className="inline-flex items-center gap-2">
        {lowLabel}
        <span className="h-3.5 w-32 rounded-full border border-[var(--rw-border)]" style={{ background: gradient }} role="img" aria-label={`${lowLabel} to ${highLabel}`} />
        {highLabel}
      </span>
    </div>
  );
}

/** Plain description of the selected muscle: name, group, one sentence and any note. No activation percentages. */
export function AnatomyInfoCard({ muscle, role, valueText, className }: { muscle: FineMuscleId | null | undefined; role?: MapRole; valueText?: string; className?: string }) {
  const base = `rounded-2xl border border-[var(--rw-border)] bg-[var(--rw-surface)] p-4 text-[var(--rw-text)] ${className ?? ''}`;
  if (!muscle) {
    return (
      <div className={base} aria-live="polite">
        <p className="text-sm text-[var(--rw-muted)]">Select a muscle on the body map to see what it does.</p>
      </div>
    );
  }
  const m = FINE_MUSCLE_BY_ID[muscle];
  return (
    <div className={base} aria-live="polite">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--rw-muted)]">{m.group}</p>
      <h3 className="mt-0.5 text-lg font-bold leading-tight">{m.label}</h3>
      {(role || valueText) && (
        <p className="mt-1 text-xs font-semibold text-[var(--rw-muted)]">{[role && role.charAt(0).toUpperCase() + role.slice(1), valueText].filter(Boolean).join(' · ')}</p>
      )}
      <p className="mt-2 text-sm leading-relaxed">{m.blurb}</p>
      {m.note && <p className="mt-2 text-xs leading-relaxed text-[var(--rw-muted)]">{m.note}</p>}
    </div>
  );
}

export default AnatomyMap;
