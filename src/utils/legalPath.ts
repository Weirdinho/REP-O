/** Returns the legal page slug for an address like /privacy or /terms, if any. Kept tiny so the router can use it without loading the page. */
export function legalSlugFromPath(pathname: string): 'privacy' | 'terms' | null {
  const p = pathname.replace(/\/+$/, '');
  return p === '/privacy' ? 'privacy' : p === '/terms' ? 'terms' : null;
}
