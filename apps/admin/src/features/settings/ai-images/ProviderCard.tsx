import { useState } from 'react';
import { ArrowDown, ArrowUp, Check, Images, RotateCcw, Zap } from 'lucide-react';
import type { ReactNode } from 'react';
import { adminSettingsApi, type AiImageProvider, type AiImageSamples } from '../../../api/adminSettingsApi.ts';
import { toast } from '../../../components/ui/toast/useAdminToastStore.ts';
import { button, card, Collapsible, Field, input, muted, NumberField, Switch, usd } from './shared.tsx';

export interface ProviderDraft {
  model: string;
  concurrency: number;
  requestsPerMinute: number;
  dailyLimit: number;
  monthlyLimit: number;
  monthlyCostLimitUsd: number;
  maxRetries: number;
  timeoutSeconds: number;
  options: Record<string, string | number>;
}

type LimitKey = Exclude<keyof ProviderDraft, 'model' | 'options'>;

interface LimitField {
  key: LimitKey;
  label: string;
  help: string;
  syncOnly?: boolean;
}

/** Caps an admin is likely to set to control spending */
const SPENDING: LimitField[] = [
  { key: 'dailyLimit', label: 'Most requests per day', help: '0 means no limit.' },
  { key: 'monthlyLimit', label: 'Most requests per month', help: '0 means no limit.' },
  { key: 'monthlyCostLimitUsd', label: 'Monthly budget (USD)', help: 'Stops at this estimated spend. 0 means no limit.' },
];

const TECHNICAL: LimitField[] = [
  { key: 'concurrency', label: 'Images made at the same time', help: '1 to 20.', syncOnly: true },
  { key: 'requestsPerMinute', label: 'Most requests per minute', help: '1 to 720. Keep within the service limit.' },
  { key: 'maxRetries', label: 'Retries after an error', help: '0 to 10 extra attempts before giving up.' },
  { key: 'timeoutSeconds', label: 'Wait for a reply (seconds)', help: '5 to 300.' },
];

function Step({ number, title, done, children }: { number: number; title: string; done: boolean; children: ReactNode }) {
  return (
    <div className="flex gap-3">
      <span
        className={`w-6 h-6 rounded-full shrink-0 flex items-center justify-center text-xs font-bold ${
          done ? 'bg-emerald-500 text-white' : 'border'
        }`}
        style={done ? undefined : card}
      >
        {done ? <Check className="w-3.5 h-3.5" aria-label="Done" /> : number}
      </span>
      <div className="flex-1 min-w-0 space-y-2">
        <h3 className="text-xs font-bold pt-1">{title}</h3>
        {children}
      </div>
    </div>
  );
}

