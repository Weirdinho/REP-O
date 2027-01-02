import React from 'react';
import { BrandLogo } from '../BrandLogo';

interface Props {
  onStart: () => void;
  onLogin: () => void;
  onAdmin: () => void;
  signedIn: boolean;
}

const link =
  'rounded-sm text-[#5A635C] hover:text-[#111412] dark:text-[#929B94] dark:hover:text-[#F4F6F2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4C8A12] dark:focus-visible:outline-[#B7F36B]';

export const MarketingFooter: React.FC<Props> = ({ onStart, onLogin, onAdmin, signedIn }) => (
  <footer className="border-t border-black/8 py-12 dark:border-white/8">
    <div className="mx-auto grid grid-cols-1 max-w-6xl gap-10 px-5 text-sm sm:grid-cols-2 lg:grid-cols-4">
      <div className="space-y-3 sm:col-span-2">
        <BrandLogo />
        <p className="max-w-sm text-[#5A635C] dark:text-[#929B94]">Visual strength training: see the movement, log the work, understand the progress.</p>
      </div>
      <nav aria-label="Product">
        <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider">Product</h2>
        <ul className="space-y-2">
          <li><a className={link} href="#demo">Exercise demos</a></li>
          <li><a className={link} href="#features">Features</a></li>
          <li><a className={link} href="#coach">AI coach</a></li>
          <li><a className={link} href="#pricing">Pricing</a></li>
          <li><a className={link} href="#faq">FAQ</a></li>
        </ul>
      </nav>
      <nav aria-label="Account">
        <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider">Account</h2>
        <ul className="space-y-2">
          <li><button type="button" data-enter="start" className={link} onClick={onStart}>{signedIn ? 'Open app' : 'Start free'}</button></li>
          {!signedIn && <li><button type="button" data-enter="login" className={link} onClick={onLogin}>Log in</button></li>}
          <li><button type="button" className={link} onClick={onAdmin}>Admin portal</button></li>
        </ul>
      </nav>
    </div>
    <div className="mx-auto mt-10 max-w-6xl border-t border-black/8 px-5 pt-6 text-xs text-[#5A635C] dark:border-white/8 dark:text-[#929B94]">
      <p className="mb-2 flex flex-wrap gap-x-5 gap-y-1">
        <a className={link} href="/privacy">Privacy Policy</a>
        <a className={link} href="/terms">Terms of Service</a>
      </p>
      © {new Date().getFullYear()} REPWISE. General fitness information, not medical advice.
    </div>
  </footer>
);
