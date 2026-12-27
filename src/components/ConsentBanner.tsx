import React, { useSyncExternalStore } from 'react';
import { getConsent, isTelemetryConfigured, setConsent, subscribeTelemetry } from '../utils/telemetry/web';

/**
 * One-time choice about product analytics and error reports. Shown only when the operator has configured
 * those services and the person has not chosen yet. "No thanks" is as prominent as "Allow".
 */
export const ConsentBanner: React.FC = () => {
  const choice = useSyncExternalStore(subscribeTelemetry, () => `${getConsent()}|${isTelemetryConfigured()}`, () => 'null|false');
  const [consent, configured] = choice.split('|');
  if (consent !== 'null' || configured !== 'true') return null;
  const btn = 'min-h-[40px] flex-1 rounded-xl px-4 text-xs font-semibold sm:flex-none';
  return (
    <div role="dialog" aria-label="Privacy choices" className="fixed inset-x-3 bottom-3 z-[60] mx-auto max-w-xl rounded-2xl border border-black/10 bg-white p-4 shadow-xl dark:border-white/10 dark:bg-[#151918]">
      <p className="text-xs leading-relaxed text-[#38403A] dark:text-[#C9D0CA]">
        Help us improve REPWISE? We can record which features are used and send error reports. Never your workout notes, food entries,
        measurements, messages or payment details. You can change this any time in Profile, Preferences. See the{' '}
        <a className="underline" href="/privacy" target="_blank" rel="noopener">Privacy Policy</a>.
      </p>
      <div className="mt-3 flex gap-2 sm:justify-end">
        <button type="button" className={`${btn} border border-black/15 dark:border-white/15`} onClick={() => setConsent(false)}>No thanks</button>
        <button type="button" className={`${btn} bg-[#B7F36B] text-[#0B0D0C]`} onClick={() => setConsent(true)}>Allow</button>
      </div>
    </div>
  );
};
