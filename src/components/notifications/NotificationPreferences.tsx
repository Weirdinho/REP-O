import React, { useEffect, useMemo, useState } from 'react';
import { BellRing, Lock } from 'lucide-react';
import { apiRequest } from '../../utils/api';
import { SkeletonRows } from '../Skeleton';
import { useApp } from '../../context/AppContext';
import { NOTIFICATION_CATEGORIES, type NotificationCategory, type NotificationPreferences as Prefs } from '../../types/engagement.ts';
import { BTN_PRIMARY, CARD, ErrorState, INPUT, MUTED, errMsg } from '../nutrition/ui';
import { CategoryIcon } from './categoryMeta';
import { browserNotifications } from './store';

const FALLBACK_ZONES = ['UTC', 'Africa/Lagos', 'Africa/Nairobi', 'Africa/Johannesburg', 'Europe/London', 'Europe/Paris', 'Europe/Berlin', 'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles', 'America/Sao_Paulo', 'Asia/Dubai', 'Asia/Kolkata', 'Asia/Singapore', 'Asia/Tokyo', 'Australia/Sydney', 'Pacific/Auckland'];

function zoneList(current: string): string[] {
  let zones: string[] = [];
  try {
    const f = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf;
    if (f) zones = f('timeZone');
  } catch {
    zones = [];
  }
  if (!zones.length) zones = FALLBACK_ZONES;
  const set = new Set(zones);
  set.add('UTC');
  if (current) set.add(current);
  return [...set].sort();
}

