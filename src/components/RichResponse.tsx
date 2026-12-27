import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, ChevronDown, Copy, Info, Lightbulb, ListTree, Target, Dumbbell } from 'lucide-react';
import { copyText } from '../utils/clipboard';
import {
  inlineText,
  outlineWorthy,
  parseRichText,
  richTextToClipboard,
  type Block,
  type CalloutKind,
  type ExerciseCard,
  type Inline,
  type ListItem,
  type MetricKind,
} from '../utils/richText';

/**
 * Renders AI replies as structured UI. Everything goes through React text nodes (no raw HTML), links
 * are limited to http(s)/mailto by the parser, and incomplete streaming text is resolved by the parser.
 */

const ACCENT_TEXT = 'text-[#3d6b0f] dark:text-[#B7F36B]';
const MUTED = 'text-[#5A635C] dark:text-[#929B94]';

const METRIC_STYLE: Record<MetricKind, string> = {
  sets: 'bg-[#B7F36B]/35 text-[#1d3a05] dark:bg-[#B7F36B]/15 dark:text-[#B7F36B]',
  rest: 'bg-sky-500/12 text-sky-800 dark:text-sky-300',
  load: 'bg-amber-500/15 text-amber-900 dark:text-amber-300',
  rpe: 'bg-fuchsia-500/12 text-fuchsia-900 dark:text-fuchsia-300',
  percent: 'bg-black/6 text-[#111412] dark:bg-white/10 dark:text-[#F4F6F2]',
  macro: 'bg-black/6 text-[#111412] dark:bg-white/10 dark:text-[#F4F6F2]',
  energy: 'bg-black/6 text-[#111412] dark:bg-white/10 dark:text-[#F4F6F2]',
};

const MetricChip: React.FC<{ kind: MetricKind; v: string; big?: boolean }> = ({ kind, v, big }) => (
  <span
    className={`whitespace-nowrap rounded-md font-semibold tabular-nums ${big ? 'px-2 py-1 text-xs' : 'px-1.5 py-px text-[0.85em]'} ${METRIC_STYLE[kind]}`}
  >
    {v}
  </span>
);

