import { height, units, wt } from '../../utils/units';
import { fieldUnit } from '../UnitFields';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Camera, Check, Lock, Pencil, ShieldCheck, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiRequest } from '../../utils/api';
import { AvatarBadge } from '../AvatarBadge';
import { AvatarPicker } from '../AvatarPicker';
import {
  EQUIPMENT_OPTIONS, EXPERIENCE_LEVELS, FIELD_LABELS, GOALS, LOCATION_OPTIONS, changedKeys, draftFromUser,
  fieldFromServerMessage, toPayload, validateDraft, validateField, type DraftErrors, type DraftKey, type ProfileDraft,
} from '../../utils/profileForm';
import type { User } from '../../types/repwise';

const MUTED = 'text-[#5A635C] dark:text-[#929B94]';
const CARD = 'rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917]';
const INPUT = 'w-full min-h-[44px] rounded-xl border bg-transparent px-3.5 text-sm outline-none transition focus:border-[#7BB32E] focus:ring-2 focus:ring-[#B7F36B]/40 dark:focus:border-[#B7F36B]';

/** Segmented / chip choice used for goal, experience, location and equipment. */
const Choice: React.FC<{ label: string; selected: boolean; onClick: () => void }> = ({ label, selected, onClick }) => (
  <button
    type="button"
    aria-pressed={selected}
    onClick={onClick}
    className={`min-h-[40px] rounded-full px-3.5 text-xs font-semibold transition active:scale-[0.97] ${selected ? 'bg-[#B7F36B] text-[#0B0D0C]' : 'border border-black/12 text-[#3A423C] hover:border-[#7BB32E] dark:border-white/12 dark:text-[#C8CFC9]'}`}
  >
    {label}
  </button>
);

interface RowProps {
  id: string;
  label: string;
  editing: boolean;
  modified?: boolean;
  saved?: boolean;
  error?: string;
  hint?: string;
  wide?: boolean;
  view: React.ReactNode;
  children?: React.ReactNode; // the editor
}
const Row: React.FC<RowProps> = ({ id, label, editing, modified, saved, error, hint, wide, view, children }) => (
  <div
    className={`relative rounded-xl px-3 py-2.5 transition-colors ${wide ? 'sm:col-span-2' : ''} ${saved ? 'repwise-saved-flash' : ''} ${editing && modified ? 'bg-[#B7F36B]/12 dark:bg-[#B7F36B]/8' : ''}`}
  >
    {editing && modified && <span aria-hidden="true" className="absolute inset-y-2 left-0 w-1 rounded-full bg-[#B7F36B]" />}
    <div className="flex items-center justify-between gap-2">
      <label htmlFor={id} className={`text-[11px] font-semibold uppercase tracking-wider ${MUTED}`}>{label}</label>
      {editing && modified && <span className="text-[10px] font-semibold text-[#3d6b0f] dark:text-[#B7F36B]">Edited</span>}
    </div>
    <div className="mt-1">{editing ? children : <div id={id} className="text-sm font-medium">{view}</div>}</div>
    {editing && hint && !error && <p className={`mt-1 text-[11px] ${MUTED}`}>{hint}</p>}
    {editing && error && (
      <p id={`${id}-error`} role="alert" className="mt-1 flex items-center gap-1 text-[11px] font-medium text-red-600 dark:text-red-400">
        <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" /> {error}
      </p>
    )}
  </div>
);

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <section className={`${CARD} p-4 sm:p-5`}>
    <h3 className="mb-1 px-3 font-display text-base font-bold">{title}</h3>
    <div className="grid gap-x-4 gap-y-0.5 sm:grid-cols-2">{children}</div>
  </section>
);

