import React from 'react';
import { keysOf } from '../utils/shortcuts';

export const isMac = (): boolean => /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

/** The keys of a shortcut, for people with a keyboard. Decoration: the shortcut is announced through aria-keyshortcuts or in the help sheet. */
export const Kbd: React.FC<{ id: string; className?: string }> = ({ id, className = '' }) => (
  <span aria-hidden="true" className={`hidden shrink-0 items-center gap-1 [@media(hover:hover)_and_(pointer:fine)]:inline-flex ${className}`}>
    {keysOf(id, isMac()).map((k) => <kbd key={k} className="min-w-5 rounded-md border border-current/25 px-1.5 py-0.5 text-center font-sans text-[11px] font-semibold leading-none">{k}</kbd>)}
  </span>
);
