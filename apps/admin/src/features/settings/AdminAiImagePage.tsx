import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleHelp, RefreshCw, Save } from 'lucide-react';
import { AdminLayout } from '../../components/layout/AdminLayout.tsx';
import { AdminPageHeader } from '../../components/layout/AdminPageHeader.tsx';
import { adminSettingsApi, type AiImageSettings } from '../../api/adminSettingsApi.ts';
import { toast } from '../../components/ui/toast/useAdminToastStore.ts';
import { HelpPanel } from './ai-images/HelpPanel.tsx';
import { ProviderCard, type ProviderDraft } from './ai-images/ProviderCard.tsx';
import { button, card, Collapsible, muted, NumberField, Switch, usd } from './ai-images/shared.tsx';

const QUERY_KEY = ['admin-ai-image-settings'];

/** Limits applied to restaurant owners */
const OWNER_FIELDS = [
  { key: 'maxPerRequest', label: 'Photos per request', help: 'Most photos an owner can ask for at once (1 to 30).' },
  { key: 'monthlyPerOwner', label: 'Photos per owner each month', help: '0 means no limit.' },
  { key: 'creditsPerImage', label: 'Credits charged per photo', help: '0 means free. These are the same credits used for orders.' },
] as const;

/** Recovery behaviour; the defaults suit most setups */
const RECOVERY_FIELDS = [
  { key: 'retryBaseSeconds', label: 'Wait before the first retry (seconds)', help: 'The wait doubles after each failed try.' },
  { key: 'retryMaxSeconds', label: 'Longest wait between retries (seconds)', help: 'The wait never grows beyond this.' },
  { key: 'maxProcessingHours', label: 'Give up after (hours)', help: 'The photo is then marked failed and credits are returned.' },
  { key: 'breakerFailures', label: 'Errors in a row before pausing a service', help: 'A paused service receives no new photos.' },
  { key: 'breakerCooldownSeconds', label: 'Pause length (seconds)', help: 'Then the service is tried again. Longer if it keeps failing.' },
  { key: 'quotaProbeMinutes', label: 'Check again after quota runs out (minutes)', help: 'How often to see whether the service accepts requests again.' },
] as const;

const GENERAL = [...OWNER_FIELDS, ...RECOVERY_FIELDS];

type GeneralDraft = Record<(typeof GENERAL)[number]['key'], number> & {
  priority: string[];
  fallbackEnabled: boolean;
};

/** Shows a switch in its new position while the server is still saving */
function withSwitches(settings: AiImageSettings, change: Record<string, any>): AiImageSettings {
  const { config } = settings;
  return {
    ...settings,
    config: {
      ...config,
      enabled: change.enabled ?? config.enabled,
      providers: config.providers.map((p) => {
        const enabled: boolean | undefined = change.providers?.[p.id]?.enabled;
        return enabled === undefined ? p : { ...p, enabled, usable: enabled };
      }),
    },
  };
}

interface Draft {
  general: GeneralDraft;
  providers: Record<string, ProviderDraft>;
}

function toDraft({ config }: AiImageSettings): Draft {
  return {
    general: {
      ...(Object.fromEntries(GENERAL.map((f) => [f.key, config[f.key]])) as Record<(typeof GENERAL)[number]['key'], number>),
      priority: config.priority,
      fallbackEnabled: config.fallbackEnabled,
    },
    providers: Object.fromEntries(
      config.providers.map((p) => [
        p.id,
        {
          model: p.model,
          concurrency: p.concurrency,
          requestsPerMinute: p.requestsPerMinute,
          dailyLimit: p.dailyLimit,
          monthlyLimit: p.monthlyLimit,
          monthlyCostLimitUsd: p.monthlyCostLimitUsd,
          maxRetries: p.maxRetries,
          timeoutSeconds: p.timeoutSeconds,
          options: p.options,
        },
      ]),
    ),
  };
}

