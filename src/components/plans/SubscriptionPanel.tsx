import React, { useEffect, useState } from 'react';
import { leaveFor } from '../../utils/navHistory';
import { Check, CreditCard, Info } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { PLAN_TAGLINE, findPlanFeature, type PlanFeatureId } from '../../data/planFeatures';
import type { Entitlement } from '../../types/billing';
import type { PaymentRecord, User } from '../../types/repwise';
import { apiRequest } from '../../utils/api';
import { calculateSubscriptionDisplay } from '../../utils/fitnessMath';
import { BILLED_THROUGH, homeCurrency, planStatus } from '../../utils/planStatus';
import { ModalSheet } from '../ModalSheet';
import { PlanComparison } from './PlanComparison';

const CARD = 'rounded-2xl border border-black/10 bg-white dark:border-white/10 dark:bg-[#151917]';
const MUTED = 'text-[#5A635C] dark:text-[#A3ACA5]';
const HIGHLIGHTS: { free: PlanFeatureId[]; pro: PlanFeatureId[] } = {
  free: ['workout_logging', 'next_targets', 'food_log', 'coach'],
  pro: ['coach_nutrition', 'stalled_lifts', 'strength_history', 'saved_plans'],
};

const Choice = <T extends string>({ label, value, options, onChange }: { label: string; value: T; options: Array<[T, string]>; onChange: (v: T) => void }) => (
  <div role="group" aria-label={label} className="inline-flex rounded-xl border border-black/12 p-1 dark:border-white/12">
    {options.map(([v, text]) => (
      <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)} className={`min-h-[40px] rounded-lg px-3.5 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-[#4C8A12] dark:focus-visible:outline-[#B7F36B] ${value === v ? 'bg-[#111412] text-white dark:bg-[#B7F36B] dark:text-[#0B0D0C]' : MUTED}`}>{text}</button>
    ))}
  </div>
);

