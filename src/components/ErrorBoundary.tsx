import React from 'react';
import { reportWebError } from '../monitoring';
import { dismissSplash } from '../utils/launch';

interface State { failed: boolean }

/** Last line of defence: a crash in any screen shows a recoverable message instead of a blank page. */
export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    dismissSplash();
    reportWebError(error, info.componentStack ?? undefined);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24, background: '#0B0D0C', color: '#F4F6F2', fontFamily: 'system-ui, sans-serif' }}>
        <div style={{ maxWidth: 420, textAlign: 'center' }}>
          <h1 style={{ fontSize: 22, margin: '0 0 8px' }}>Something went wrong</h1>
          <p style={{ color: '#B9C0BA', lineHeight: 1.5, margin: '0 0 20px' }}>REPWISE hit an unexpected problem. Your saved workouts are safe. Reload to carry on.</p>
          <button type="button" onClick={() => window.location.reload()} style={{ background: '#B7F36B', color: '#0B0D0C', border: 0, borderRadius: 12, padding: '12px 18px', fontWeight: 700, fontSize: 15, cursor: 'pointer', minHeight: 44 }}>Reload</button>
        </div>
      </div>
    );
  }
}
