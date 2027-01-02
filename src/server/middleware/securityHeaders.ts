import type { NextFunction, Request, Response } from 'express';

/**
 * Builds the Content-Security-Policy. Scripts, styles and fonts come from this site only.
 * Inline styles are allowed because React sets style attributes. `extraConnect` adds the monitoring ingest host.
 */
export function buildCsp(extraConnect: string[] = []): string {
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    "img-src 'self' data: blob: https:",
    `connect-src ${["'self'", ...extraConnect].join(' ')}`,
    "media-src 'self' blob: https:",
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    'report-uri /api/csp-report',
  ].join('; ');
}

/**
 * For everything under /api: data, and the three small pages that are opened from a link (a shared workout, stopping the weekly email). None of
 * them needs a script, so none can run, whatever ends up in one.
 */
export const API_CSP = "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";

/** Hosts the browser may send error reports to. Wildcards cover Sentry's regional ingest domains. */
export const SENTRY_CONNECT = ['https://*.ingest.sentry.io', 'https://*.ingest.us.sentry.io', 'https://*.ingest.de.sentry.io'];

export function securityHeaders(opts: { production: boolean; cspMode?: string }) {
  const csp = buildCsp(SENTRY_CONNECT);
  const header = opts.cspMode === 'off' ? null : opts.cspMode === 'report-only' ? 'Content-Security-Policy-Report-Only' : 'Content-Security-Policy';
  return (req: Request, res: Response, next: NextFunction): void => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    // Location (GPS cardio) stays available to this site only. Food photos use the phone's own camera app, so no page needs camera access.
    res.setHeader('Permissions-Policy', 'camera=(), geolocation=(self), microphone=(), payment=(), usb=(), interest-cohort=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    const https = req.secure || req.headers['x-forwarded-proto'] === 'https';
    if (opts.production && https) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    if (req.path.startsWith('/api/')) {
      res.setHeader('Content-Security-Policy', API_CSP);
      // Personal data: no browser, phone or proxy keeps a copy. The few routes that may be kept say so themselves.
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    } else if (opts.production && header) {
      // The Vite dev server needs inline scripts, so the policy for pages is production-only.
      res.setHeader(header, https ? `${csp}; upgrade-insecure-requests` : csp);
    }
    next();
  };
}
