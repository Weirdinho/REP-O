import type { OilLevel } from '../../types/nutrition';
import { OIL_HINT } from '../../utils/nutritionMath';
import { MUTED } from './ui';

const LABEL: Record<OilLevel, string> = { less: 'Less oil', usual: 'Usual', more: 'More oil' };

/** For dishes where the cook's oil changes the calories most. */
export function OilChoice({ value, onChange }: { value: OilLevel; onChange: (v: OilLevel) => void }) {
  return (
    <div className="space-y-2">
      <p id="oil-l" className={`text-xs font-medium ${MUTED}`}>How oily was it?</p>
      <div role="radiogroup" aria-labelledby="oil-l" className="grid grid-cols-3 gap-2">
        {(['less', 'usual', 'more'] as const).map((o) => <button key={o} type="button" role="radio" aria-checked={value === o} onClick={() => onChange(o)} className={`min-h-[44px] rounded-xl border px-2 text-xs font-semibold ${value === o ? 'border-[#B7F36B] bg-[#B7F36B] text-[#0B0D0C]' : 'border-black/12 hover:border-[#B7F36B] dark:border-white/12'}`}>{LABEL[o]}</button>)}
      </div>
      {value !== 'usual' && <p className={`text-xs ${MUTED}`}>{OIL_HINT} {value === 'more' ? 'added' : 'taken off, up to half of the fat'}.</p>}
    </div>
  );
}