const CopyButton: React.FC<{ getText: () => string; label: string; className?: string; compact?: boolean }> = ({ getText, label, className = '', compact }) => {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const onClick = async () => {
    const ok = await copyText(getText());
    setState(ok ? 'copied' : 'failed');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState('idle'), 2000);
  };
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={state === 'copied' ? 'Copied' : label}
      className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-lg px-2 text-[11px] font-semibold transition ${state === 'copied' ? ACCENT_TEXT : MUTED} hover:bg-black/5 dark:hover:bg-white/8 ${className}`}
    >
      {state === 'copied' ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
      {!compact || state !== 'idle' ? (state === 'copied' ? 'Copied' : state === 'failed' ? 'Copy failed' : 'Copy') : null}
      <span role="status" aria-live="polite" className="sr-only">{state === 'copied' ? 'Copied to clipboard' : state === 'failed' ? 'Could not copy' : ''}</span>
    </button>
  );
};

export const Inlines: React.FC<{ nodes: Inline[] }> = ({ nodes }) => (
  <>
    {nodes.map((n, i) => {
      switch (n.t) {
        case 'text':
          return <React.Fragment key={i}>{n.v}</React.Fragment>;
        case 'strong':
          return (
            <strong key={i} className="font-semibold text-[#0B0D0C] dark:text-white">
              <Inlines nodes={n.c} />
            </strong>
          );
        case 'em':
          return (
            <em key={i}>
              <Inlines nodes={n.c} />
            </em>
          );
        case 'code':
          return (
            <code key={i} className="rounded bg-black/8 px-1 py-px font-mono text-[0.85em] dark:bg-white/10">
              {n.v}
            </code>
          );
        case 'link':
          return (
            <a key={i} href={n.href} target="_blank" rel="noopener noreferrer nofollow" className={`font-medium underline underline-offset-2 ${ACCENT_TEXT}`}>
              <Inlines nodes={n.c} />
            </a>
          );
        case 'metric':
          return <MetricChip key={i} kind={n.kind} v={n.v} />;
        case 'br':
          return <br key={i} />;
        default:
          return null;
      }
    })}
  </>
);

const CALLOUT: Record<CalloutKind, { icon: React.ReactNode; box: string; title: string }> = {
  tip: { icon: <Lightbulb className="h-4 w-4" aria-hidden="true" />, box: 'border-[#B7F36B]/70 bg-[#B7F36B]/15', title: 'text-[#2c5208] dark:text-[#B7F36B]' },
  takeaway: { icon: <Target className="h-4 w-4" aria-hidden="true" />, box: 'border-[#B7F36B] bg-[#B7F36B]/20 dark:bg-[#B7F36B]/10', title: 'text-[#2c5208] dark:text-[#B7F36B]' },
  note: { icon: <Info className="h-4 w-4" aria-hidden="true" />, box: 'border-black/20 bg-black/4 dark:border-white/25 dark:bg-white/5', title: 'text-[#3A423C] dark:text-[#C8CFC9]' },
  warning: { icon: <AlertTriangle className="h-4 w-4" aria-hidden="true" />, box: 'border-amber-500 bg-amber-500/12', title: 'text-amber-900 dark:text-amber-300' },
};

const Card: React.FC<{ card: ExerciseCard; index: number; ordered: boolean; children?: React.ReactNode }> = ({ card, index, ordered, children }) => (
  <li className="rounded-xl border border-black/10 bg-white p-3 dark:border-white/10 dark:bg-[#151917]">
    <div className="flex items-start gap-2.5">
      <span aria-hidden="true" className="mt-px flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#B7F36B] text-[11px] font-bold text-[#0B0D0C]">
        {ordered ? index : <Dumbbell className="h-3.5 w-3.5" />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold leading-snug text-[#0B0D0C] dark:text-white">{card.name}</p>
        {card.metrics.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {card.metrics.map((m, i) => (
              <MetricChip key={i} kind={m.kind} v={m.v} big />
            ))}
          </div>
        )}
        {card.muscles && card.muscles.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1" aria-label="Muscles">
            {card.muscles.map((m) => (
              <span key={m} className="rounded-full border border-black/12 px-2 py-0.5 text-[11px] font-medium dark:border-white/12">{m}</span>
            ))}
          </div>
        )}
        {card.note.length > 0 && inlineText(card.note).trim() && (
          <p className={`mt-1.5 text-[13px] leading-relaxed ${MUTED}`}>
            <Inlines nodes={card.note} />
          </p>
        )}
        {children}
      </div>
    </div>
  </li>
);

const MacroGrid: React.FC<{ items: ListItem[] }> = ({ items }) => (
  <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Nutrition summary">
    {items.map((it, i) => {
      const m = it.macro!;
      const pct = m.target ? Math.min(100, Math.round((m.value / m.target) * 100)) : null;
      return (
        <li key={i} className="rounded-xl border border-black/10 bg-white p-2.5 dark:border-white/10 dark:bg-[#151917]">
          <p className={`text-[11px] font-semibold uppercase tracking-wide ${MUTED}`}>{m.label}</p>
          <p className="mt-0.5 font-display text-lg font-bold tabular-nums leading-tight text-[#0B0D0C] dark:text-white">
            {m.value.toLocaleString('en-US', { maximumFractionDigits: 1 })}
            <span className={`ml-0.5 text-xs font-semibold ${MUTED}`}>{m.unit}</span>
          </p>
          {pct !== null && m.target ? (
            <>
              <div
                role="progressbar"
                aria-label={`${m.label} progress`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={pct}
                className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-black/10 dark:bg-white/10"
              >
                <div className="h-full rounded-full bg-[#B7F36B]" style={{ width: `${pct}%` }} />
              </div>
              <p className={`mt-1 text-[11px] tabular-nums ${MUTED}`}>
                of {m.target.toLocaleString('en-US')} {m.unit} · {pct}%
              </p>
            </>
          ) : null}
        </li>
      );
    })}
  </ul>
);

const percentOf = (cell: Inline[]): number | null => {
  const m = /^(\d{1,3}(?:\.\d+)?)\s?%$/.exec(inlineText(cell).trim());
  return m ? Math.min(100, parseFloat(m[1])) : null;
};

const TableBlock: React.FC<{ b: Extract<Block, { t: 'table' }> }> = ({ b }) => {
  const percentCols = b.head.map((_, c) => b.rows.length > 0 && b.rows.every((r) => !inlineText(r[c] ?? []).trim() || percentOf(r[c] ?? []) !== null) && b.rows.some((r) => percentOf(r[c] ?? []) !== null));
  const headless = b.head.every((h) => !inlineText(h).trim());
  return (
    <div className="-mx-1 overflow-x-auto rounded-xl border border-black/10 dark:border-white/10" tabIndex={0} role="region" aria-label="Table">
      <table className="w-full min-w-[260px] border-collapse text-left text-[13px]">
        {!headless && (
          <thead>
            <tr className="bg-black/5 dark:bg-white/6">
              {b.head.map((h, i) => (
                <th key={i} scope="col" className={`whitespace-nowrap px-3 py-2 text-[11px] font-semibold uppercase tracking-wide ${MUTED}`} style={{ textAlign: b.align[i] }}>
                  <Inlines nodes={h} />
                </th>
              ))}
            </tr>
          </thead>
        )}
        <tbody>
          {b.rows.map((r, ri) => (
            <tr key={ri} className="border-t border-black/8 dark:border-white/8">
              {r.map((c, ci) => {
                const pct = percentCols[ci] ? percentOf(c) : null;
                return (
                  <td key={ci} className={`px-3 py-2 align-top ${ci === 0 ? 'font-semibold' : ''} tabular-nums`} style={{ textAlign: b.align[ci] }}>
                    {pct !== null ? (
                      <span className="flex min-w-[88px] items-center gap-2">
                        <span aria-hidden="true" className="h-1.5 flex-1 overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
                          <span className="block h-full rounded-full bg-[#B7F36B]" style={{ width: `${pct}%` }} />
                        </span>
                        <span className="text-xs font-semibold">{inlineText(c).trim()}</span>
                      </span>
                    ) : (
                      <Inlines nodes={c} />
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

const Blocks: React.FC<{ blocks: Block[]; idPrefix: string; nested?: boolean }> = ({ blocks, idPrefix, nested }) => (
  <>
    {blocks.map((b, i) => (
      <BlockView key={i} b={b} idPrefix={idPrefix} nested={nested} />
    ))}
  </>
);

const BlockView: React.FC<{ b: Block; idPrefix: string; nested?: boolean }> = ({ b, idPrefix, nested }) => {
  switch (b.t) {
    case 'heading': {
      const id = `${idPrefix}${b.id}`;
      if (b.level <= 2)
        return (
          <h3 id={id} className="mt-1 flex scroll-mt-4 items-center gap-2 font-display text-base font-bold leading-snug text-[#0B0D0C] dark:text-white">
            <span aria-hidden="true" className="h-4 w-1 shrink-0 rounded-full bg-[#B7F36B]" />
            <Inlines nodes={b.c} />
          </h3>
        );
      if (b.level === 3)
        return (
          <h4 id={id} className="scroll-mt-4 font-display text-sm font-bold text-[#0B0D0C] dark:text-white">
            <Inlines nodes={b.c} />
          </h4>
        );
      return (
        <h5 id={id} className={`scroll-mt-4 text-[11px] font-semibold uppercase tracking-wider ${MUTED}`}>
          <Inlines nodes={b.c} />
        </h5>
      );
    }
    case 'p':
      return (
        <p className="text-sm leading-[1.65]">
          <Inlines nodes={b.c} />
        </p>
      );
    case 'hr':
      return <hr className="border-black/10 dark:border-white/10" />;
    case 'code':
      return (
        <div className="overflow-hidden rounded-xl bg-[#0B0D0C]">
          <div className="flex items-center justify-between border-b border-white/10 px-3 py-0.5">
            <span className="font-mono text-[10px] uppercase tracking-wider text-[#929B94]">{b.lang || 'code'}</span>
            {!b.open && <CopyButton getText={() => b.v} label="Copy code" className="!text-[#C8CFC9] hover:!bg-white/10" />}
          </div>
          <pre className="overflow-x-auto p-3 font-mono text-xs leading-relaxed text-[#E6EAE5]" tabIndex={0}>
            <code>{b.v}</code>
          </pre>
        </div>
      );
    case 'chips':
      return (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={`text-[11px] font-semibold uppercase tracking-wide ${MUTED}`}>{b.label}</span>
          {b.items.map((c) => (
            <span key={c} className="rounded-full border border-black/12 bg-white px-2.5 py-1 text-xs font-semibold dark:border-white/12 dark:bg-[#151917]">
              {c}
            </span>
          ))}
        </div>
      );
    case 'table':
      return <TableBlock b={b} />;
    case 'callout': {
      const s = CALLOUT[b.kind];
      return (
        <div role="note" className={`rounded-xl border-l-4 px-3.5 py-3 ${s.box}`}>
          {b.title && (
            <p className={`mb-1 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider ${s.title}`}>
              {s.icon}
              {b.title}
            </p>
          )}
          <div className="space-y-2">
            <Blocks blocks={b.c} idPrefix={idPrefix} nested />
          </div>
        </div>
      );
    }
    case 'list': {
      if (b.variant === 'exercises')
        return (
          <ul className="space-y-2" aria-label="Exercises">
            {b.items.map((it, i) =>
              it.card ? (
                <Card key={i} card={it.card} index={b.start + i} ordered={b.ordered}>
                  {it.children.length > 0 && (
                    <div className="mt-1.5 space-y-1.5">
                      <Blocks blocks={it.children} idPrefix={idPrefix} nested />
                    </div>
                  )}
                </Card>
              ) : (
                <li key={i} className="rounded-xl border border-dashed border-black/15 p-3 text-sm dark:border-white/15">
                  <Inlines nodes={it.inline} />
                </li>
              ),
            )}
          </ul>
        );
      if (b.variant === 'macros') return <MacroGrid items={b.items} />;
      if (b.variant === 'steps')
        return (
          <ol className="space-y-2.5" start={b.start}>
            {b.items.map((it, i) => (
              <li key={i} className="flex items-start gap-2.5 text-sm leading-[1.65]">
                <span aria-hidden="true" className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#B7F36B] text-[11px] font-bold text-[#0B0D0C]">
                  {b.start + i}
                </span>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <p>
                    <Inlines nodes={it.inline} />
                  </p>
                  <Blocks blocks={it.children} idPrefix={idPrefix} nested />
                </div>
              </li>
            ))}
          </ol>
        );
      return (
        <ul className={`space-y-1.5 ${nested ? 'pl-0' : ''}`}>
          {b.items.map((it, i) => (
            <li key={i} className="flex items-start gap-2.5 text-sm leading-[1.65]">
              <span aria-hidden="true" className="mt-[0.62em] h-1.5 w-1.5 shrink-0 rounded-full bg-[#7BB32E] dark:bg-[#B7F36B]" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <p>
                  <Inlines nodes={it.inline} />
                </p>
                <Blocks blocks={it.children} idPrefix={idPrefix} nested />
              </div>
            </li>
          ))}
        </ul>
      );
    }
    default:
      return null;
  }
};

export const RichResponse: React.FC<{
  content: string;
  /** Unique per message so heading ids never collide when several replies are on screen. */
  idPrefix?: string;
  /** True while the reply is still arriving: shows a caret, hides the outline and copy row. */
  streaming?: boolean;
  /** Offer a jump-to-section outline when the reply is long and has several sections. */
  outline?: boolean;
  /** Show a Copy button under the reply. */
  copyable?: boolean;
  /** The reply was cut short (stopped, timed out or the connection dropped). */
  partial?: boolean;
}> = ({ content, idPrefix = 'r', streaming = false, outline = true, copyable = false, partial = false }) => {
  const doc = useMemo(() => parseRichText(content), [content]);
  const showOutline = outline && !streaming && outlineWorthy(doc);
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-3 break-words" data-rich-response>
      {showOutline && (
        <div>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-lg px-2 text-[11px] font-semibold hover:bg-black/5 dark:hover:bg-white/8 ${MUTED}`}
          >
            <ListTree className="h-3.5 w-3.5" aria-hidden="true" /> {doc.headings.length} sections
            <ChevronDown className={`h-3.5 w-3.5 transition ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
          </button>
          {open && (
            <nav aria-label="Sections in this reply" className="mt-1 flex flex-wrap gap-1.5">
              {doc.headings.map((h) => (
                <a
                  key={h.id}
                  href={`#${idPrefix}${h.id}`}
                  onClick={(e) => {
                    e.preventDefault();
                    document.getElementById(`${idPrefix}${h.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                  className="rounded-full border border-black/12 px-2.5 py-1 text-[11px] font-semibold hover:border-[#B7F36B] dark:border-white/12"
                >
                  {h.text}
                </a>
              ))}
            </nav>
          )}
        </div>
      )}
      <Blocks blocks={doc.blocks} idPrefix={idPrefix} />
      {streaming && <span aria-hidden="true" className="inline-block h-4 w-1.5 animate-pulse rounded-sm bg-[#B7F36B] align-middle" />}
      {partial && !streaming && (
        <p className={`flex items-center gap-1.5 text-xs ${MUTED}`}>
          <AlertTriangle className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" /> This answer was cut short and is shown as received.
        </p>
      )}
      {copyable && !streaming && content.trim() && (
        <div className="-mb-1 flex justify-end">
          <CopyButton getText={() => richTextToClipboard(doc)} label="Copy response" />
        </div>
      )}
    </div>
  );
};

export default RichResponse;