/** The subscription section: what you have now, what Pro costs, and every difference between the plans. */
export const SubscriptionPanel: React.FC = () => {
  const { user, setUser, pricing, integrations, notify, planLimits } = useApp();
  const [currency, setCurrency] = useState<'USD' | 'NGN'>(homeCurrency);
  const [interval, setIntervalChoice] = useState<'monthly' | 'yearly'>('yearly');
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [entitlement, setEntitlement] = useState<Entitlement | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [checkingOut, setCheckingOut] = useState(false);

  const isPro = user?.planTier === 'pro';
  useEffect(() => {
    let off = false;
    apiRequest<{ payments: PaymentRecord[]; entitlement?: Entitlement }>('/api/subscriptions/me')
      .then((r) => { if (!off) { setPayments(r.payments); setEntitlement(r.entitlement ?? null); } })
      .catch(() => {});
    return () => { off = true; };
  }, [isPro]);

  // Naira is paid through Paystack and US dollars through Stripe, matching the currency choice.
  const subscribe = async () => {
    setMessage(null);
    setCheckingOut(true);
    try {
      const r = await apiRequest<{ checkoutUrl: string }>('/api/subscriptions/checkout', { method: 'POST', body: JSON.stringify({ provider: currency === 'NGN' ? 'paystack' : 'stripe', interval }) });
      // Payment happens on the provider's page; access is granted once it is confirmed.
      leaveFor(r.checkoutUrl);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Checkout is not available right now.');
      setCheckingOut(false);
    }
  };

  const cancel = async () => {
    try {
      const r = await apiRequest<{ user: User }>('/api/subscriptions/cancel', { method: 'POST' });
      setUser(r.user);
      setConfirmCancel(false);
      notify(r.user.planTier === 'pro' ? 'Cancelled. You keep Pro until your paid time ends.' : 'You are now on the Free plan.', 'info');
      if (r.user.planTier === 'pro') setEntitlement((e) => (e ? { ...e, status: 'cancelled', willRenew: false } : e));
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not cancel subscription.', 'error');
    }
  };

  const d = calculateSubscriptionDisplay(pricing, currency, interval), yearly = calculateSubscriptionDisplay(pricing, currency, 'yearly');
  const end = entitlement?.until ?? (isPro ? user?.proUntil : undefined), until = end ? new Date(end).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }) : null;
  const status = entitlement ? planStatus(entitlement, until) : { label: isPro ? 'Active' : 'Free', tone: isPro ? 'accent' as const : 'muted' as const, line: isPro && until ? `Access until ${until}.` : null };
  const inStore = entitlement?.source === 'app_store' || entitlement?.source === 'play_store';
  const keepsTime = Boolean(user?.proUntil && user.billingInterval && user.subscriptionStatus !== 'trial');
  const ready = currency === 'NGN' ? integrations.paystackConfigured : integrations.stripeConfigured;
  const highlights = (plan: 'free' | 'pro') => (
    <ul className="space-y-2.5 text-sm">
      {HIGHLIGHTS[plan].map((id) => findPlanFeature(id, planLimits)?.feature).map((f) => f && (
        <li key={f.id} className="flex items-start gap-2.5"><Check className="mt-0.5 h-4 w-4 shrink-0 text-[#4C8A12] dark:text-[#B7F36B]" strokeWidth={3} aria-hidden="true" /><span><span className="font-semibold">{f.name}.</span> <span className={MUTED}>{f[plan].text}</span></span></li>
      ))}
    </ul>
  );

  return (
    <div className="space-y-8">
      <section aria-labelledby="plan-now" className={`${CARD} flex flex-wrap items-center justify-between gap-x-6 gap-y-3 p-5`}>
        <div className="min-w-0 flex-1 basis-64">
          <p className={`text-sm ${MUTED}`}>Your plan</p>
          <h2 id="plan-now" className="flex flex-wrap items-center gap-x-3 gap-y-1 font-display text-2xl font-bold">
            {isPro ? 'REPWISE Pro' : 'REPWISE Free'}
            {status.label !== 'Free' && <span className={`rounded-full px-2.5 py-1 font-sans text-xs font-bold ${status.tone === 'accent' ? 'bg-[#B7F36B] text-[#0B0D0C]' : status.tone === 'danger' ? 'bg-red-500/15 text-red-700 dark:text-red-300' : 'bg-black/8 dark:bg-white/10'}`}>{status.label}</span>}
          </h2>
          <p className={`mt-1 text-sm ${MUTED}`}>
            {status.line ?? PLAN_TAGLINE[isPro ? 'pro' : 'free']}
            {isPro && entitlement && BILLED_THROUGH[entitlement.source] ? ` ${entitlement.source === 'trial' || entitlement.source === 'granted' ? `${BILLED_THROUGH[entitlement.source]}.` : `Billed through ${BILLED_THROUGH[entitlement.source]}.`}` : ''}
          </p>
        </div>
        {isPro && (inStore ? (
          entitlement?.manageUrl ? <a className="inline-flex min-h-[44px] items-center rounded-xl border border-black/15 px-4 text-sm font-semibold dark:border-white/15" href={entitlement.manageUrl} target="_blank" rel="noreferrer">Manage in {BILLED_THROUGH[entitlement.source]}</a> : <p className={`text-sm ${MUTED}`}>Change or cancel it in your store account.</p>
        ) : status.label !== 'Ends soon' && <button type="button" onClick={() => setConfirmCancel(true)} className="min-h-[44px] rounded-xl px-3 text-sm font-semibold text-red-700 underline-offset-4 hover:underline dark:text-red-400">Cancel Pro</button>)}
      </section>

      <section aria-labelledby="plan-prices" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h2 id="plan-prices" className="font-display text-xl font-bold">{isPro ? 'What you have with each plan' : 'Choose your plan'}</h2>
          <div className="flex flex-wrap gap-2">
            <Choice label="Currency" value={currency} onChange={setCurrency} options={[['NGN', 'NGN ₦'], ['USD', 'USD $']]} />
            <Choice label="Billing period" value={interval} onChange={setIntervalChoice} options={[['monthly', 'Monthly'], ['yearly', `Yearly${yearly.savingsPct > 0 ? `, save ${yearly.savingsPct}%` : ''}`]]} />
          </div>
        </div>
        {message && <div role="alert" className="flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-sm"><Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /><span>{message}</span></div>}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_1.15fr]">
          <article className={`${CARD} order-2 space-y-4 p-5 sm:p-6 lg:order-1`}>
            <div className="flex items-center justify-between gap-3"><h3 className="font-display text-lg font-bold">Free</h3>{!isPro && <span className={`text-sm font-semibold ${MUTED}`}>Your plan</span>}</div>
            <p className="font-display text-3xl tabular-nums font-bold">{currency === 'NGN' ? '₦0' : '$0'}</p>
            <p className={`text-sm ${MUTED}`}>{PLAN_TAGLINE.free}</p>
            {highlights('free')}
          </article>
          <article className="order-1 flex flex-col gap-4 rounded-2xl border-2 border-[#4C8A12] bg-[#F7FBF0] p-5 dark:border-[#B7F36B] dark:bg-[#171D16] sm:p-6 lg:order-2">
            <div className="flex items-center justify-between gap-3"><h3 className="font-display text-lg font-bold">Pro</h3>{isPro && <span className="text-sm font-semibold">Your plan</span>}</div>
            <div>
              <p className="font-display text-3xl tabular-nums font-bold">{d.formatted} <span className={`font-sans text-sm font-medium ${MUTED}`}>for {interval === 'yearly' ? 'a year' : 'a month'}</span></p>
              {interval === 'yearly' && <p className={`mt-1 text-sm ${MUTED}`}>About {d.monthlyEquivalent} a month</p>}
            </div>
            <p className={`text-sm ${MUTED}`}>{PLAN_TAGLINE.pro}</p>
            {highlights('pro')}
            {!isPro && (
              <div className="mt-auto space-y-2.5 pt-1">
                <button type="button" onClick={subscribe} disabled={checkingOut} aria-busy={checkingOut} className="inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-[#B7F36B] px-4 text-base font-bold text-[#0B0D0C] transition hover:brightness-95 active:scale-[0.99] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4C8A12] dark:focus-visible:outline-white">
                  <CreditCard className="h-5 w-5" aria-hidden="true" />{checkingOut ? 'Opening checkout…' : `Get Pro for ${d.formatted}`}
                </button>
                <p className={`text-center text-xs leading-relaxed ${MUTED}`}>
                  {ready ? `One payment for ${interval === 'yearly' ? '12 months' : 'one month'} through ${currency === 'NGN' ? 'Paystack' : 'Stripe'}. It does not renew by itself.` : `Checkout in ${currency === 'NGN' ? 'naira' : 'dollars'} is not available yet.`}
                </p>
              </div>
            )}
          </article>
        </div>
      </section>

      <section aria-labelledby="plan-compare" className="space-y-3">
        <h2 id="plan-compare" className="font-display text-xl font-bold">Everything in Free and Pro</h2>
        <PlanComparison />
      </section>

      <section aria-labelledby="plan-payments" className={`${CARD} space-y-3 p-5`}>
        <h2 id="plan-payments" className="font-display text-base font-bold">Payment history</h2>
        {payments.length === 0 ? <p className={`text-sm ${MUTED}`}>No payments on this account.</p> : (
          <ul className="divide-y divide-black/8 text-sm dark:divide-white/8">
            {payments.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 py-3">
                <div><p className="font-semibold">{p.planLabel}</p><p className={`text-xs ${MUTED}`}>{p.provider.toUpperCase()} · {p.createdAt.slice(0, 10)}</p></div>
                <span className="font-mono-tabular font-bold">{p.currency === 'NGN' ? `₦${p.amount.toLocaleString()}` : `$${p.amount}`} · {p.status}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {confirmCancel && (
        <ModalSheet title="Cancel REPWISE Pro?" role="alertdialog" onClose={() => setConfirmCancel(false)}>
          <div className="space-y-4">
            <p className={`text-sm ${MUTED}`}>
              {keepsTime ? `Your paid Pro access stays until ${new Date(user!.proUntil!).toLocaleDateString()}. After that the Free limits apply. ` : 'Pro ends now and the Free limits apply. '}
              Your workouts, food log and measurements are kept, and so is every plan you have saved. You can add new plans again once you have fewer than {planLimits.savedPlans}.
            </p>
            <div className="flex gap-2.5">
              <button type="button" onClick={() => setConfirmCancel(false)} className="min-h-[44px] flex-1 rounded-xl border border-black/15 text-sm font-semibold dark:border-white/15">Keep Pro</button>
              <button type="button" onClick={cancel} className="min-h-[44px] flex-1 rounded-xl bg-red-600 text-sm font-semibold text-white">Cancel Pro</button>
            </div>
          </div>
        </ModalSheet>
      )}
    </div>
  );
};
