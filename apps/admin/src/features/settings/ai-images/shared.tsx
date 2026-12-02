import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';

export const card = {
  backgroundColor: 'var(--adm-surface)',
  borderColor: 'var(--adm-border)',
  color: 'var(--adm-text)',
};

export const muted = { color: 'var(--adm-muted)' };

export const button =
  'px-3 py-2 text-xs font-semibold rounded-lg border flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';

/** Estimated costs are small; keep enough digits to be meaningful */
export const usd = (value: number) => `$${value.toFixed(value !== 0 && value < 0.01 ? 5 : 3)}`;

export function Switch({
  checked,
  label,
  disabled,
  onChange,
}: {
  checked: boolean;
  label: string;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative w-12 h-7 rounded-full shrink-0 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
        checked ? 'bg-emerald-500' : 'bg-slate-500'
      }`}
    >
      <span
        className={`absolute top-1 left-1 w-5 h-5 rounded-full bg-white transition-transform ${
          checked ? 'translate-x-5' : ''
        }`}
      />
    </button>
  );
}

export const input = 'w-full px-3 py-2 rounded-lg border text-sm';

/** Label, control and a short explanation underneath */
export function Field({ label, help, children }: { label: string; help?: string; children: ReactNode }) {
  return (
    <label className="block text-xs space-y-1.5">
      <span className="block font-semibold">{label}</span>
      {children}
      {help && (
        <span className="block leading-relaxed" style={muted}>
          {help}
        </span>
      )}
    </label>
  );
}

export function NumberField({
  label,
  help,
  value,
  step,
  onChange,
}: {
  label: string;
  help?: string;
  value: number | string;
  step?: string;
  onChange: (value: number) => void;
}) {
  return (
    <Field label={label} help={help}>
      <input
        type="number"
        min={0}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className={input}
        style={card}
      />
    </Field>
  );
}

/** Collapsed block for settings most admins never change */
export function Collapsible({ title, summary, children }: { title: string; summary: string; children: ReactNode }) {
  return (
    <details className="group rounded-lg border" style={card}>
      <summary className="flex items-center gap-2 px-4 py-3 cursor-pointer list-none text-xs">
        <ChevronRight className="w-4 h-4 shrink-0 transition-transform group-open:rotate-90" />
        <span className="font-bold">{title}</span>
        <span style={muted}>{summary}</span>
      </summary>
      <div className="px-4 pb-4 pt-1 space-y-4">{children}</div>
    </details>
  );
}
