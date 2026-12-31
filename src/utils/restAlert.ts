/** What happens when rest ends in the browser: a short two-note chime, a vibration, and a notification if the tab is in the background. */
const KEY = 'repwise:rest-sound';
let audio: AudioContext | null = null;

export const restSoundOn = (): boolean => { try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; } };
export const setRestSound = (on: boolean): void => { try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* the choice just is not remembered */ } };

/** Browsers only allow sound after a tap, so this is called when a set is ticked. */
export function primeRestSound(): void {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx || !restSoundOn()) return;
    audio ??= new Ctx();
    if (audio.state === 'suspended') void audio.resume();
  } catch { /* sound is optional */ }
}

function chime(): void {
  if (!audio || audio.state !== 'running') return;
  const t0 = audio.currentTime;
  for (const [i, hz] of [784, 1047].entries()) {
    const osc = audio.createOscillator(), gain = audio.createGain(), t = t0 + i * 0.16;
    osc.frequency.value = hz;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.18, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    osc.connect(gain).connect(audio.destination);
    osc.start(t);
    osc.stop(t + 0.32);
  }
}

export const canAskRestNotice = (): boolean => typeof Notification !== 'undefined' && Notification.permission === 'default';
export const askRestNotice = async (): Promise<boolean> => { try { return (await Notification.requestPermission()) === 'granted'; } catch { return false; } };

export function announceRestDone(next: string): void {
  try { if (restSoundOn()) chime(); } catch { /* optional */ }
  try { navigator.vibrate?.([120, 80, 120]); } catch { /* optional */ }
  try {
    if (document.visibilityState !== 'hidden' || typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    const opts = { body: next, tag: 'repwise-rest', icon: '/pwa-192x192.png' };
    // Android browsers only allow notifications through the service worker.
    void navigator.serviceWorker?.getRegistration().then((r) => (r ? r.showNotification('Rest is over', opts) : void new Notification('Rest is over', opts)));
  } catch { /* optional */ }
}
