import React, { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { findPlanFeature, isDifferent } from '../../data/planFeatures';
import { calculateSubscriptionDisplay } from '../../utils/fitnessMath';
import { homeCurrency } from '../../utils/planStatus';
import { ModalSheet } from '../ModalSheet';
import { BTN_PRIMARY, MUTED } from '../nutrition/ui';
import { AccessMark, PlanComparison, PlanPair } from './PlanComparison';

/**
 * Explains one Pro feature where the person met it, on top of the screen they are using: closing it leaves everything as it was. Opened only by a tap
 * (`openPro('feature_id')`), never by itself.
 */
export const ProSheet: React.FC = () => {
  const { proFeature, closePro, planLimits, exercises, user, pricing, setConsumerTab } = useApp();
  const [all, setAll] = useState(false);
  React.useEffect(() => setAll(false), [proFeature]);
  const found = proFeature ? findPlanFeature(proFeature, planLimits, exercises.filter((e) => e.isPro).map((e) => e.name)) : null;
  if (!found) return null;
  const { feature, category } = found, isPro = user?.planTier === 'pro';
  const related = category.features.filter((f) => f.id !== feature.id && isDifferent(f)), price = calculateSubscriptionDisplay(pricing, homeCurrency(), 'yearly');
  return (
    <ModalSheet
      title={feature.name}
      onClose={closePro}
      footer={isPro ? undefined : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm"><span className="font-bold">{price.monthlyEquivalent} a month</span> <span className={`block text-xs ${MUTED}`}>{price.formatted} for a year. Monthly is also available.</span></p>
          <button type="button" onClick={() => { closePro(); setConsumerTab('pricing'); }} className={`${BTN_PRIMARY} max-sm:w-full`}>See plans and prices <ArrowRight className="h-4 w-4" aria-hidden="true" /></button>
        </div>
      )}
    >
      <div className="space-y-5">
        {feature.why && <p className="text-[15px] leading-relaxed">{feature.why}</p>}
        <PlanPair feature={feature} />
        {isPro && <p className="text-sm font-semibold">You have REPWISE Pro, so this is included.</p>}
        {!all && related.length > 0 && (
          <div className="space-y-2.5">
            <h3 className="text-sm font-bold">Also different in {category.id === 'coach' ? category.name : category.name.toLowerCase()}</h3>
            <ul className="space-y-2.5">{related.map((f) => <li key={f.id} className="flex items-start gap-2.5 text-sm"><AccessMark access={f.pro.access} /><span><span className="font-semibold">{f.name}.</span> <span className={MUTED}>{f.pro.text}</span></span></li>)}</ul>
          </div>
        )}
        <button type="button" aria-expanded={all} onClick={() => setAll((v) => !v)} className="min-h-[44px] text-sm font-semibold underline underline-offset-4">{all ? 'Hide the full comparison' : 'Compare everything in Free and Pro'}</button>
        {all && <PlanComparison narrow openCategory={category.id} />}
      </div>
    </ModalSheet>
  );
};
