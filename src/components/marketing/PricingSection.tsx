import React, { useState } from 'react';
import { Check, Minus } from 'lucide-react';
import type { PricingConfig } from '../../types/repwise';
import { calculateSubscriptionDisplay } from '../../utils/fitnessMath';

type Cell = boolean | string;
const ROWS: Array<{ group: string; items: Array<[string, Cell, Cell]> }> = [
  {
    group: 'Training',
    items: [
      ['Workout logging, history and personal records', true, true],
      ['Rest timer, set types and supersets', true, true],
      ['Exercise library with front/side demos and filters', true, true],
      ['Saved workout plans', 'Up to 3', 'Unlimited'],
    ],
  },
  {
    group: 'Analytics',
    items: [
      ['Weekly and monthly summary, consistency, calendar', true, true],
      ['Body-weight, goal weight and measurements', true, true],
      ['Muscle distribution, exercise progression, monthly report', false, true],
    ],
  },
  {
    group: 'AI coach',
    items: [
      ['Coaching and general nutrition education', true, true],
      ['Nutrition-aware answers from your food log', false, true],
    ],
  },
  {
    group: 'Nutrition',
    items: [
      ['Basic food, calorie, macro and water tracking, goals, custom foods, food database', true, true],
      ['Meal ideas fitted to your remaining calories and macros, with one-tap logging', 'Up to 3 at a time', 'Up to 8 at a time'],
      ['Pantry-matched meal ideas', false, true],
      ['Barcode and food-photo scanning (daily photo limit)', true, true],
      ['Scan history (saved scanned products)', false, true],
      ['Saved meals / templates and copy yesterday', false, true],
    ],
  },
];

const renderCell = (c: Cell, label: string) =>
  typeof c === 'string' ? (
    <span className="font-medium">{c}</span>
  ) : c ? (
    <>
      <Check className="mx-auto h-4 w-4 text-[#2F6B0A] dark:text-[#B7F36B]" aria-hidden="true" />
      <span className="sr-only">Included in {label}</span>
    </>
  ) : (
    <>
      <Minus className="mx-auto h-4 w-4 text-[#7A847D]" aria-hidden="true" />
      <span className="sr-only">Not included in {label}</span>
    </>
  );

const seg = (active: boolean) =>
  `min-h-[40px] rounded-lg px-4 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4C8A12] dark:focus-visible:outline-[#B7F36B] ${
    active ? 'bg-[#111412] text-white dark:bg-[#B7F36B] dark:text-[#0B0D0C]' : 'text-[#3C443E] dark:text-[#C9D0CA]'
  }`;

function defaultCurrency(): 'USD' | 'NGN' {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone === 'Africa/Lagos' ? 'NGN' : 'USD';
  } catch {
    return 'USD';
  }
}

interface Props {
  pricing: PricingConfig;
  onStartFree: () => void;
  onStartPro: () => void;
}

