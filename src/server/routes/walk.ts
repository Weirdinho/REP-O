/** Lists every API route with the names of its guards, for the access test and the robustness check. Not used at runtime. */
import type { Router } from 'express';
import { API_ROUTES } from './index.ts';
import { optionalUser, requireAdmin, requireFullAdmin, requireUser } from '../middleware/auth.ts';

export interface RouteInfo { method: string; path: string; user: boolean; admin: boolean; fullAdmin: boolean; optional: boolean }
interface Layer { handle: unknown; route?: { path: string | string[]; methods: Record<string, boolean>; stack: Layer[] }; regexp?: RegExp }

export function listRoutes(): RouteInfo[] {
  const out: RouteInfo[] = [];
  const walk = (prefix: string, router: Router, inherited: unknown[]) => {
    const guards = [...inherited];
    for (const l of (router as unknown as { stack: Layer[] }).stack) {
      if (!l.route) {
        const nested = (l.handle as { stack?: Layer[] }).stack;
        if (nested) throw new Error(`Nested router under ${prefix}: add it to API_ROUTES instead.`);
        guards.push(l.handle);
        continue;
      }
      const all = [...guards, ...l.route.stack.map((x) => x.handle)];
      for (const p of [l.route.path].flat()) for (const method of Object.keys(l.route.methods)) {
        out.push({ method: method.toUpperCase(), path: `${prefix}${p === '/' ? '' : p}`, user: all.includes(requireUser), admin: all.includes(requireAdmin), fullAdmin: all.includes(requireFullAdmin), optional: all.includes(optionalUser) });
      }
    }
  };
  for (const [prefix, router] of API_ROUTES) walk(prefix, router, []);
  return out;
}
