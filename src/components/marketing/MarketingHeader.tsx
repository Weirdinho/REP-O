import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Menu, Moon, Sun, X } from 'lucide-react';
import { BrandLogo } from '../BrandLogo';

const LINKS = [
  { href: '#demo', label: 'Exercise demos' },
  { href: '#features', label: 'Features' },
  { href: '#coach', label: 'AI coach' },
  { href: '#pricing', label: 'Pricing' },
  { href: '#faq', label: 'FAQ' },
];

interface Props {
  onStart: () => void;
  onLogin: () => void;
  signedIn: boolean;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
}

const linkCls =
  'rounded-md text-sm font-medium text-[#5A635C] hover:text-[#111412] dark:text-[#929B94] dark:hover:text-[#F4F6F2] transition';
const focusCls =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4C8A12] dark:focus-visible:outline-[#B7F36B]';

export const MarketingHeader: React.FC<Props> = ({ onStart, onLogin, signedIn, theme, onToggleTheme }) => {
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        btnRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <header className="sticky top-0 z-30 border-b border-black/8 bg-[#F6F7F4] pt-[var(--sat)] dark:border-white/8 dark:bg-[#0B0D0C]">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-3">
        <a href="#top" aria-label="REPWISE home" className={`rounded-md ${focusCls}`}>
          <BrandLogo />
        </a>

        <nav aria-label="Primary" className="hidden items-center gap-7 lg:flex">
          {LINKS.map((l) => (
            <a key={l.href} href={l.href} className={`${linkCls} ${focusCls}`}>
              {l.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            className={`inline-flex h-10 w-10 items-center justify-center rounded-xl text-[#5A635C] hover:text-[#111412] dark:text-[#929B94] dark:hover:text-[#F4F6F2] ${focusCls}`}
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
          </button>
          {!signedIn && (
            <button type="button" data-enter="login" onClick={onLogin} className={`hidden min-h-[40px] px-3 sm:inline-flex items-center ${linkCls} ${focusCls}`}>
              Log in
            </button>
          )}
          <button
            type="button"
            data-enter="start"
            onClick={onStart}
            className={`inline-flex min-h-[40px] items-center gap-2 whitespace-nowrap rounded-xl bg-[#B7F36B] px-4 py-2 text-sm font-semibold text-[#0B0D0C] transition hover:brightness-95 ${focusCls}`}
          >
            {signedIn ? 'Open app' : 'Start free'}
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            ref={btnRef}
            type="button"
            className={`inline-flex h-10 w-10 items-center justify-center rounded-xl border border-black/12 dark:border-white/12 lg:hidden ${focusCls}`}
            aria-expanded={open}
            aria-controls="mobile-nav"
            aria-label={open ? 'Close menu' : 'Open menu'}
            onClick={() => setOpen((o) => !o)}
          >
            {open ? <X className="h-4 w-4" aria-hidden="true" /> : <Menu className="h-4 w-4" aria-hidden="true" />}
          </button>
        </div>
      </div>

      {open && (
        <nav id="mobile-nav" aria-label="Primary mobile" className="border-t border-black/8 px-5 pb-4 pt-2 dark:border-white/8 lg:hidden">
          <ul className="flex flex-col">
            {LINKS.map((l) => (
              <li key={l.href}>
                <a
                  href={l.href}
                  onClick={() => setOpen(false)}
                  className={`flex min-h-[48px] items-center border-b border-black/6 text-base font-medium dark:border-white/6 ${focusCls}`}
                >
                  {l.label}
                </a>
              </li>
            ))}
            {!signedIn && (
              <li>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onLogin();
                  }}
                  className={`flex min-h-[48px] w-full items-center text-base font-medium ${focusCls}`}
                >
                  Log in
                </button>
              </li>
            )}
          </ul>
        </nav>
      )}
    </header>
  );
};
