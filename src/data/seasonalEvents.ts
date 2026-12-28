/**
 * Limited-time seasonal events. Each has a fixed start and end date; the challenge and its limited-edition badge
 * exist only for that window. Dates are plain calendar dates in the person's own timezone.
 *
 * Ramadan dates follow astronomical calculation and can differ by a day depending on moon sighting, so the
 * challenge is deliberately gentle (any active day counts, light sessions included) and its copy says the dates are approximate.
 */
export interface SeasonalEvent {
  id: string;
  name: string;
  description: string;
  start: string;
  end: string;
  /** Active days (qualifying workout or verified cardio) needed. */
  target: number;
  glyph: string;
  tag: string;
}

/** Approximate first and last day of Ramadan. */
const RAMADAN: Record<number, [string, string]> = {
  2027: ['2027-02-08', '2027-03-09'],
  2028: ['2028-01-28', '2028-02-26'],
  2029: ['2029-01-16', '2029-02-14'],
  2030: ['2030-01-05', '2030-02-03'],
};

export const FIRST_EVENT_YEAR = 2027;
export const LAST_EVENT_YEAR = 2030;

export function seasonalEvents(): SeasonalEvent[] {
  const out: SeasonalEvent[] = [];
  for (let y = FIRST_EVENT_YEAR; y <= LAST_EVENT_YEAR; y++) {
    out.push({
      id: `newyear-${y}`,
      name: `New Year Kickoff ${y}`,
      description: `Start ${y} with a steady rhythm: be active on 10 days in January. Walks and tracked cardio count, and rest days are built in.`,
      start: `${y}-01-01`,
      end: `${y}-01-31`,
      target: 10,
      glyph: 'sparkles',
      tag: 'New Year',
    });
    const r = RAMADAN[y];
    if (r) {
      out.push({
        id: `ramadan-${y}`,
        name: `Ramadan Rhythm ${y}`,
        description: 'A gentle challenge for Ramadan: be active on 10 days, with any qualifying workout or tracked walk. Train at the time that suits your fasting day. Dates are approximate and follow the calculated calendar.',
        start: r[0],
        end: r[1],
        target: 10,
        glyph: 'moon',
        tag: 'Ramadan',
      });
    }
    out.push({
      id: `summer-${y}`,
      name: `Summer Push ${y}`,
      description: 'Stay moving through the summer months: be active on 30 days between 1 June and 31 August. About two or three days a week is plenty.',
      start: `${y}-06-01`,
      end: `${y}-08-31`,
      target: 30,
      glyph: 'sun',
      tag: 'Summer',
    });
  }
  return out;
}

export const SEASONAL_EVENTS = seasonalEvents();