export function AdminAiImagePage() {
  const queryClient = useQueryClient();
  const { data, error, refetch, isRefetching } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: adminSettingsApi.getAiImageSettings,
    // Keeps health, usage and job progress current
    refetchInterval: 15_000,
  });
  /** null = no unsaved edits; the form shows the saved values */
  const [edited, setEdited] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [showHelp, setShowHelp] = useState(false);

  const draft = edited ?? (data ? toDraft(data) : null);
  // Moving a value back to what is saved is not a change
  const hasChanges = Boolean(edited && data && JSON.stringify(edited) !== JSON.stringify(toDraft(data)));
  const dirtyProvider = (id: string) =>
    Boolean(edited && data && JSON.stringify(edited.providers[id]) !== JSON.stringify(toDraft(data).providers[id]));

  const send = async (change: Record<string, unknown>, message: string) => {
    // A refresh already on its way would bring back the old values
    await queryClient.cancelQueries({ queryKey: QUERY_KEY });
    const previous = queryClient.getQueryData<AiImageSettings>(QUERY_KEY);
    if (previous) queryClient.setQueryData(QUERY_KEY, withSwitches(previous, change));
    try {
      setBusy(true);
      const saved = await adminSettingsApi.updateAiImageSettings(change);
      await queryClient.cancelQueries({ queryKey: QUERY_KEY });
      queryClient.setQueryData(QUERY_KEY, saved);
      toast.success(message);
      return true;
    } catch (err: any) {
      queryClient.setQueryData(QUERY_KEY, previous);
      // The server names settings by their internal key; show the on-screen label instead
      const text = GENERAL.reduce((m, field) => m.replace(field.key, field.label), String(err.message || 'Failed to save.'));
      toast.error(text, 'Not saved');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!draft) return;
    const saved = await send({ ...draft.general, providers: draft.providers }, 'AI photo settings saved.');
    if (saved) setEdited(null);
  };

  const move = (index: number, by: number) => {
    if (!draft) return;
    const priority = [...draft.general.priority];
    [priority[index], priority[index + by]] = [priority[index + by], priority[index]];
    setEdited({ ...draft, general: { ...draft.general, priority } });
  };

  const config = data?.config;
  const label = (id: string) => config?.providers.find((p) => p.id === id)?.label || id;
  const numberField = (field: (typeof GENERAL)[number]) =>
    draft && (
      <NumberField
        key={field.key}
        label={field.label}
        help={field.help}
        value={draft.general[field.key]}
        onChange={(value) => setEdited({ ...draft, general: { ...draft.general, [field.key]: value } })}
      />
    );
  const grid = 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 items-start';

  return (
    <AdminLayout>
      <div className="space-y-6 max-w-4xl mx-auto pb-20">
        <AdminPageHeader
          title="AI Dish Photos"
          description="Let restaurant owners create dish photos with AI. Connect at least one image service below."
        >
          <button type="button" onClick={() => setShowHelp(true)} className={button} style={card}>
            <CircleHelp className="w-3.5 h-3.5" />
            Help
          </button>
          <button type="button" onClick={() => refetch()} disabled={isRefetching} className={button} style={card}>
            <RefreshCw className={`w-3.5 h-3.5 ${isRefetching ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </AdminPageHeader>

        {!data || !config || !draft ? (
          <p className="text-xs" style={muted}>
            {error ? (error as Error).message : 'Loading...'}
          </p>
        ) : (
          <>
            <section className="p-5 rounded-xl border space-y-3" style={card}>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-bold">Offer AI photos to restaurant owners</h2>
                  <p className="text-xs" style={muted}>
                    {config.enabled ? 'On.' : 'Off. Owners do not see the AI photo option.'}
                  </p>
                </div>
                <Switch
                  label="Enable AI dish photo generation"
                  checked={config.enabled}
                  disabled={busy}
                  onChange={(enabled) => send({ enabled }, `AI photos turned ${enabled ? 'on' : 'off'}.`)}
                />
              </div>
              <p
                role="status"
                className={`p-3 rounded-lg border text-xs ${
                  data.available
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-500'
                    : 'border-amber-500/30 bg-amber-500/10 text-amber-500'
                }`}
              >
                {data.available
                  ? 'Ready. Owners can create AI photos.'
                  : config.providers.some((p) => p.usable)
                    ? 'A service is ready. Turn on the switch above so owners can use it.'
                    : 'Not ready yet. Complete the three steps for at least one service below. Owner requests are rejected until then.'}
              </p>
            </section>

            <div className="space-y-3">
              <div>
                <h2 className="text-base font-bold">Image services</h2>
                <p className="text-xs" style={muted}>
                  The top service is used first. Use the arrows to change the order.
                </p>
              </div>
              <label className="flex items-start gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.general.fallbackEnabled}
                  onChange={(e) => setEdited({ ...draft, general: { ...draft.general, fallbackEnabled: e.target.checked } })}
                />
                <span>
                  <strong>Use a backup automatically.</strong>{' '}
                  <span style={muted}>
                    If a service fails or reaches its limit, unfinished photos go to the next one.
                  </span>
                </span>
              </label>
            </div>

            {draft.general.priority.map((id, index) => (
              <ProviderCard
                key={id}
                provider={config.providers.find((p) => p.id === id)!}
                position={index + 1}
                total={draft.general.priority.length}
                onMove={(by) => move(index, by)}
                draft={draft.providers[id]}
                dirty={dirtyProvider(id)}
                busy={busy}
                onDraft={(change) => setEdited({ ...draft, providers: { ...draft.providers, [id]: change } })}
                onApply={async (change, message) => {
                  // Credential and switch changes save at once; other unsaved edits are kept
                  await send(change, message);
                }}
                onRefresh={() => queryClient.invalidateQueries({ queryKey: QUERY_KEY })}
              />
            ))}

            <section className="p-5 rounded-xl border space-y-4" style={card}>
              <div>
                <h2 className="text-base font-bold">Limits for restaurant owners</h2>
                <p className="text-xs" style={muted}>Control how many photos each owner can create.</p>
              </div>
              <div className={grid}>{OWNER_FIELDS.map(numberField)}</div>
              <Collapsible title="Advanced: retries and recovery" summary="The defaults work for most setups.">
                <div className={grid}>{RECOVERY_FIELDS.map(numberField)}</div>
              </Collapsible>
            </section>

            <section className="p-5 rounded-xl border space-y-3" style={card}>
              <h2 className="text-sm font-bold">This month</h2>
              <p className="text-xs">
                {data.totals.successful} photos • {data.totals.failed} failed • {data.totals.requests} requests sent •{' '}
                {data.totals.retries} retries • {data.totals.fallbacks} made by a backup service •{' '}
                {usd(data.totals.costUsd)} estimated cost
              </p>
              {data.recentJobs.length === 0 ? (
                <p className="text-xs" style={muted}>No requests yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead style={muted}>
                      <tr>
                        {['Date', 'Restaurant', 'Progress', 'Made by', 'Status', 'Last error'].map((h) => (
                          <th key={h} className="py-1 pr-3">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {data.recentJobs.map((job) => (
                        <tr key={job.id} className="border-t align-top" style={{ borderColor: 'var(--adm-border)' }}>
                          <td className="py-1.5 pr-3 whitespace-nowrap">{new Date(job.createdAt).toLocaleString()}</td>
                          <td className="py-1.5 pr-3">{job.restaurantName}</td>
                          <td className="py-1.5 pr-3 whitespace-nowrap">
                            {job.total} total / {job.completed} completed / {job.pending} pending / {job.failed} failed
                          </td>
                          <td className="py-1.5 pr-3">
                            {job.byProvider.map((p) => `${label(p.id)}: ${p.images}`).join(', ') || '-'}
                          </td>
                          <td className="py-1.5 pr-3">{job.status}</td>
                          <td className="py-1.5">{job.error || '-'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {hasChanges && (
              <div className="sticky bottom-4 z-20 flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl border shadow-lg" style={card}>
                <span className="text-xs font-semibold">You have unsaved changes.</span>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setEdited(null)} disabled={busy} className={button} style={card}>
                    Discard
                  </button>
                  <button
                    type="button"
                    onClick={save}
                    disabled={busy}
                    className={`${button} text-white border-transparent`}
                    style={{ backgroundColor: 'var(--adm-primary)' }}
                  >
                    <Save className="w-3.5 h-3.5" />
                    {busy ? 'Saving...' : 'Save changes'}
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
      {showHelp && <HelpPanel onClose={() => setShowHelp(false)} />}
    </AdminLayout>
  );
}
