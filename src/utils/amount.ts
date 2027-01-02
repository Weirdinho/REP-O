/**
 * A number the person changes by tapping (+250 ml). It moves with every tap; the server hears about it in the background, one request at a time, with
 * the taps made meanwhile added up. If a request fails, what it carried is taken back off the screen and can be tried again. Shared by both clients.
 */
export interface Level { ml: number; goalMl: number }
const MOST = 10_000, PER_REQUEST = 5000;
const within = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

export class TappedAmount {
  private sending = 0;
  private waiting = 0;
  private busy = false;
  constructor(private known: Level, private o: { send: (deltaMl: number) => Promise<Level>; show: (l: Level) => void; failed: (err: unknown, lostMl: number) => void }) {}

  get shown(): Level { return { ...this.known, ml: within(this.known.ml + this.sending + this.waiting, 0, MOST) }; }
  /** A newer value from the server. Taps that are still on their way stay on top of it. */
  learn(l: Level): void { this.known = l; this.o.show(this.shown); }

  add(deltaMl: number): void {
    const from = this.shown.ml, real = within(from + deltaMl, 0, MOST) - from;
    if (!real) return;
    this.waiting += real;
    this.o.show(this.shown);
    if (!this.busy) void this.run();
  }
  private async run(): Promise<void> {
    this.busy = true;
    while (this.waiting) {
      this.sending = within(this.waiting, -PER_REQUEST, PER_REQUEST);
      this.waiting -= this.sending;
      try {
        this.known = await this.o.send(this.sending);
        this.sending = 0;
      } catch (err) {
        const lost = this.sending + this.waiting;
        this.sending = this.waiting = 0;
        this.o.failed(err, lost);
      }
      this.o.show(this.shown);
    }
    this.busy = false;
  }
}
