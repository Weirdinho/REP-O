import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { initWebMonitoring } from './monitoring.ts';
import { watchKeyboard } from './utils/keyboard.ts';
import { showSplash } from './utils/launch.ts';
import { watchForUpdate } from './utils/update.ts';

showSplash();
watchKeyboard();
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

watchForUpdate();

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);
