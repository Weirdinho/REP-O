import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Activity, Bot, CalendarPlus, Dumbbell, Droplets, HeartPulse, Home, Keyboard, Library, Moon, Pill, Play, Search, Sun, Trophy, User as UserIcon, Utensils, Video, Bell, CreditCard, type LucideIcon } from 'lucide-react';
import { useApp, type ConsumerTab } from '../context/AppContext';
import { lastAnswer } from '../utils/answers';
import { apiRequest } from '../utils/api';
import { setCoachAsk, setCoachFrom } from '../utils/coachAsk';
import { find, type Findable } from '../utils/commandSearch';
import { SHORTCUTS } from '../utils/shortcuts';
import { browserStorage, loadDraft } from '../utils/workoutDraft';
import { markResumeRequest } from '../utils/workoutResume';
import type { TodayResponse } from '../types/today';
import { FigureThumb } from './figure/FigureThumb';
import { Kbd } from './Kbd';
import { ModalSheet } from './ModalSheet';

interface Command extends Findable { id: string; icon?: LucideIcon; exerciseId?: string; note?: string; keys?: string; run: () => void }
interface Group { title: string; items: Command[] }

const PLACES: Array<[ConsumerTab, string, LucideIcon, string, string?]> = [
  ['home', 'Home', Home, 'today dashboard'],
  ['workouts', 'Workouts', Dumbbell, 'plans training'],
  ['cardio', 'Cardio & mobility', HeartPulse, 'run walk ride cycle stretch'],
  ['progress', 'Progress', Activity, 'statistics history weight overview'],
  ['progress', 'Strength', Activity, 'records lifts one rep max', 'strength'],
  ['progress', 'Body map', Activity, 'muscles volume sets', 'bodymap'],
  ['progress', 'Recovery', Activity, 'rest readiness', 'recovery'],
  ['progress', 'Weekly review', Activity, 'summary', 'review'],
  ['nutrition', 'Nutrition', Utensils, 'food diary calories macros protein'],
  ['nutrition', 'Meal plan', Utensils, 'food week', 'plan'],
  ['nutrition', 'Meal ideas', Utensils, 'recipes food', 'ideas'],
  ['nutrition', 'Nutrition goals', Utensils, 'calories target', 'goals'],
  ['exercises', 'Exercises', Library, 'library form'],
  ['explore', 'Videos', Video, 'reels tutorials'],
  ['learn', 'Supplements guide', Pill, 'creatine protein caffeine'],
  ['coach', 'AI Coach', Bot, 'chat ask question'],
  ['community', 'Community', Trophy, 'challenges friends level'],
  ['community', 'Badges', Trophy, 'achievements', 'badges'],
  ['community', 'Leaderboard', Trophy, 'ranking', 'leaderboard'],
  ['notifications', 'Notifications', Bell, 'inbox'],
  ['profile', 'Profile & settings', UserIcon, 'account units theme password'],
  ['pricing', 'Subscription', CreditCard, 'pro plan billing price'],
];

