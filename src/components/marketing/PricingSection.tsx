import React, { useState } from 'react';
import type { PricingConfig } from '../../types/repwise';
import { PLAN_TAGLINE } from '../../data/planFeatures';
import { calculateSubscriptionDisplay } from '../../utils/fitnessMath';
import { homeCurrency } from '../../utils/planStatus';
import { PlanComparison } from '../plans/PlanComparison';

const seg = (active: boolean) =>
  `min-h-[40px] rounded-lg px-4 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4C8A12] dark:focus-visible:outline-[#B7F36B] ${
    active ? 'bg-[#111412] text-white dark:bg-[#B7F36B] dark:text-[#0B0D0C]' : 'text-[#3C443E] dark:text-[#C9D0CA]'
  }`;

interface Props {
  pricing: PricingConfig;
  onStartFree: () => void;
  onStartPro: () => void;
}

export const PricingSection: React.FC<Props> = ({ pricing, onStartFree, onStartPro }) => {
  const [currency, setCurrency] = useState<'USD' | 'NGN'>(homeCurrency);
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

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="flex flex-col items-start gap-3 rounded-2xl border border-black/10 p-6 dark:border-white/10">
            <h3 className="font-display text-lg font-bold">Free</h3>
            <p className="font-display text-3xl tabular-nums font-bold">{currency === 'USD' ? '$0' : '₦0'}</p>
            <p className="mb-2 text-sm text-[#5A635C] dark:text-[#A3ACA5]">{PLAN_TAGLINE.free}</p>
            <button type="button" data-enter="start" onClick={onStartFree} className="mt-auto min-h-[48px] w-full rounded-xl px-4 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4C8A12] dark:focus-visible:outline-[#B7F36B] sm:w-auto sm:min-w-[180px] border border-black/20 hover:bg-black/5 dark:border-white/20 dark:hover:bg-white/5">
              Start free
            </button>
          </div>
          <div className="flex flex-col items-start gap-3 rounded-2xl border-2 border-[#4C8A12] bg-[#F7FBF0] p-6 dark:border-[#B7F36B] dark:bg-[#171D16]">
            <h3 className="font-display text-lg font-bold">Pro</h3>
            <p className="font-display text-3xl tabular-nums font-bold">
              {d.formatted} <span className="font-sans text-sm font-medium text-[#5A635C] dark:text-[#A3ACA5]">for {interval === 'yearly' ? `a year, about ${d.monthlyEquivalent} a month` : 'a month'}</span>
            </p>
            <p className="mb-2 text-sm text-[#5A635C] dark:text-[#A3ACA5]">{PLAN_TAGLINE.pro}</p>
            <button type="button" data-enter="trial" onClick={onStartPro} className="mt-auto min-h-[48px] w-full rounded-xl px-4 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4C8A12] dark:focus-visible:outline-[#B7F36B] sm:w-auto sm:min-w-[180px] bg-[#B7F36B] text-[#0B0D0C] hover:brightness-95">
              {pricing.trialDays > 0 ? `Try Pro for ${pricing.trialDays} days` : 'Get Pro'}
            </button>
          </div>
        </div>
        <PlanComparison />
        <p className="text-sm text-[#5A635C] dark:text-[#929B94]">
          Monthly {monthly.formatted} or yearly {yearly.formatted}. {currency === 'USD' ? 'USD billing is processed by Stripe.' : 'NGN billing is processed by Paystack.'}
          {pricing.trialDays > 0 ? ` The ${pricing.trialDays}-day trial is offered once per account.` : ''} Website payments cover one period and do not renew by themselves.
        </p>
      </div>
    </section>
  );
};
