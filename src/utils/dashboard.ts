/** Home dashboard widgets: what exists, the default order, and how a person's own layout is cleaned up. Shared by web, native and the server. */
export const DASHBOARD_WIDGETS = [
  { id: 'week', label: 'This week', hint: 'Sessions, streak and minutes per day' },
  { id: 'coach', label: 'Coach insight', hint: 'One suggestion from your own training' },
  { id: 'recovery', label: 'Recovery', hint: 'How ready you are to train, and your check-in' },
  { id: 'nutrition', label: 'Nutrition', hint: 'Calories and protein left today' },
  { id: 'water', label: 'Water', hint: 'Today’s intake with quick add' },
  { id: 'schedule', label: 'Coming up', hint: 'Your next planned workouts' },
  { id: 'targets', label: 'Next session targets', hint: 'Weights and reps to aim for' },
  { id: 'records', label: 'Recent records', hint: 'Personal bests from the last 30 days' },
  { id: 'recent', label: 'Recent workouts', hint: 'Your last three sessions' },
  { id: 'level', label: 'Level and rewards', hint: 'XP, badges and challenges' },
  { id: 'drills', label: 'Form drills', hint: 'Exercises that match your setup and focus' },
] as const;
export type DashboardWidgetId = (typeof DASHBOARD_WIDGETS)[number]['id'];
export interface DashboardLayout { order: DashboardWidgetId[]; hidden: DashboardWidgetId[] }

const IDS = DASHBOARD_WIDGETS.map((w) => w.id) as DashboardWidgetId[];
const known = (v: unknown): v is DashboardWidgetId => typeof v === 'string' && (IDS as string[]).includes(v);
const list = (v: unknown): DashboardWidgetId[] => (Array.isArray(v) ? [...new Set(v.filter(known))] : []);

/** Shown in full elsewhere (Progress and Exercises), so they are off until someone turns them on in Customise Home. Saved layouts are not touched. */
const OFF_BY_DEFAULT: DashboardWidgetId[] = ['records', 'recent', 'drills'];
export const DEFAULT_LAYOUT: DashboardLayout = { order: [...IDS], hidden: [...OFF_BY_DEFAULT] };

/** Unknown ids are dropped, duplicates removed, and widgets added in a later version appear at their default place. */
export function normalizeLayout(raw: { order?: unknown; hidden?: unknown } | null | undefined): DashboardLayout {
  const order = list(raw?.order);
  for (const [i, id] of IDS.entries()) {
    if (order.includes(id)) continue;
    // Put it after the nearest default predecessor that is present.
    let at = 0;
    for (let k = i - 1; k >= 0; k--) { const p = order.indexOf(IDS[k]); if (p >= 0) { at = p + 1; break; } }
    order.splice(at, 0, id);
  }
  return { order, hidden: raw && Array.isArray(raw.hidden) ? list(raw.hidden) : [...OFF_BY_DEFAULT] };
}
export const visibleWidgets = (l: DashboardLayout): DashboardWidgetId[] => l.order.filter((id) => !l.hidden.includes(id));

/** Swaps a widget with its neighbour (dir -1 = up, 1 = down). */
export function moveWidget(l: DashboardLayout, id: DashboardWidgetId, dir: -1 | 1): DashboardLayout {
  const i = l.order.indexOf(id), j = i + dir;
  if (i < 0 || j < 0 || j >= l.order.length) return l;
  const order = [...l.order];
  [order[i], order[j]] = [order[j], order[i]];
  return { ...l, order };
}
export const toggleWidget = (l: DashboardLayout, id: DashboardWidgetId): DashboardLayout =>
  ({ ...l, hidden: l.hidden.includes(id) ? l.hidden.filter((x) => x !== id) : [...l.hidden, id] });
