import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useApp, type ConsumerTab } from '../context/AppContext';
import { undoRemoval } from '../utils/removals';
import { KeyReader, SHORTCUTS } from '../utils/shortcuts';
import { Kbd } from './Kbd';
import { ModalSheet, anySheetOpen } from './ModalSheet';

const CommandMenu = React.lazy(() => import('./CommandMenu').then((m) => ({ default: m.CommandMenu })));
/** Fetched when somebody is about to open it. */
export const expectMenu = (): void => void import('./CommandMenu').catch(() => undefined);

const KEY = 'repwise_single_keys';
const singleOn = (): boolean => { try { return localStorage.getItem(KEY) !== '0'; } catch { return true; } };
const typing = (t: EventTarget | null): boolean => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && !/^(checkbox|radio|range|button|submit)$/.test((t as HTMLInputElement).type ?? ''));

/** The command menu, the keyboard shortcuts and their help. Mounted once, in the shell of the signed-in app. */
export const Shortcuts: React.FC<{ menu: boolean; setMenu: (open: boolean) => void }> = ({ menu, setMenu }) => {
  const { openTab, setConsumerTab, activeWorkoutPlan, consumerTab } = useApp();
  const [help, setHelp] = useState(false);
  const [single, setSingle] = useState(singleOn);
  const reader = useRef(new KeyReader());
  const training = !!activeWorkoutPlan;

  const act = useCallback((id: string): boolean => {
    if (id.startsWith('go:')) { if (!training) setConsumerTab(id.slice(3) as ConsumerTab); return !training; }
    switch (id) {
      case 'menu': setMenu(true); return true;
      case 'help': setHelp(true); return true;
      case 'undo': return undoRemoval();
      case 'food': if (!training) openTab('nutrition', { section: 'add' }); return !training;
      case 'search': {
        const box = [...document.querySelectorAll<HTMLInputElement>('main input[type="search"]')].find((e) => e.offsetParent);
        if (box) { box.focus(); box.select(); } else if (!training) setMenu(true); else return false;
        return true;
      }
      default: {
        // The same button the finger would press, so there is one way for things to happen.
        const b = document.querySelector<HTMLButtonElement>(`main [data-shortcut="${id}"]:not(:disabled)`);
        if (!training || !b) return false;
        b.click(); b.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        return true;
      }
    }
  }, [training, setConsumerTab, openTab, setMenu]);

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || e.repeat) return;
      const mod = e.metaKey || e.ctrlKey, inField = typing(e.target);
      if (inField && !(mod && e.key.toLowerCase() === 'k')) return;
      const id = reader.current.read({ key: e.key, mod, alt: e.altKey, shift: e.shiftKey && mod }, e.timeStamp, single);
      // While something is open on top, only closing it makes sense.
      if (!id || (anySheetOpen() && id !== 'undo')) return;
      if (act(id)) e.preventDefault();
    };
    document.addEventListener('keydown', on);
    return () => document.removeEventListener('keydown', on);
  }, [act, single]);

  // Leaving the page (Back) takes the menu with it.
  useEffect(() => { setMenu(false); setHelp(false); }, [consumerTab, training, setMenu]);

  const groups = ['Anywhere', 'Go to', 'While training'] as const;
  return (
    <>
      {menu && <React.Suspense fallback={null}><CommandMenu onClose={() => setMenu(false)} onHelp={() => setHelp(true)} /></React.Suspense>}
      {help && (
        <ModalSheet title="Keyboard shortcuts" onClose={() => setHelp(false)}>
          <div className="space-y-5">
            {groups.map((g) => (
              <section key={g} aria-label={g}>
                <h3 className="text-sm font-bold">{g}</h3>
                <dl className="mt-1 divide-y divide-black/8 dark:divide-white/8">
                  {SHORTCUTS.filter((s) => s.group === g).map((s) => <div key={s.id} className="flex min-h-[40px] items-center justify-between gap-4 text-sm"><dt>{s.label}</dt><dd><span className="sr-only">{s.keys.map((k) => (k === 'Mod' ? 'Control or Command' : k)).join(' then ')}</span><Kbd id={s.id} className="!inline-flex" /></dd></div>)}
                </dl>
              </section>
            ))}
            <label className="flex min-h-[44px] cursor-pointer items-start gap-3 border-t border-black/8 pt-4 text-sm dark:border-white/8">
              <input type="checkbox" checked={single} onChange={(e) => { setSingle(e.target.checked); try { localStorage.setItem(KEY, e.target.checked ? '1' : '0'); } catch { /* for this visit only */ } }} className="mt-0.5 h-5 w-5 accent-[#7BB52F]" />
              <span><span className="font-semibold">Shortcuts with a single key</span><span className="block text-[13px] text-[#5A635C] dark:text-[#929B94]">Turn this off if letters pressed by accident get in your way. Those with Ctrl or Command keep working.</span></span>
            </label>
          </div>
        </ModalSheet>
      )}
    </>
  );
};
