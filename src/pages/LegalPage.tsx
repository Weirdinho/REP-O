import React, { useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { LEGAL_DOCS, LEGAL_LAST_UPDATED, LEGAL_REVIEW_NOTICE } from '../data/legal';

const link =
  'rounded-sm underline underline-offset-2 hover:text-[#111412] dark:hover:text-[#F4F6F2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4C8A12] dark:focus-visible:outline-[#B7F36B]';

/** Public, signed-out-friendly page at /privacy and /terms. */
export const LegalPage: React.FC<{ slug: 'privacy' | 'terms' }> = ({ slug }) => {
  const doc = LEGAL_DOCS[slug];
  const other = LEGAL_DOCS[slug === 'privacy' ? 'terms' : 'privacy'];
  const [contact, setContact] = useState<string | null>(null);

  useEffect(() => {
    document.title = `${doc.title} · REPWISE`;
    window.scrollTo(0, 0);
    fetch('/api/account/contact')
      .then((r) => (r.ok ? r.json() : { email: '' }))
      .then((j: { email?: string }) => setContact(j.email || ''))
      .catch(() => setContact(''));
  }, [doc.title]);

  return (
    <div className="min-h-screen bg-[#F6F7F4] text-[#111412] dark:bg-[#0B0D0C] dark:text-[#F4F6F2]">
      <header className="border-b border-black/8 dark:border-white/8">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-5 py-4">
          <a href="/" aria-label="REPWISE home"><BrandLogo /></a>
          <a href="/" className={`inline-flex items-center gap-1.5 text-sm text-[#5A635C] dark:text-[#929B94] ${link}`}>
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to REPWISE
          </a>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-5 py-10">
        <h1 className="font-display text-4xl font-bold leading-tight">{doc.title}</h1>
        <p className="mt-2 text-sm text-[#5A635C] dark:text-[#929B94]">Last updated {LEGAL_LAST_UPDATED}</p>
        <p className="mt-4 rounded-xl border border-black/10 bg-black/[0.03] p-3 text-xs text-[#5A635C] dark:border-white/10 dark:bg-white/[0.04] dark:text-[#929B94]">{LEGAL_REVIEW_NOTICE}</p>
        <p className="mt-6 text-base leading-relaxed">{doc.intro}</p>

        <nav aria-label="Contents" className="mt-6 rounded-xl border border-black/10 p-4 text-sm dark:border-white/10">
          <ol className="grid gap-1.5 sm:grid-cols-2">
            {doc.sections.map((s, i) => (
              <li key={s.id}><a className={`${link} text-[#5A635C] dark:text-[#929B94]`} href={`#${s.id}`}>{i + 1}. {s.title}</a></li>
            ))}
          </ol>
        </nav>

        <div className="mt-8 space-y-8">
          {doc.sections.map((s, i) => (
            <section key={s.id} id={s.id} aria-labelledby={`${s.id}-h`} className="scroll-mt-6">
              <h2 id={`${s.id}-h`} className="font-display text-xl font-bold">{i + 1}. {s.title}</h2>
              {s.body?.map((p) => <p key={p} className="mt-3 leading-relaxed text-[#2B312D] dark:text-[#CBD2CC]">{p}</p>)}
              {s.bullets && (
                <ul className="mt-3 list-disc space-y-2 pl-5 leading-relaxed text-[#2B312D] dark:text-[#CBD2CC]">
                  {s.bullets.map((b) => <li key={b}>{b}</li>)}
                </ul>
              )}
            </section>
          ))}
        </div>

        <div className="mt-10 border-t border-black/8 pt-6 text-sm dark:border-white/8">
          <p>
            <strong>Contact:</strong>{' '}
            {contact === null ? '…' : contact ? <a className={link} href={`mailto:${contact}`}>{contact}</a> : 'The operator’s contact address will be listed here before launch.'}
          </p>
          <p className="mt-3 text-[#5A635C] dark:text-[#929B94]">
            Also read our <a className={link} href={`/${other.slug}`}>{other.title}</a>. You can export or delete your data in Settings under Privacy and data.
          </p>
        </div>
      </main>
    </div>
  );
};

/** Returns the legal page slug for the current address, if any. */
export function legalSlugFromPath(pathname: string): 'privacy' | 'terms' | null {
  const p = pathname.replace(/\/+$/, '');
  return p === '/privacy' ? 'privacy' : p === '/terms' ? 'terms' : null;
}