const Toggle: React.FC<{ checked: boolean; disabled?: boolean; onChange: (v: boolean) => void; labelledBy: string; describedBy?: string }> = ({ checked, disabled, onChange, labelledBy, describedBy }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-labelledby={labelledBy}
    aria-describedby={describedBy}
    disabled={disabled}
    onClick={() => onChange(!checked)}
    className="group inline-flex h-11 w-14 shrink-0 items-center justify-center disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-[#B7F36B] rounded-xl"
  >
    <span className={`relative inline-block h-6 w-11 rounded-full transition ${checked ? 'bg-[#B7F36B]' : 'bg-black/20 dark:bg-white/20'} ${disabled ? 'opacity-60' : ''}`}>
      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${checked ? 'left-[22px]' : 'left-0.5'}`} />
    </span>
  </button>
);

export const NotificationPreferences: React.FC = () => {
  const { notify } = useApp();
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [saved, setSaved] = useState<Prefs | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [perm, setPerm] = useState(browserNotifications.permission());
  const [browserOn, setBrowserOn] = useState(browserNotifications.enabled());

  const load = () => {
    setError(null);
    apiRequest<{ preferences: Prefs }>('/api/notifications/preferences')
      .then((r) => {
        setPrefs(r.preferences);
        setSaved(r.preferences);
      })
      .catch((e) => setError(errMsg(e, 'Could not load your notification settings.')));
  };
  useEffect(load, []);

  const zones = useMemo(() => zoneList(prefs?.timezone ?? ''), [prefs?.timezone]);
  const dirty = prefs && saved && JSON.stringify({ ...prefs, disabled: [...prefs.disabled].sort() }) !== JSON.stringify({ ...saved, disabled: [...saved.disabled].sort() });

  if (error) return <ErrorState message={error} onRetry={load} />;
  if (!prefs) return <SkeletonRows rows={6} picture={false} label="Loading settings" className={CARD} />;

  const toggle = (id: NotificationCategory, on: boolean) =>
    setPrefs({ ...prefs, disabled: on ? prefs.disabled.filter((d) => d !== id) : [...new Set([...prefs.disabled, id])] });

  const save = async () => {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(prefs.reminderTime)) {
      notify('Enter the reminder time as HH:MM.', 'error');
      return;
    }
    setSaving(true);
    try {
      const res = await apiRequest<{ preferences: Prefs }>('/api/notifications/preferences', {
        method: 'PUT',
        body: JSON.stringify({ disabled: prefs.disabled, reminderTime: prefs.reminderTime, timezone: prefs.timezone, pushEnabled: prefs.pushEnabled, quietHours: prefs.quietHours, weeklyDigest: prefs.weeklyDigest }),
      });
      setPrefs(res.preferences);
      setSaved(res.preferences);
      notify('Notification settings saved.', 'success');
    } catch (e) {
      notify(errMsg(e, 'Could not save your settings.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const enableBrowser = async () => {
    const p = await browserNotifications.request();
    setPerm(p);
    setBrowserOn(browserNotifications.enabled());
    if (p === 'denied') notify('Your browser blocked notifications. You can allow them in the site settings.', 'info');
  };
  const disableBrowser = () => {
    browserNotifications.setEnabled(false);
    setBrowserOn(false);
  };

  return (
    <div className="space-y-5" id="notification-settings">
      <section className={`${CARD} p-5 space-y-3`} aria-labelledby="np-cats">
        <h2 id="np-cats" className="font-display text-lg font-bold">What you get notified about</h2>
        <ul className="divide-y divide-black/8 dark:divide-white/8">
          {NOTIFICATION_CATEGORIES.map((c) => {
            const on = c.locked ? true : !prefs.disabled.includes(c.id);
            return (
              <li key={c.id} className="flex items-center gap-3 py-2.5">
                <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-black/5 text-[#5A635C] dark:bg-white/8 dark:text-[#929B94]">
                  <CategoryIcon category={c.id} />
                </span>
                <div className="min-w-0 flex-1">
                  <p id={`np-l-${c.id}`} className="text-sm font-semibold">{c.label}</p>
                  <p id={`np-d-${c.id}`} className={`text-xs ${MUTED}`}>
                    {c.description}
                    {c.locked && (
                      <span className="mt-0.5 flex items-center gap-1">
                        <Lock className="h-3 w-3" aria-hidden="true" /> Always on: account and billing notices can't be switched off.
                      </span>
                    )}
                  </p>
                </div>
                <Toggle checked={on} disabled={c.locked} onChange={(v) => toggle(c.id, v)} labelledBy={`np-l-${c.id}`} describedBy={`np-d-${c.id}`} />
              </li>
            );
          })}
        </ul>
      </section>

      <section className={`${CARD} p-5 space-y-4`} aria-labelledby="np-time">
        <h2 id="np-time" className="font-display text-lg font-bold">Reminder time and timezone</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="np-reminder" className={`text-xs font-medium ${MUTED}`}>Workout reminder time</label>
            <input id="np-reminder" type="time" value={prefs.reminderTime} onChange={(e) => setPrefs({ ...prefs, reminderTime: e.target.value })} className={`${INPUT} font-mono-tabular`} />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="np-tz" className={`text-xs font-medium ${MUTED}`}>Timezone</label>
            <select id="np-tz" value={prefs.timezone} onChange={(e) => setPrefs({ ...prefs, timezone: e.target.value })} className={`${INPUT} bg-white dark:bg-[#151917]`}>
              {zones.map((z) => (
                <option key={z} value={z}>{z}</option>
              ))}
            </select>
            <p className={`text-[11px] ${MUTED}`}>
              This device is on {(() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return 'an unknown timezone'; } })()}. Reminders, streaks and leaderboard days follow the timezone you save here.
            </p>
          </div>
        </div>
      </section>

      <section className={`${CARD} p-5 space-y-4`} aria-labelledby="np-push">
        <h2 id="np-push" className="font-display text-lg font-bold">Phone notifications and quiet hours</h2>
        <p className={`text-xs ${MUTED}`}>
          Push notifications go to the REPWISE app on your phone. Outside billing and account notices, you get at most one push a day and three a week, and none during quiet hours. Everything still appears here in your notification list.
        </p>
        <div className="flex items-center gap-3">
          <p id="np-push-l" className="min-w-0 flex-1 text-sm font-semibold">Send push notifications to my phone</p>
          <Toggle checked={prefs.pushEnabled} onChange={(v) => setPrefs({ ...prefs, pushEnabled: v })} labelledBy="np-push-l" />
        </div>
        <div className="flex items-center gap-3">
          <p id="np-quiet-l" className="min-w-0 flex-1 text-sm font-semibold">Quiet hours</p>
          <Toggle checked={prefs.quietHours.enabled} onChange={(v) => setPrefs({ ...prefs, quietHours: { ...prefs.quietHours, enabled: v } })} labelledBy="np-quiet-l" />
        </div>
        {prefs.quietHours.enabled && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="np-qs" className={`text-xs font-medium ${MUTED}`}>From</label>
              <input id="np-qs" type="time" value={prefs.quietHours.start} onChange={(e) => setPrefs({ ...prefs, quietHours: { ...prefs.quietHours, start: e.target.value } })} className={`${INPUT} font-mono-tabular`} />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="np-qe" className={`text-xs font-medium ${MUTED}`}>Until</label>
              <input id="np-qe" type="time" value={prefs.quietHours.end} onChange={(e) => setPrefs({ ...prefs, quietHours: { ...prefs.quietHours, end: e.target.value } })} className={`${INPUT} font-mono-tabular`} />
            </div>
          </div>
        )}
      </section>

      <section className={`${CARD} p-5 space-y-3`} aria-labelledby="np-digest">
        <h2 id="np-digest" className="font-display text-lg font-bold">Weekly summary email</h2>
        <p className={`text-xs ${MUTED}`}>A short email on Monday morning with last week's workouts, cardio and records. It is only sent if you trained, and every email has a one-click unsubscribe. Off until you turn it on.</p>
        <div className="flex items-center gap-3">
          <p id="np-digest-l" className="min-w-0 flex-1 text-sm font-semibold">Email me a weekly summary</p>
          <Toggle checked={prefs.weeklyDigest} onChange={(v) => setPrefs({ ...prefs, weeklyDigest: v })} labelledBy="np-digest-l" />
        </div>
        <button type="button" onClick={save} disabled={saving || !dirty} className={BTN_PRIMARY}>
          {saving ? 'Saving…' : 'Save settings'}
        </button>
      </section>

      <section className={`${CARD} p-5 space-y-3`} aria-labelledby="np-browser">
        <h2 id="np-browser" className="font-display text-lg font-bold">Browser notifications</h2>
        <p className={`text-xs ${MUTED}`}>
          Show a browser notification when something new arrives while REPWISE is open in a background tab. This does not work when REPWISE is closed; there is no background push yet.
        </p>
        {perm === 'unsupported' ? (
          <p className="text-sm">Your browser does not support notifications.</p>
        ) : perm === 'denied' ? (
          <p className="text-sm">Notifications are blocked for this site in your browser settings. Allow them there to turn this on.</p>
        ) : browserOn ? (
          <button type="button" onClick={disableBrowser} className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-black/12 px-4 text-xs font-semibold dark:border-white/12">
            <BellRing className="h-4 w-4 text-[#B7F36B]" aria-hidden="true" /> Turn off browser notifications
          </button>
        ) : (
          <button type="button" onClick={() => void enableBrowser()} className={BTN_PRIMARY}>
            <BellRing className="h-4 w-4" aria-hidden="true" /> Show browser notifications
          </button>
        )}
      </section>
    </div>
  );
};