export const PricingSection: React.FC<Props> = ({ pricing, onStartFree, onStartPro }) => {
  const [currency, setCurrency] = useState<'USD' | 'NGN'>(defaultCurrency);
  const [interval, setIntervalState] = useState<'monthly' | 'yearly'>('yearly');
  const d = calculateSubscriptionDisplay(pricing, currency, interval);
  const monthly = calculateSubscriptionDisplay(pricing, currency, 'monthly');
  const yearly = calculateSubscriptionDisplay(pricing, currency, 'yearly');

  return (
    <section id="pricing" aria-labelledby="pricing-title" className="scroll-mt-16 border-t border-black/8 py-16 dark:border-white/8 lg:py-20">
      <div className="mx-auto max-w-6xl space-y-10 px-5">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-xl space-y-3">
            <p className="font-mono-tabular text-xs uppercase tracking-wider text-[#5A635C] dark:text-[#929B94]">Pricing</p>
            <h2 id="pricing-title" className="font-display text-3xl font-bold leading-tight text-balance">
              Track everything free. Upgrade for depth.
            </h2>
          </div>
          <div className="flex flex-wrap gap-2">
            <div role="group" aria-label="Currency" className="inline-flex gap-1 rounded-xl border border-black/12 p-1 dark:border-white/12">
              {(['USD', 'NGN'] as const).map((c) => (
                <button key={c} type="button" aria-pressed={currency === c} onClick={() => setCurrency(c)} className={seg(currency === c)}>
                  {c === 'USD' ? 'USD $' : 'NGN ₦'}
                </button>
              ))}
            </div>
            <div role="group" aria-label="Billing interval" className="inline-flex gap-1 rounded-xl border border-black/12 p-1 dark:border-white/12">
              <button type="button" aria-pressed={interval === 'monthly'} onClick={() => setIntervalState('monthly')} className={seg(interval === 'monthly')}>
                Monthly
              </button>
              <button type="button" aria-pressed={interval === 'yearly'} onClick={() => setIntervalState('yearly')} className={seg(interval === 'yearly')}>
                Yearly{yearly.savingsPct > 0 ? ` · save ${yearly.savingsPct}%` : ''}
              </button>
            </div>
          </div>
        </div>

        <div className="relative overflow-x-auto rounded-2xl border border-black/10 dark:border-white/10">
          <table className="w-full min-w-[560px] border-collapse text-left text-sm">
            <caption className="sr-only">Free and Pro plan comparison</caption>
            <thead>
              <tr className="align-bottom">
                <th scope="col" className="w-[52%] p-5 font-normal text-[#5A635C] dark:text-[#929B94]">
                  Feature
                </th>
                <th scope="col" className="p-5 text-center">
                  <span className="font-display text-lg font-bold">Free</span>
                  <span className="mt-1 block font-mono-tabular text-2xl font-bold">{currency === 'USD' ? '$0' : '₦0'}</span>
                </th>
                <th scope="col" className="bg-[#F0F4EA] p-5 text-center dark:bg-[#1A201C]">
                  <span className="font-display text-lg font-bold">Pro</span>
                  <span className="mt-1 block font-mono-tabular text-2xl font-bold">{d.formatted}</span>
                  <span className="block text-xs font-normal text-[#5A635C] dark:text-[#929B94]">
                    per {interval === 'yearly' ? 'year' : 'month'}
                    {interval === 'yearly' ? ` (${d.monthlyEquivalent}/mo)` : ''}
                  </span>
                </th>
              </tr>
            </thead>
            {ROWS.map((g) => (
              <tbody key={g.group} className="border-t border-black/10 dark:border-white/10">
                <tr>
                  <th scope="colgroup" colSpan={3} className="px-5 pb-1 pt-4 text-xs font-semibold uppercase tracking-wider text-[#5A635C] dark:text-[#929B94]">
                    {g.group}
                  </th>
                </tr>
                {g.items.map(([label, free, pro]) => (
                  <tr key={label} className="border-t border-black/6 dark:border-white/6">
                    <th scope="row" className="px-5 py-3 font-normal">
                      {label}
                    </th>
                    <td className="px-5 py-3 text-center">{renderCell(free, 'Free')}</td>
                    <td className="bg-[#F0F4EA] px-5 py-3 text-center dark:bg-[#1A201C]">{renderCell(pro, 'Pro')}</td>
                  </tr>
                ))}
              </tbody>
            ))}
            <tfoot>
              <tr className="border-t border-black/10 dark:border-white/10">
                <td className="p-5" />
                <td className="p-5 text-center">
                  <button
                    type="button"
                    onClick={onStartFree}
                    className="min-h-[44px] w-full max-w-[180px] rounded-xl border border-black/20 px-4 text-sm font-semibold transition hover:bg-black/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4C8A12] dark:border-white/20 dark:hover:bg-white/5 dark:focus-visible:outline-[#B7F36B]"
                  >
                    Start free
                  </button>
                </td>
                <td className="bg-[#F0F4EA] p-5 text-center dark:bg-[#1A201C]">
                  <button
                    type="button"
                    onClick={onStartPro}
                    className="min-h-[44px] w-full max-w-[180px] rounded-xl bg-[#B7F36B] px-4 text-sm font-semibold text-[#0B0D0C] transition hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4C8A12] dark:focus-visible:outline-[#B7F36B]"
                  >
                    {pricing.trialDays > 0 ? `Try Pro · ${pricing.trialDays} days` : 'Get Pro'}
                  </button>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
        <p className="text-sm text-[#5A635C] dark:text-[#929B94]">
          Monthly {monthly.formatted} or yearly {yearly.formatted}. {currency === 'USD' ? 'USD billing is processed by Stripe.' : 'NGN billing is processed by Paystack.'}
          {pricing.trialDays > 0 ? ` The ${pricing.trialDays}-day trial is offered once per account.` : ''} Cancel anytime from your profile.
        </p>
      </div>
    </section>
  );
};