export const ProfileOverview: React.FC = () => {
  const { user, setUser, notify, registerLeaveGuard } = useApp();
  const original = useMemo(() => draftFromUser(user), [user]);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<ProfileDraft>(original);
  const [touched, setTouched] = useState<Set<DraftKey>>(new Set());
  const [serverError, setServerError] = useState<{ message: string; field: DraftKey | null } | null>(null);
  const [saving, setSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [savedKeys, setSavedKeys] = useState<DraftKey[]>([]);
  const [showAvatar, setShowAvatar] = useState(false);
  const [confirm, setConfirm] = useState<null | { proceed: () => void }>(null);
  const savingRef = useRef(false);
  const editBtn = useRef<HTMLButtonElement | null>(null);
  const nameInput = useRef<HTMLInputElement | null>(null);

  const changed = useMemo(() => changedKeys(original, draft), [original, draft]);
  const dirty = editing && changed.length > 0;
  const errors: DraftErrors = useMemo(() => validateDraft(draft), [draft]);
  const shownError = (k: DraftKey) => (touched.has(k) ? errors[k] : undefined) ?? (serverError?.field === k ? serverError.message : undefined);

  const beginEdit = () => {
    setDraft(original); // always start from the saved values
    setTouched(new Set());
    setServerError(null);
    setJustSaved(false);
    setSavedKeys([]);
    setEditing(true);
  };
  const endEdit = useCallback(() => {
    setEditing(false);
    setShowAvatar(false);
    setServerError(null);
    window.setTimeout(() => editBtn.current?.focus(), 50);
  }, []);

  useEffect(() => {
    if (editing) window.setTimeout(() => nameInput.current?.focus(), 60);
  }, [editing]);

  // Leaving with unsaved edits (another tab of the app, admin studio, closing the page) asks first.
  useEffect(() => {
    if (!dirty) return;
    registerLeaveGuard((proceed) => {
      setConfirm({ proceed });
      return true;
    });
    const onBefore = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBefore);
    return () => {
      registerLeaveGuard(null);
      window.removeEventListener('beforeunload', onBefore);
    };
  }, [dirty, registerLeaveGuard]);

  const set = <K extends DraftKey>(key: K, value: ProfileDraft[K]) => {
    setDraft((d) => ({ ...d, [key]: value }));
    setTouched((t) => new Set(t).add(key));
    if (serverError?.field === key || (serverError && !serverError.field)) setServerError(null);
  };

  const cancel = () => {
    if (dirty) setConfirm({ proceed: endEdit });
    else endEdit();
  };

  const save = async () => {
    if (savingRef.current || !dirty) return; // never submit twice
    const problems = validateDraft(draft);
    if (Object.keys(problems).length) {
      setTouched(new Set(Object.keys(problems) as DraftKey[]));
      const first = Object.keys(problems)[0] as DraftKey;
      document.getElementById(`pf-${first}`)?.focus();
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setServerError(null);
    try {
      const keys = changedKeys(original, draft);
      const res = await apiRequest<{ user: User }>('/api/profile', { method: 'PUT', body: JSON.stringify(toPayload(original, draft)) });
      setUser(res.user); // the profile shows the new values straight away
      setSavedKeys(keys);
      setJustSaved(true);
      window.setTimeout(() => setJustSaved(false), 2500);
      window.setTimeout(() => setSavedKeys([]), 1800);
      notify('Profile updated.', 'success');
      endEdit();
    } catch (err) {
      // Stay in edit mode with everything the person typed.
      const message = err instanceof Error ? err.message : 'Could not save your changes.';
      setServerError({ message, field: fieldFromServerMessage(message) });
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const modified = (k: DraftKey) => changed.includes(k);
  const saved = (k: DraftKey) => savedKeys.includes(k);
  const p = user?.profile;
  const isPro = user?.planTier === 'pro';
  const memberSince = user?.createdAt ? new Date(user.createdAt).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) : null;
  const text = (id: DraftKey, { className: extraClass = '', ...extra }: Partial<React.InputHTMLAttributes<HTMLInputElement>> = {}) => ({
    ...extra,
    id: `pf-${id}`,
    value: draft[id] as string,
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => set(id, e.target.value as never),
    onBlur: () => setTouched((t) => new Set(t).add(id)),
    'aria-invalid': Boolean(shownError(id)) || undefined,
    'aria-describedby': shownError(id) ? `pf-${id}-error` : undefined,
    className: `${INPUT} ${shownError(id) ? 'border-red-500' : modified(id) ? 'border-[#7BB32E]' : 'border-black/15 dark:border-white/15'} ${extraClass}`,
  });
  const unit = (u: string) => <span className={`pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-xs ${MUTED}`}>{u}</span>;
  const dash = <span className={MUTED}>Not set</span>;

  return (
    <div className="space-y-4">
      {/* Identity */}
      <section className={`${CARD} overflow-hidden`}>
        <div className="h-16 bg-gradient-to-r from-[#B7F36B]/40 via-[#B7F36B]/10 to-transparent dark:from-[#B7F36B]/20" aria-hidden="true" />
        <div className="-mt-9 flex flex-wrap items-end gap-4 px-5 pb-5 sm:px-6">
          <div className="relative">
            <AvatarBadge avatarId={p?.avatarId} seed={user?.id ?? ''} name={user?.name} size={84} className="ring-4 ring-white dark:ring-[#151917]" />
            {editing && (
              <button
                type="button"
                onClick={() => setShowAvatar((v) => !v)}
                aria-expanded={showAvatar}
                aria-label="Change profile picture"
                className="absolute -bottom-1 -right-1 flex h-9 w-9 items-center justify-center rounded-full bg-[#B7F36B] text-[#0B0D0C] shadow ring-2 ring-white transition active:scale-95 dark:ring-[#151917]"
              >
                <Camera className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
          <div className="min-w-0 flex-1 basis-56 pt-1 sm:pt-9">
            {editing ? (
              <div>
                <label htmlFor="pf-name" className={`text-[11px] font-semibold uppercase tracking-wider ${MUTED}`}>Display name</label>
                <input
                  {...text('name', { maxLength: 80, autoComplete: 'name', className: 'font-display text-lg font-bold' })}
                  ref={nameInput}
                  type="text"
                />
                {shownError('name') && (
                  <p id="pf-name-error" role="alert" className="mt-1 flex items-center gap-1 text-[11px] font-medium text-red-600 dark:text-red-400">
                    <AlertCircle className="h-3 w-3" aria-hidden="true" /> {shownError('name')}
                  </p>
                )}
              </div>
            ) : (
              <h2 className={`truncate font-display text-2xl font-bold ${saved('name') ? 'repwise-saved-flash rounded-lg' : ''}`}>{user?.name}</h2>
            )}
            <div className={`mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs ${MUTED}`}>
              <span className="inline-flex items-center gap-1" title="Your email can't be changed from here">
                <Lock className="h-3 w-3" aria-hidden="true" /> {user?.email}
              </span>
              {user?.emailVerified ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#B7F36B]/30 px-2 py-0.5 font-semibold text-[#1d3a05] dark:bg-[#B7F36B]/15 dark:text-[#B7F36B]"><ShieldCheck className="h-3 w-3" aria-hidden="true" /> Verified</span>
              ) : (
                <span className="rounded-full bg-amber-500/15 px-2 py-0.5 font-semibold text-amber-800 dark:text-amber-300">Unverified</span>
              )}
              <span className={`rounded-full px-2 py-0.5 font-semibold ${isPro ? 'bg-[#111412] text-[#B7F36B]' : 'border border-black/12 dark:border-white/12'}`}>{isPro ? 'REPWISE Pro' : 'Free plan'}</span>
              {memberSince && <span>Member since {memberSince}</span>}
            </div>
          </div>
          {!editing && (
            <button
              ref={editBtn}
              type="button"
              onClick={beginEdit}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#B7F36B] px-5 text-sm font-semibold text-[#0B0D0C] shadow-sm transition hover:brightness-95 active:scale-[0.98]"
            >
              <Pencil className="h-4 w-4" aria-hidden="true" /> Edit profile
            </button>
          )}
        </div>
      </section>

      <div role="status" aria-live="polite" className="sr-only">{justSaved ? 'Profile saved.' : ''}</div>
      {justSaved && !editing && (
        <p className="repwise-page-in flex items-center gap-2 rounded-xl border border-[#B7F36B]/50 bg-[#B7F36B]/15 px-4 py-2.5 text-xs font-semibold">
          <Check className="h-4 w-4 text-[#3d6b0f] dark:text-[#B7F36B]" aria-hidden="true" /> Changes saved.
        </p>
      )}

      {editing && showAvatar && (
        <div className="repwise-page-in">
          <p className={`mb-2 px-1 text-[11px] ${MUTED}`}>Picture changes are saved on their own with the Save button below the preview.</p>
          <AvatarPicker />
        </div>
      )}

      <div key={editing ? 'edit' : 'view'} className="repwise-page-in space-y-4">
        {editing && (
          <div className="flex items-center gap-2 rounded-xl border border-[#B7F36B]/50 bg-[#B7F36B]/12 px-4 py-2.5 text-xs">
            <Pencil className="h-3.5 w-3.5 shrink-0 text-[#3d6b0f] dark:text-[#B7F36B]" aria-hidden="true" />
            <span>Editing your profile. Changed fields are highlighted. Email and plan can't be changed here.</span>
          </div>
        )}

        {serverError && (
          <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-700 dark:text-red-300">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span><strong className="font-semibold">Couldn't save.</strong> {serverError.message} Your changes are still here, so you can fix this and try again.</span>
          </div>
        )}

        <Section title="Training">
          <Row id="pf-goal" label={FIELD_LABELS.goal} editing={editing} modified={modified('goal')} saved={saved('goal')} view={<span className="inline-flex rounded-full bg-[#B7F36B]/35 px-2.5 py-0.5 text-xs font-semibold text-[#1d3a05] dark:bg-[#B7F36B]/15 dark:text-[#B7F36B]">{p?.goal}</span>} wide>
            <div role="group" aria-label="Primary goal" className="flex flex-wrap gap-2">{GOALS.map((g) => <Choice key={g} label={g} selected={draft.goal === g} onClick={() => set('goal', g)} />)}</div>
          </Row>
          <Row id="pf-experience" label={FIELD_LABELS.experience} editing={editing} modified={modified('experience')} saved={saved('experience')} view={p?.experience}>
            <div role="group" aria-label="Experience" className="flex flex-wrap gap-2">{EXPERIENCE_LEVELS.map((x) => <Choice key={x} label={x} selected={draft.experience === x} onClick={() => set('experience', x)} />)}</div>
          </Row>
          <Row id="pf-location" label={FIELD_LABELS.location} editing={editing} modified={modified('location')} saved={saved('location')} view={LOCATION_OPTIONS.find((o) => o.value === p?.location)?.label}>
            <div role="group" aria-label="Where you train" className="flex flex-wrap gap-2">{LOCATION_OPTIONS.map((o) => <Choice key={o.value} label={o.label} selected={draft.location === o.value} onClick={() => set('location', o.value)} />)}</div>
          </Row>
          <Row id="pf-daysPerWeek" label={FIELD_LABELS.daysPerWeek} editing={editing} modified={modified('daysPerWeek')} saved={saved('daysPerWeek')} error={shownError('daysPerWeek')} view={`${p?.daysPerWeek} days a week`}>
            <div className="relative"><input {...text('daysPerWeek', { inputMode: 'numeric', type: 'text', className: 'pr-20' })} />{unit('days / week')}</div>
          </Row>
          <Row id="pf-sessionDurationMin" label={FIELD_LABELS.sessionDurationMin} editing={editing} modified={modified('sessionDurationMin')} saved={saved('sessionDurationMin')} error={shownError('sessionDurationMin')} view={`${p?.sessionDurationMin} min`}>
            <div className="relative"><input {...text('sessionDurationMin', { inputMode: 'numeric', type: 'text', className: 'pr-14' })} />{unit('min')}</div>
          </Row>
          <Row id="pf-availableEquipment" label={FIELD_LABELS.availableEquipment} editing={editing} modified={modified('availableEquipment')} saved={saved('availableEquipment')} error={shownError('availableEquipment')} wide
            view={p?.availableEquipment?.length ? <span className="flex flex-wrap gap-1.5">{p.availableEquipment.map((e) => <span key={e} className="rounded-full border border-black/12 px-2.5 py-0.5 text-xs font-medium dark:border-white/12">{e}</span>)}</span> : dash}>
            <div role="group" aria-label="Equipment" className="flex flex-wrap gap-2">
              {[...EQUIPMENT_OPTIONS, ...draft.availableEquipment.filter((e) => !EQUIPMENT_OPTIONS.includes(e))].map((e) => (
                <Choice key={e} label={e} selected={draft.availableEquipment.includes(e)} onClick={() => set('availableEquipment', draft.availableEquipment.includes(e) ? draft.availableEquipment.filter((x) => x !== e) : [...draft.availableEquipment, e])} />
              ))}
            </div>
          </Row>
        </Section>

        <Section title="Body">
          <Row id="pf-age" label={FIELD_LABELS.age} editing={editing} modified={modified('age')} saved={saved('age')} error={shownError('age')} view={p?.age ? `${p.age} years` : dash}>
            <div className="relative"><input {...text('age', { inputMode: 'numeric', type: 'text', className: 'pr-16' })} />{unit('years')}</div>
          </Row>
          <Row id="pf-heightCm" label={FIELD_LABELS.heightCm} editing={editing} modified={modified('heightCm')} saved={saved('heightCm')} error={shownError('heightCm')} view={p?.heightCm ? height(p.heightCm) : dash}>
            <div className="relative"><input {...text('heightCm', { inputMode: units().length === 'in' ? 'text' : 'decimal', type: 'text', className: 'pr-12' })} />{unit(fieldUnit('height'))}</div>
          </Row>
          <Row id="pf-weightKg" label={FIELD_LABELS.weightKg} editing={editing} modified={modified('weightKg')} saved={saved('weightKg')} error={shownError('weightKg')} view={p?.weightKg ? wt(p.weightKg) : dash}>
            <div className="relative"><input {...text('weightKg', { inputMode: 'decimal', type: 'text', className: 'pr-12' })} />{unit(fieldUnit('weight'))}</div>
          </Row>
          <Row id="pf-targetWeightKg" label={FIELD_LABELS.targetWeightKg} editing={editing} modified={modified('targetWeightKg')} saved={saved('targetWeightKg')} error={shownError('targetWeightKg')} hint="Optional. Used for goal progress. Clear it to remove." view={p?.targetWeightKg ? wt(p.targetWeightKg) : dash}>
            <div className="relative"><input {...text('targetWeightKg', { inputMode: 'decimal', type: 'text', placeholder: 'Optional', className: 'pr-12' })} />{unit(fieldUnit('weight'))}</div>
          </Row>
        </Section>

        <Section title="Notes">
          <Row id="pf-limitations" label="Limitations / notes" editing={editing} modified={modified('limitations')} saved={saved('limitations')} error={shownError('limitations')} wide hint={`${draft.limitations.length}/1000`}
            view={p?.limitations?.trim() ? <span className="whitespace-pre-wrap font-normal">{p.limitations}</span> : <span className={MUTED}>None noted</span>}>
            <textarea
              id="pf-limitations"
              rows={3}
              value={draft.limitations}
              onChange={(e) => set('limitations', e.target.value)}
              onBlur={() => setTouched((t) => new Set(t).add('limitations'))}
              aria-invalid={Boolean(shownError('limitations')) || undefined}
              placeholder="Injuries, medical notes or anything your plan should respect"
              className={`${INPUT} py-2.5 ${shownError('limitations') ? 'border-red-500' : modified('limitations') ? 'border-[#7BB32E]' : 'border-black/15 dark:border-white/15'}`}
            />
          </Row>
        </Section>
      </div>

      {editing && (
        <div data-fab-avoid="bar" className="sticky bottom-[calc(var(--app-nav)+0.5rem)] z-20 lg:bottom-4">
          <div className="repwise-page-in flex items-center gap-3 rounded-2xl border border-black/10 bg-white/95 p-3 shadow-lg backdrop-blur dark:border-white/15 dark:bg-[#151917]/95">
            <button type="button" onClick={cancel} disabled={saving} className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-black/15 px-4 text-sm font-semibold transition active:scale-[0.98] disabled:opacity-50 dark:border-white/20">
              <X className="h-4 w-4" aria-hidden="true" /> Cancel
            </button>
            <button type="button" onClick={() => void save()} disabled={!dirty || saving} className="inline-flex min-h-[44px] min-w-[132px] items-center justify-center gap-1.5 rounded-xl bg-[#B7F36B] px-5 text-sm font-semibold text-[#0B0D0C] transition hover:brightness-95 active:scale-[0.98] disabled:opacity-40 disabled:hover:brightness-100">
              {saving ? (<><span className="h-4 w-4 animate-spin rounded-full border-2 border-[#0B0D0C]/30 border-t-[#0B0D0C]" aria-hidden="true" /> Saving…</>) : (<><Check className="h-4 w-4" aria-hidden="true" /> Save changes</>)}
            </button>
            <p className={`ml-auto min-w-0 truncate text-right text-xs ${MUTED}`} aria-live="polite">
              {saving ? 'Saving…' : dirty ? `${changed.length} unsaved ${changed.length === 1 ? 'change' : 'changes'}` : 'No changes yet'}
            </p>
          </div>
        </div>
      )}

      {confirm && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 backdrop-blur-sm sm:items-center" role="presentation" onClick={() => setConfirm(null)}>
          <div role="alertdialog" aria-modal="true" aria-labelledby="discard-title" aria-describedby="discard-body" onClick={(e) => e.stopPropagation()} className="repwise-page-in w-full max-w-sm space-y-4 rounded-2xl border border-black/10 bg-white p-6 dark:border-white/10 dark:bg-[#151917]">
            <h3 id="discard-title" className="font-display text-lg font-bold">Discard your changes?</h3>
            <p id="discard-body" className={`text-sm ${MUTED}`}>You have {changed.length} unsaved {changed.length === 1 ? 'change' : 'changes'}. They will be lost.</p>
            <div className="flex gap-2.5">
              <button type="button" autoFocus onClick={() => setConfirm(null)} className="min-h-[44px] flex-1 rounded-xl bg-[#B7F36B] text-sm font-semibold text-[#0B0D0C]">Keep editing</button>
              <button type="button" onClick={() => { const c = confirm; setConfirm(null); setDraft(original); c.proceed(); if (editing) endEdit(); }} className="min-h-[44px] flex-1 rounded-xl border border-red-500/40 text-sm font-semibold text-red-600 dark:text-red-400">Discard</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
