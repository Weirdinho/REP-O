import React, { useState } from 'react';
import { AlertTriangle, ArrowLeft, ChevronDown, ChevronRight, ExternalLink, Info } from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  GENERAL_DISCLAIMER,
  HOW_TO_READ,
  SUPPLEMENT_CATEGORIES,
  SUPPLEMENT_TOPICS,
  getTopic,
  type SupplementCategory,
  type SupplementTopic,
} from '../data/supplementEducation';

const BADGE: Record<SupplementCategory, string> = {
  'Evidence-supported': 'bg-[#B7F36B] text-[#0B0D0C]',
  'Use with care': 'bg-amber-300 text-[#0B0D0C]',
  'Harmful / not recommended': 'bg-red-600 text-white',
};

const CARD = 'rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917]';
const MUTED = 'text-[#5A635C] dark:text-[#929B94]';

const CategoryBadge: React.FC<{ category: SupplementCategory }> = ({ category }) => (
  <span className={`inline-block rounded-full px-2.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wider ${BADGE[category]}`}>
    {category}
  </span>
);

const Disclaimer: React.FC = () => (
  <div className="flex gap-3 rounded-xl border border-black/10 dark:border-white/10 bg-[#EEF0EB] dark:bg-[#0F1210] p-3.5 text-xs leading-relaxed">
    <Info className="h-4 w-4 shrink-0 mt-0.5" />
    <p className={MUTED}>{GENERAL_DISCLAIMER}</p>
  </div>
);

const Bullets: React.FC<{ items: string[] }> = ({ items }) => (
  <ul className="space-y-2 text-sm leading-relaxed">
    {items.map((s, i) => (
      <li key={i} className="flex gap-2">
        <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#5A635C] dark:bg-[#929B94]" />
        <span>{s}</span>
      </li>
    ))}
  </ul>
);

const Section: React.FC<{ title: string; open: boolean; onToggle: () => void; children: React.ReactNode }> = ({
  title,
  open,
  onToggle,
  children,
}) => (
  <section className={CARD}>
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      className="flex w-full min-h-[48px] items-center justify-between gap-3 px-5 py-3 text-left"
    >
      <h2 className="font-display text-base font-bold">{title}</h2>
      <ChevronDown className={`h-4 w-4 transition ${open ? 'rotate-180' : ''}`} />
    </button>
    {open && <div className="px-5 pb-5">{children}</div>}
  </section>
);

const TopicDetail: React.FC<{ topic: SupplementTopic; onBack: () => void }> = ({ topic, onBack }) => {
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  const isOpen = (k: string) => !closed[k];
  const toggle = (k: string) => setClosed((c) => ({ ...c, [k]: !c[k] }));
  const sec = (k: string, title: string, children: React.ReactNode) => (
    <Section key={k} title={title} open={isOpen(k)} onToggle={() => toggle(k)}>
      {children}
    </Section>
  );

  return (
    <div className="space-y-5">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-black/12 dark:border-white/12 px-3.5 text-xs font-semibold"
      >
        <ArrowLeft className="h-4 w-4" />
        All topics
      </button>

      <div className="space-y-2">
        <CategoryBadge category={topic.category} />
        <h1 className="font-display text-2xl sm:text-3xl font-bold">{topic.title}</h1>
      </div>

      <Disclaimer />

      {topic.warning && (
        <div role="alert" className="flex gap-3 rounded-2xl border-2 border-red-600 bg-red-600/10 p-4">
          <AlertTriangle className="h-5 w-5 shrink-0 text-red-600 dark:text-red-400" />
          <div className="space-y-1">
            <p className="text-sm font-bold text-red-700 dark:text-red-400">Strong warning</p>
            <p className="text-sm leading-relaxed">{topic.warning}</p>
          </div>
        </div>
      )}

      {sec('summary', 'Summary', <p className="text-sm leading-relaxed">{topic.summary}</p>)}
      {sec('what', 'What it is', <p className="text-sm leading-relaxed">{topic.whatItIs}</p>)}
      {sec('facts', 'Established facts', <Bullets items={topic.facts} />)}
      {sec(
        'myths',
        'Myths vs reality',
        <div className="space-y-4">
          {topic.myths.map((m, i) => (
            <div key={i} className="space-y-1.5 text-sm leading-relaxed">
              <p>
                <span className="mr-2 rounded bg-red-600/15 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-red-700 dark:text-red-400">Myth</span>
                {m.myth}
              </p>
              <p>
                <span className="mr-2 rounded bg-[#B7F36B]/40 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider">Reality</span>
                {m.reality}
              </p>
            </div>
          ))}
        </div>,
      )}
      {sec('benefits', 'Benefits', <Bullets items={topic.benefits} />)}
      {sec('short', 'Short-term risks', <Bullets items={topic.shortTermRisks} />)}
      {sec('long', 'Long-term risks', <Bullets items={topic.longTermRisks} />)}
      {sec('safe', 'Safer use & alternatives', <Bullets items={topic.safeUse} />)}
      {sec('doctor', 'When to see a doctor', <Bullets items={topic.seekMedicalAdvice} />)}
      {sec(
        'refs',
        'References',
        <ul className="space-y-3 text-sm leading-relaxed">
          {topic.references.map((r, i) => (
            <li key={i}>
              <p className="font-semibold">{r.title}</p>
              <p className={`text-xs ${MUTED}`}>
                {r.source} · {r.year}
              </p>
              {r.url && (
                <a
                  href={r.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-0.5 inline-flex items-center gap-1 text-xs font-semibold underline"
                >
                  Open source <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </li>
          ))}
        </ul>,
      )}

      <p className={`text-xs ${MUTED}`}>Last reviewed: {topic.lastReviewed}</p>
    </div>
  );
};

export const SupplementEducationPage: React.FC = () => {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const topic = getTopic(selectedId);
  const { setConsumerTab } = useApp();

  if (topic) {
    return <TopicDetail topic={topic} onBack={() => setSelectedId(null)} />;
  }

  return (
    <div className="space-y-6">
      <div>
        <button type="button" onClick={() => setConsumerTab('nutrition')} className="mb-3 inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-black/12 dark:border-white/12 px-3.5 text-xs font-semibold"><ArrowLeft className="h-4 w-4" aria-hidden="true" />Nutrition</button>
        <h1 className="font-display text-2xl sm:text-3xl font-bold">Supplements & performance drugs</h1>
        <p className={`mt-1 text-sm ${MUTED}`}>{HOW_TO_READ.intro}</p>
      </div>

      <Disclaimer />

      {SUPPLEMENT_CATEGORIES.map((cat) => {
        const topics = SUPPLEMENT_TOPICS.filter((t) => t.category === cat);
        if (!topics.length) return null;
        return (
          <section key={cat} className="space-y-3">
            <CategoryBadge category={cat} />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {topics.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSelectedId(t.id)}
                  className={`${CARD} flex flex-col gap-2 p-5 text-left transition hover:border-black/25 dark:hover:border-white/25`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-base font-bold">{t.title}</h2>
                    <ChevronRight className="h-4 w-4 shrink-0" />
                  </div>
                  <p className={`text-sm leading-relaxed ${MUTED}`}>{t.summary}</p>
                </button>
              ))}
            </div>
          </section>
        );
      })}

      <div className={`${CARD} space-y-2 p-5`}>
        <h2 className="font-display text-base font-bold">{HOW_TO_READ.title}</h2>
        <ul className="space-y-1.5 text-sm">
          {HOW_TO_READ.levels.map((l) => (
            <li key={l.label}>
              <span className="font-semibold">{l.label}:</span> <span className={MUTED}>{l.meaning}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
};
