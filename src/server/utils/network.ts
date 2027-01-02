/**
 * Where a request comes from, for limits and the security log.
 *
 * On Render every request passes Cloudflare and then Render's own proxies. `X-Forwarded-For` arrives as "<whatever the visitor wrote>, visitor,
 * Cloudflare, Render", so Express (trusting one proxy) sees one of Render's private addresses: every visitor would share one limit. Cloudflare
 * puts the visitor's address into `CF-Connecting-IP` and refuses requests that bring their own, and Render's services cannot be reached around it.
 * That header is believed only on Render. Anywhere else a visitor could write it, so the address Express works out is used.
 */
import { isIP } from 'node:net';
import type { Request } from 'express';

const onRender = () => process.env.RENDER === 'true';
const plain = (ip: string) => ip.trim().replace(/^::ffff:(?=\d+\.)/i, '');

export function clientIp(req: Pick<Request, 'ip' | 'headers'>): string {
  const cf = req.headers?.['cf-connecting-ip'];
  if (onRender() && typeof cf === 'string' && isIP(plain(cf))) return plain(cf);
  return plain(req.ip ?? '') || 'unknown';
}

/** Which of the two was used for this request. */
export const clientIpSource = (req: Pick<Request, 'ip' | 'headers'>): 'cloudflare' | 'proxy' => (onRender() && isIP(plain(String(req.headers?.['cf-connecting-ip'] ?? ''))) ? 'cloudflare' : 'proxy');

/** One household or phone gets a whole /64 of IPv6 addresses and could use a new one for every request, so those count as one. */
export function networkOf(ip: string): string {
  if (isIP(ip) !== 6) return ip;
  const [head, tail = ''] = ip.toLowerCase().split('%')[0].split('::'), h = head ? head.split(':') : [], t = tail ? tail.split(':') : [];
  const all = ip.includes('::') ? [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t] : h;
  return `${all.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, '')).join(':')}::/64`;
}
export const networkOfRequest = (req: Pick<Request, 'ip' | 'headers'>): string => networkOf(clientIp(req));
