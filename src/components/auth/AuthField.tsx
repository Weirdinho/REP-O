import React from 'react';
import { Check, Eye, EyeOff, type LucideIcon } from 'lucide-react';

type InputProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value' | 'id'>;

/** One field on the signed-out screens: label inside the box, 60px tall for thumbs, with its error or confirmation underneath. */
export const AuthField: React.FC<
  InputProps & {
    id: string;
    label: string;
    value: string;
    onChange: (v: string) => void;
    icon?: LucideIcon;
    error?: string;
    /** Quiet confirmation shown under the field, e.g. "Passwords match". */
    ok?: string;
    /** Makes this a password field; every field sharing the same object shows and hides together. */
    reveal?: { shown: boolean; toggle: () => void };
    hideToggle?: boolean;
  }
> = ({ id, label, value, onChange, icon: Icon, error, ok, reveal, hideToggle, className = '', ...rest }) => (
  <div>
    <div
      className={`group relative flex min-h-[60px] items-center rounded-2xl border bg-[#171B19]/90 backdrop-blur-md transition-[border-color,box-shadow] duration-200 ${
        error
          ? 'border-[#FF8A80] focus-within:shadow-[0_0_0_3px_rgba(255,138,128,0.2)]'
          : 'border-white/10 focus-within:border-[#B7F36B] focus-within:shadow-[0_0_0_3px_rgba(183,243,107,0.18)]'
      }`}
    >
      {Icon && <Icon className={`pointer-events-none absolute left-4 h-5 w-5 transition-colors ${error ? 'text-[#FF8A80]' : 'text-[#929B94] group-focus-within:text-[#B7F36B]'}`} aria-hidden="true" />}
      <input
        id={id}
        {...rest}
        {...(reveal ? { type: reveal.shown ? 'text' : 'password', autoCapitalize: 'none', autoCorrect: 'off', spellCheck: false } : {})}
        placeholder=" "
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={!!error}
        aria-describedby={error ? `err-${id}` : undefined}
        className={`peer h-[60px] w-full rounded-2xl bg-transparent pb-2 pt-6 text-base font-medium text-[#F4F6F2] outline-none ${Icon ? 'pl-12' : 'pl-4'} ${reveal && !hideToggle ? 'pr-14' : 'pr-4'} ${className}`}
      />
      <label
        htmlFor={id}
        className={`pointer-events-none absolute top-2.5 text-xs font-medium text-[#A3ACA5] transition-all duration-150 peer-placeholder-shown:top-[18px] peer-placeholder-shown:text-base peer-focus:top-2.5 peer-focus:text-xs motion-reduce:transition-none ${Icon ? 'left-12' : 'left-4'}`}
      >
        {label}
      </label>
      {reveal && !hideToggle && (
        <button
          type="button"
          onClick={reveal.toggle}
          aria-label={reveal.shown ? 'Hide password' : 'Show password'}
          aria-pressed={reveal.shown}
          className="absolute right-1.5 flex h-11 w-11 items-center justify-center rounded-xl text-[#A3ACA5] hover:text-[#F4F6F2] focus-visible:outline-2 focus-visible:outline-[#B7F36B]"
        >
          {reveal.shown ? <EyeOff className="h-5 w-5" aria-hidden="true" /> : <Eye className="h-5 w-5" aria-hidden="true" />}
        </button>
      )}
    </div>
    {error ? (
      <p id={`err-${id}`} role="alert" className="mt-1.5 pl-1 text-[13px] text-[#FFB4AC]">{error}</p>
    ) : ok ? (
      <p className="mt-1.5 flex items-center gap-1.5 pl-1 text-[13px] text-[#B7F36B]"><Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden="true" />{ok}</p>
    ) : null}
  </div>
);
