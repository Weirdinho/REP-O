import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import type { BodyMeasurement } from '../../types/repwise';
import { apiRequest } from '../../utils/api';
import { fromLen, fromW, lUnit, toW, wUnit } from '../../utils/units';
import { ModalSheet } from '../ModalSheet';
import { BTN_PRIMARY, INPUT } from '../nutrition/ui';

const TAPE = [['waistCm', 'Waist'], ['chestCm', 'Chest'], ['armCm', 'Arm'], ['thighCm', 'Thigh']] as const;

/** Log body weight and, optionally, tape measurements. */
export const MeasurementSheet: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { user, setMeasurements, notify } = useApp();
  const [weight, setWeight] = useState(String(toW(user?.profile.weightKg ?? 75)));
  const [tape, setTape] = useState<Record<(typeof TAPE)[number][0], string>>({ waistCm: '', chestCm: '', armCm: '', thighCm: '' });
  const [saving, setSaving] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const body = { weightKg: fromW(Number(weight)), ...Object.fromEntries(TAPE.filter(([k]) => tape[k]).map(([k]) => [k, fromLen(Number(tape[k]))])) };
      setMeasurements((await apiRequest<{ measurements: BodyMeasurement[] }>('/api/progress/measurement', { method: 'POST', body: JSON.stringify(body) })).measurements);
      notify('Body measurement logged.', 'success');
      onClose();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to log measurement.', 'error');
      setSaving(false);
    }
  };

  return (
    <ModalSheet title="Log body measurements" onClose={onClose}>
      <form onSubmit={(e) => void save(e)} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <label className="col-span-2 space-y-1 text-xs font-medium">Body weight ({wUnit()}) *
            <input type="number" step="0.1" required value={weight} onChange={(e) => setWeight(e.target.value)} className={`${INPUT} font-mono-tabular`} />
          </label>
          {TAPE.map(([k, label]) => (
            <label key={k} className="space-y-1 text-xs font-medium">{label} ({lUnit()})
              <input type="number" step="0.1" value={tape[k]} onChange={(e) => setTape((t) => ({ ...t, [k]: e.target.value }))} className={`${INPUT} font-mono-tabular`} />
            </label>
          ))}
        </div>
        <button type="submit" disabled={saving} className={`${BTN_PRIMARY} w-full`}>{saving ? 'Saving…' : 'Save'}</button>
      </form>
    </ModalSheet>
  );
};
