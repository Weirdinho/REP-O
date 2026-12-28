import type { NextFunction, Request, Response } from 'express';

/**
 * Builds the Content-Security-Policy. The site loads its own scripts only; the one external origin is Google Fonts.
 * Inline styles are allowed because React sets style attributes. `extraConnect` adds the monitoring ingest host.
 */
export function buildCsp(extraConnect: string[] = []): string {
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob: https:",
    `connect-src ${["'self'", ...extraConnect].join(' ')}`,
    "media-src 'self' blob: https:",
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
    'report-uri /api/csp-report',
  ].join('; ');
}

/** Hosts the browser may send error reports to. Wildcards cover Sentry's regional ingest domains. */
export const SENTRY_CONNECT = ['https://*.ingest.sentry.io', 'https://*.ingest.us.sentry.io', 'https://*.ingest.de.sentry.io'];

export function securityHeaders(opts: { production: boolean; cspMode?: string }) {
  const csp = buildCsp(SENTRY_CONNECT);
  const header = opts.cspMode === 'off' ? null : opts.cspMode === 'report-only' ? 'Content-Security-Policy-Report-Only' : 'Content-Security-Policy';
  return (req: Request, res: Response, next: NextFunction): void => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    // Camera (barcode and food photos) and location (GPS cardio) stay available to this site only.
    res.setHeader('Permissions-Policy', 'camera=(self), geolocation=(self), microphone=(), payment=(), usb=(), interest-cohort=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    if (opts.production && (req.secure || req.headers['x-forwarded-proto'] === 'https')) {
      res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
    }
    // The CSP is for browser pages; the Vite dev server needs inline scripts, so it is production-only.
    if (opts.production && header && !req.path.startsWith('/api/')) res.setHeader(header, csp);
    next();
  };
}