/** One place to find everything: type a few letters, press Enter. Opened with Ctrl or Command and K, from the menu on a computer and from More on a phone. */
export const CommandMenu: React.FC<{ onClose: () => void; onHelp: () => void }> = ({ onClose, onHelp }) => {
  const { user, plans, exercises, theme, toggleTheme, openTab, setConsumerTab, openExerciseDetail, startWorkoutPlan, consumerTab, notify } = useApp();
  const [query, setQuery] = useState('');
  const [at, setAt] = useState(0);
  const listId = useId(), list = useRef<HTMLDivElement>(null);

  const all = useMemo(() => {
    const decision = lastAnswer<TodayResponse>('/api/today')?.decision, todays = decision?.workout ? plans.find((p) => p.id === decision.workout!.planId) : undefined, draft = user ? loadDraft(browserStorage(), user.id) : null;
    const actions: Command[] = [
      ...(draft ? [{ id: 'resume', title: `Continue ${draft.plan.title}`, words: 'resume workout unfinished', icon: Play, run: () => { markResumeRequest(draft.plan.id); startWorkoutPlan(draft.plan); } }] : []),
      ...(todays && !draft ? [{ id: 'today', title: `Start today's workout`, note: todays.title, words: `train ${todays.title}`, icon: Play, run: () => startWorkoutPlan(todays) }] : []),
      { id: 'food', title: 'Log food', words: 'add eat meal diary breakfast lunch dinner snack', icon: Utensils, keys: 'food', run: () => openTab('nutrition', { section: 'add' }) },
      { id: 'water', title: 'Add 250 ml of water', words: 'drink log glass', icon: Droplets, run: () => {
        const d = new Date(), date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        apiRequest<{ ml: number }>('/api/nutrition/water', { method: 'PUT', body: JSON.stringify({ date, deltaMl: 250 }) }).then((r) => notify(`250 ml added. ${(r.ml / 1000).toFixed(2)} L today.`, 'success')).catch((e) => notify(e instanceof Error ? e.message : 'Could not add the water.', 'error'));
      } },
      { id: 'cardio', title: 'Start a cardio session', words: 'run walk ride gps timer', icon: HeartPulse, run: () => openTab('cardio', { section: 'start' }) },
      { id: 'plan', title: 'New workout plan', words: 'create build generate programme', icon: CalendarPlus, run: () => openTab('workouts', { section: 'new' }) },
      { id: 'theme', title: theme === 'dark' ? 'Use the light theme' : 'Use the dark theme', words: 'appearance colour mode switch', icon: theme === 'dark' ? Sun : Moon, run: toggleTheme },
      { id: 'keys', title: 'Keyboard shortcuts', words: 'help keys', icon: Keyboard, keys: 'help', run: onHelp },
    ];
    const places: Command[] = PLACES.map(([tab, title, icon, words, section]) => ({ id: `go-${title}`, title, words, icon, keys: section ? undefined : SHORTCUTS.find((s) => s.id === `go:${tab}`)?.id, run: () => (section ? openTab(tab, { section }) : setConsumerTab(tab)) }));
    const saved: Command[] = plans.map((p) => ({ id: `plan-${p.id}`, title: `Start ${p.title}`, words: `${p.split} train workout`, note: `${p.exercises.length} exercises`, icon: Play, run: () => startWorkoutPlan(p) }));
    const moves: Command[] = exercises.map((e) => ({ id: `ex-${e.id}`, title: e.name, words: `${e.muscleGroup} ${e.equipment}`, note: e.muscleGroup, exerciseId: e.id, run: () => openExerciseDetail(e.id) }));
    return { actions, places, saved, moves };
  }, [user, plans, exercises, theme, toggleTheme, openTab, setConsumerTab, openExerciseDetail, startWorkoutPlan, notify, onHelp]);

  const q = query.trim();
  const groups: Group[] = useMemo(() => {
    const out: Group[] = [
      { title: 'Do', items: find(q, all.actions, 8) },
      { title: 'Your plans', items: find(q, all.saved, q ? 5 : 3) },
      { title: 'Go to', items: find(q, all.places, q ? 6 : 99) },
      ...(q ? [{ title: 'Exercises', items: find(q, all.moves, 8) }] : []),
    ];
    if (q.length > 2) out.push({ title: 'Ask', items: [{ id: 'ask', title: `Ask the AI Coach: “${q}”`, icon: Bot, run: () => { setCoachAsk(q); setCoachFrom(consumerTab); setConsumerTab('coach'); } }] });
    return out.filter((g) => g.items.length);
  }, [q, all, consumerTab, setConsumerTab]);
  const flat = groups.flatMap((g) => g.items), here = Math.min(at, flat.length - 1), optionId = (i: number) => `${listId}-${i}`;
  useEffect(() => { list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [here, q]);

  const run = (c: Command | undefined) => { if (!c) return; onClose(); c.run(); };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    const to = e.key === 'ArrowDown' ? (here + 1) % flat.length : e.key === 'ArrowUp' ? (here - 1 + flat.length) % flat.length : e.key === 'Home' && !q ? 0 : e.key === 'End' && !q ? flat.length - 1 : null;
    if (to !== null && flat.length) { e.preventDefault(); setAt(to); }
    else if (e.key === 'Enter') { e.preventDefault(); run(flat[here]); }
  };

  let i = -1;
  return (
    <ModalSheet title="Search REPWISE" onClose={onClose}>
      {/* A fixed height: the dialog must not jump while the list gets shorter. */}
      <div className="flex h-[min(60dvh,26rem)] flex-col gap-3">
        <div className="relative shrink-0">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5A635C] dark:text-[#929B94]" aria-hidden="true" />
          <input
            data-autofocus
            type="text"
            role="combobox"
            aria-label="Search for an exercise, a plan, a page or something to do"
            aria-expanded="true"
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={flat.length ? optionId(here) : undefined}
            autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="go"
            placeholder="Exercise, plan, page or action"
            value={query}
            onChange={(e) => { setQuery(e.target.value); setAt(0); }}
            onKeyDown={onKey}
            className="min-h-[48px] w-full rounded-xl border border-black/15 bg-transparent pl-10 pr-3.5 text-base focus:border-[#3d6b0f] focus:outline-none dark:border-white/15 dark:focus:border-[#B7F36B]"
          />
        </div>
        <p className="sr-only" role="status">{q ? `${flat.length} ${flat.length === 1 ? 'result' : 'results'}` : ''}</p>
        <div ref={list} id={listId} role="listbox" aria-label="Results" className="-mx-2 min-h-0 flex-1 overflow-y-auto overscroll-contain px-2">
          {!flat.length && <p className="py-10 text-center text-sm text-[#5A635C] dark:text-[#929B94]">Nothing found for “{q}”. Try fewer letters.</p>}
          {groups.map((g) => (
            <div key={g.title} role="group" aria-label={g.title} className="pb-2">
              <p aria-hidden="true" className="px-3 pb-1 pt-2 text-xs font-semibold text-[#5A635C] dark:text-[#929B94]">{g.title}</p>
              {g.items.map((c) => {
                const n = ++i, on = n === here, Icon = c.icon;
                return (
                  <div
                    key={c.id}
                    id={optionId(n)}
                    role="option"
                    aria-selected={on}
                    onPointerMove={(e) => { if (e.pointerType === 'mouse' && !on) setAt(n); }}
                    onClick={() => run(c)}
                    className={`flex min-h-[48px] cursor-pointer items-center gap-3 rounded-xl px-3 text-sm ${on ? 'bg-[#B7F36B] text-[#0B0D0C]' : ''}`}
                  >
                    {c.exerciseId ? <FigureThumb id={c.exerciseId} size={36} /> : Icon && <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />}
                    <span className="min-w-0 flex-1 truncate font-semibold">{c.title}</span>
                    {c.note && <span className={`max-w-[45%] shrink-0 truncate text-xs ${on ? '' : 'text-[#5A635C] dark:text-[#929B94]'}`}>{c.note}</span>}
                    {c.keys && <Kbd id={c.keys} />}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </ModalSheet>
  );
};
