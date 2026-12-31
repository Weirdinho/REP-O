import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { initWebMonitoring } from './monitoring.ts';
import { showSplash } from './utils/launch.ts';

showSplash();
initWebMonitoring();

// Canonical URL from the serving origin (kept out of index.html so the page needs no inline script).
const canonical = document.createElement('link');
canonical.rel = 'canonical';
canonical.href = `${location.origin}/`;
document.head.appendChild(canonical);

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
}

// A tab that was open during a deploy asks for files that are gone. Reload once to get the new version; saved drafts survive a reload.
window.addEventListener('vite:preloadError', (event) => {
  const KEY = 'repwise:reloaded-for-update';
  try {
    if (Date.now() - Number(sessionStorage.getItem(KEY) ?? 0) < 60_000) return; // still failing: let the error screen explain
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    return;
  }
  event.preventDefault();
  window.location.reload();
});

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);