export function ProviderCard({
  provider,
  position,
  total,
  onMove,
  draft,
  dirty,
  busy,
  onDraft,
  onApply,
  onRefresh,
}: {
  provider: AiImageProvider;
  position: number;
  total: number;
  /** -1 moves up, 1 moves down in the order of use */
  onMove: (by: number) => void;
  draft: ProviderDraft;
  /** Unsaved changes: testing would use the saved values */
  dirty: boolean;
  busy: boolean;
  onDraft: (draft: ProviderDraft) => void;
  /** Saves one change immediately */
  onApply: (change: Record<string, unknown>, message: string) => void;
  onRefresh: () => Promise<unknown>;
}) {
  const [secrets, setSecrets] = useState<Record<string, string>>({});
  const [running, setRunning] = useState<'test' | 'samples' | 'reset' | null>(null);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);
  const [samples, setSamples] = useState<AiImageSamples | null>(null);
  const [changing, setChanging] = useState<Record<string, boolean>>({});
  // Credential key awaiting a second click to confirm removal
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const customModel = !provider.models.some((m) => m.id === draft.model);
  const typed = Object.fromEntries(Object.entries(secrets).filter(([, v]) => v.trim()));
  const { usage, health } = provider;

  const run = async (kind: 'test' | 'samples' | 'reset', action: () => Promise<void>) => {
    try {
      setRunning(kind);
      await action();
      await onRefresh();
    } catch (err: any) {
      toast.error(err.message || 'Request failed.', 'Something went wrong');
    } finally {
      setRunning(null);
    }
  };

  const connected = provider.credentials.every((c) => c.source === 'admin' || c.source === 'env');

  const status =
    health.breaker !== 'CLOSED'
      ? { text: 'Paused after errors', style: 'bg-rose-500/10 text-rose-500' }
      : provider.usable
        ? { text: 'On', style: 'bg-emerald-500/10 text-emerald-500' }
        : !connected
          ? { text: 'Not connected', style: 'bg-slate-500/10 text-slate-400' }
          : !provider.validated
            ? { text: 'Next: test the connection', style: 'bg-amber-500/10 text-amber-500' }
            : { text: 'Next: switch it on', style: 'bg-amber-500/10 text-amber-500' };

  const limitFields = (fields: LimitField[]) =>
    fields
      .filter((f) => !f.syncOnly || provider.mode === 'sync')
      .map((f) => (
        <NumberField
          key={f.key}
          label={f.label}
          help={f.help}
          step={f.key === 'monthlyCostLimitUsd' ? 'any' : undefined}
          value={draft[f.key]}
          onChange={(value) => onDraft({ ...draft, [f.key]: value })}
        />
      ));

  const optionFields = (group: 'quality' | 'price') =>
    provider.optionFields
      .filter((f) => f.group === group)
      .map((field) =>
        field.type === 'select' ? (
          <Field key={field.key} label={field.label} help={field.help}>
            <select
              value={String(draft.options[field.key])}
              onChange={(e) => onDraft({ ...draft, options: { ...draft.options, [field.key]: e.target.value } })}
              className={input}
              style={card}
            >
              {field.choices!.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </Field>
        ) : (
          <NumberField
            key={field.key}
            label={field.label}
            help={field.help}
            step="any"
            value={draft.options[field.key]}
            onChange={(value) => onDraft({ ...draft, options: { ...draft.options, [field.key]: value } })}
          />
        ),
      );

  const grid = 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 items-start';

  return (
    <section data-provider={provider.id} className="p-5 rounded-xl border space-y-5" style={card}>
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <p className="text-[11px] font-bold uppercase tracking-wide" style={muted}>
            {position === 1 ? 'Used first' : `Backup ${position - 1}`}
          </p>
          <h2 className="text-base font-bold flex flex-wrap items-center gap-2">
            {provider.label}
            <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${status.style}`}>{status.text}</span>
          </h2>
          <p className="text-xs" style={muted}>
            {provider.mode === 'batch' ? 'Photos arrive within 24 hours' : 'Photos arrive within seconds'} • about{' '}
            {usd(provider.estimatedCostUsd)} per photo (estimate)
          </p>
        </div>
        {total > 1 && (
          <div className="flex gap-1.5">
            <button type="button" aria-label={`Move ${provider.label} up`} title="Use earlier" disabled={position === 1} onClick={() => onMove(-1)} className={button} style={card}>
              <ArrowUp className="w-3.5 h-3.5" />
            </button>
            <button type="button" aria-label={`Move ${provider.label} down`} title="Use later" disabled={position === total} onClick={() => onMove(1)} className={button} style={card}>
              <ArrowDown className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {health.breaker !== 'CLOSED' && (
        <div className="p-3 rounded-lg border border-rose-500/30 bg-rose-500/10 text-xs flex flex-wrap items-center justify-between gap-2">
          <span>
            {health.reason}
            {health.openUntil && ` It will be tried again after ${new Date(health.openUntil).toLocaleString()}.`}
          </span>
          <button
            type="button"
            className={button}
            disabled={running !== null}
            onClick={() => run('reset', async () => void (await adminSettingsApi.resetAiImageProvider(provider.id)))}
          >
            <RotateCcw className="w-3.5 h-3.5" /> Try again now
          </button>
        </div>
      )}

      <Step number={1} title="Connect your account" done={connected}>
        {provider.credentials.map((field) => {
          const saved = field.source === 'admin' || field.source === 'env';
          const remove =
            confirmRemove === field.key ? (
              <span className="inline-flex items-center gap-2">
                <span className="text-rose-500 font-semibold">Remove saved {field.label}?</span>
                <button
                  type="button"
                  className={`${button} bg-rose-600 border-rose-600 text-white`}
                  disabled={busy}
                  onClick={() => {
                    setConfirmRemove(null);
                    onApply(
                      { providers: { [provider.id]: { credentials: { [field.key]: '' } } } },
                      `${field.label} removed.`,
                    );
                  }}
                >
                  Yes, remove
                </button>
                <button type="button" className={button} style={card} disabled={busy} onClick={() => setConfirmRemove(null)}>
                  Cancel
                </button>
              </span>
            ) : (
              <button
                type="button"
                className={`${button} border-rose-500/30 text-rose-500`}
                disabled={busy}
                onClick={() => setConfirmRemove(field.key)}
              >
                Remove
              </button>
            );
          return saved && !changing[field.key] ? (
            <div key={field.key} className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold w-24">{field.label}</span>
              <span className="flex-1 min-w-0 truncate font-mono" style={muted}>
                {field.source === 'env' ? 'Set on the server (.env)' : `Saved: ${field.hint}`}
              </span>
              <button type="button" className={button} style={card} onClick={() => setChanging({ ...changing, [field.key]: true })}>
                Change
              </button>
              {field.source === 'admin' && remove}
            </div>
          ) : (
            <Field
              key={field.key}
              label={field.label}
              help={field.source === 'unreadable' ? 'The saved value cannot be read. Enter it again.' : field.help}
            >
              <span className="flex gap-2">
                <input
                  name={`${provider.id}-${field.key}`}
                  type={field.secret ? 'password' : 'text'}
                  autoComplete={field.secret ? 'new-password' : 'off'}
                  value={secrets[field.key] || ''}
                  onChange={(e) => setSecrets({ ...secrets, [field.key]: e.target.value })}
                  placeholder={`Paste the ${field.label}`}
                  className={`${input} flex-1 min-w-0 font-mono`}
                  style={card}
                />
                {field.source === 'unreadable' && remove}
              </span>
            </Field>
          );
        })}
        {Object.keys(typed).length > 0 && (
          <button
            type="button"
            className={`${button} text-white border-transparent`}
            style={{ backgroundColor: 'var(--adm-primary)' }}
            disabled={busy}
            onClick={() => {
              onApply({ providers: { [provider.id]: { credentials: typed } } }, 'Saved. Now test the connection.');
              setSecrets({});
              setChanging({});
              setTestResult(null);
            }}
          >
            Save
          </button>
        )}
      </Step>

      <Step number={2} title="Test the connection" done={provider.validated}>
        <p className="text-xs" style={muted}>
          {dirty ? 'Save your changes first, then test.' : provider.validationNote}
        </p>
        <button
          type="button"
          className={`${button} border-indigo-500/30 text-indigo-500`}
          disabled={running !== null || dirty || !connected}
          onClick={() =>
            run('test', async () => setTestResult(await adminSettingsApi.testAiImageProvider(provider.id)))
          }
        >
          <Zap className="w-3.5 h-3.5" /> {running === 'test' ? 'Testing...' : 'Test connection'}
        </button>
        {testResult && (
          <p role="status" className={`text-xs font-semibold ${testResult.success ? 'text-emerald-500' : 'text-rose-500'}`}>
            {testResult.message}
          </p>
        )}
      </Step>

      <Step number={3} title="Switch it on" done={provider.enabled}>
        <div className="flex items-center gap-3">
          <Switch
            label={`Enable ${provider.label}`}
            checked={provider.enabled}
            disabled={busy || (!provider.enabled && !provider.validated)}
            onChange={(enabled) =>
              onApply(
                { providers: { [provider.id]: { enabled } } },
                `${provider.label} ${enabled ? 'switched on' : 'switched off'}.`,
              )
            }
          />
          <span className="text-xs" style={muted}>
            {provider.enabled
              ? 'This service is making photos.'
              : provider.validated
                ? 'Off. Switch on to start using it.'
                : 'Available after the connection test passes.'}
          </span>
        </div>
        {provider.validated && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className={button}
              style={card}
              disabled={running !== null || dirty}
              onClick={() =>
                run('samples', async () => setSamples(await adminSettingsApi.sampleAiImageProvider(provider.id)))
              }
            >
              <Images className="w-3.5 h-3.5" />
              {running === 'samples' ? 'Making 5 photos...' : 'Preview 5 sample dishes'}
            </button>
            <span className="text-xs" style={muted}>Check the photo quality. The service charges for these.</span>
          </div>
        )}
      </Step>

      {samples && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          {samples.results.map((sample) => (
            <figure key={sample.dish} className="space-y-1">
              {sample.imageUrl ? (
                <a href={`/uploads/${sample.imageUrl}`} target="_blank" rel="noreferrer">
                  <img src={`/uploads/${sample.imageUrl}`} alt={sample.dish} title={sample.prompt} className="w-full aspect-[3/2] object-cover rounded-lg" />
                </a>
              ) : (
                <div className="w-full aspect-[3/2] rounded-lg border flex items-center justify-center p-1 text-[10px] text-rose-500 text-center" style={card}>
                  {sample.error}
                </div>
              )}
              <figcaption className="text-[11px]">
                <span className="font-semibold">{sample.dish}</span>
                <span className="block" style={muted}>
                  {(sample.durationMs / 1000).toFixed(1)}s • {usd(sample.estimatedCostUsd)} est.
                </span>
              </figcaption>
            </figure>
          ))}
        </div>
      )}


      <div className="space-y-2">
        <Collapsible title="Photo settings" summary="Model and quality">
          <div className={grid}>
            <Field label="AI model" help="Changing it means testing the connection again.">
              <select
                value={customModel ? 'custom' : draft.model}
                onChange={(e) => onDraft({ ...draft, model: e.target.value === 'custom' ? '' : e.target.value })}
                className={input}
                style={card}
              >
                {provider.models.map((m) => (
                  <option key={m.id} value={m.id}>{m.label}</option>
                ))}
                {provider.id === 'gemini' && <option value="custom">Other model ID...</option>}
              </select>
              {customModel && (
                <input
                  aria-label="Custom model ID"
                  value={draft.model}
                  onChange={(e) => onDraft({ ...draft, model: e.target.value.trim() })}
                  className={`${input} font-mono`}
                  style={card}
                />
              )}
            </Field>
            {optionFields('quality')}
          </div>
        </Collapsible>

        <Collapsible title="Spending limits" summary="Cap requests or monthly cost">
          <div className={grid}>{limitFields(SPENDING)}</div>
        </Collapsible>

        <Collapsible title="Advanced" summary="Speed, retries and price estimates. The defaults work for most setups.">
          <div className={grid}>{limitFields(TECHNICAL)}</div>
          <h4 className="text-xs font-bold">Prices used to estimate cost</h4>
          <p className="text-xs" style={muted}>These do not change what the service charges you.</p>
          <div className={grid}>{optionFields('price')}</div>
        </Collapsible>

        <Collapsible
          title="Usage this month"
          summary={`${usage.successful} photos, ${usage.failed} failed, ${usd(usage.costUsd)} estimated`}
        >
          <dl className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 text-xs">
            {[
              ['Photos made', usage.successful],
              ['Failed', usage.failed],
              ['No reply (may be charged)', usage.unknown],
              ['Requests sent', usage.requests],
              ['Retries', usage.retries],
              ['Made as backup', usage.fallbacks],
              ['Share of all photos', `${Math.round(usage.share * 100)}%`],
              ['Average time', usage.averageMs === null ? '-' : `${(usage.averageMs / 1000).toFixed(1)}s`],
              [usage.costIsEstimate ? 'Cost (estimated)' : 'Cost', usd(usage.costUsd)],
              ['Cost per photo', usage.costPerImageUsd === null ? '-' : usd(usage.costPerImageUsd)],
              ['Requests left this month', usage.remainingThisMonth ?? 'No limit'],
              ['Budget left', usage.remainingBudgetUsd === null ? 'No limit' : usd(usage.remainingBudgetUsd)],
            ].map(([label, value]) => (
              <div key={label}>
                <dt style={muted}>{label}</dt>
                <dd className="font-bold text-sm">{value}</dd>
              </div>
            ))}
          </dl>
        </Collapsible>
      </div>
    </section>
  );
}
