/**
 * The on-screen keyboard lies over the page on iPhones and on Android: nothing fixed to the bottom knows about it. This measures how much of the
 * bottom it covers and puts that into `--kb`, which sheets and messages add to their distance from the edge (index.css). Zero without a keyboard.
 */
export function watchKeyboard(): () => void {
  const v = window.visualViewport, root = document.documentElement;
  if (!v) return () => undefined;
  let last = 0;
  const on = () => {
    // Pinch-zoom also makes the visible part smaller, and browser bars come and go: neither is a keyboard.
    const covered = v.scale > 1.05 ? 0 : Math.round(window.innerHeight - v.height - v.offsetTop), kb = covered > 120 ? covered : 0;
    if (kb === last) return;
    last = kb;
    root.style.setProperty('--kb', `${kb}px`);
    // The field that is being typed in stays visible inside a sheet that just became shorter.
    const field = document.activeElement;
    if (kb && field instanceof HTMLElement && field.closest('[data-sheet-panel]')) requestAnimationFrame(() => field.scrollIntoView({ block: 'nearest' }));
  };
  v.addEventListener('resize', on);
  v.addEventListener('scroll', on);
  on();
  return () => { v.removeEventListener('resize', on); v.removeEventListener('scroll', on); };
}
