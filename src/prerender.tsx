/** The public pages as plain HTML, made at build time (scripts/prerender.mjs), so that visitors and search engines see them before any script has run. */
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AppContext } from './context/AppContext';
import { SEED_EXERCISES } from './data/exercises';
import { DEFAULT_PRICING } from './data/pricing';
import { DEFAULT_PLAN_LIMITS } from './data/planFeatures';
import { LegalPage } from './pages/LegalPage';
import { WelcomePage } from './pages/WelcomePage';

/** What somebody sees who has never been here. The exercises make the page as high as the live one, so nothing moves when that takes over; prices and counts come from the server once the app runs. */
const visitor = { user: null, exercises: SEED_EXERCISES, featuredPlan: null, pricing: DEFAULT_PRICING, planLimits: DEFAULT_PLAN_LIMITS, theme: 'dark', toggleTheme() {}, integrations: {} } as unknown as React.ContextType<typeof AppContext>;
const page = (content: React.ReactNode) => renderToStaticMarkup(<AppContext.Provider value={visitor}>{content}</AppContext.Provider>);

export const pages = (): Record<string, { title?: string; html: string }> => ({
  welcome: { html: page(<WelcomePage />) },
  privacy: { title: 'Privacy Policy · REPWISE', html: page(<LegalPage slug="privacy" />) },
  terms: { title: 'Terms of Service · REPWISE', html: page(<LegalPage slug="terms" />) },
});
