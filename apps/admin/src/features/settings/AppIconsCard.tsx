import { useRef, useState } from 'react';
import { Loader2, RotateCcw, Smartphone, Upload } from 'lucide-react';
import { adminSettingsApi, type AppIconSet, type AppIconTarget } from '../../api/adminSettingsApi.ts';
import { toast } from '../../components/ui/toast/useAdminToastStore.ts';

// The built-in InstaDine icon (the same picture both apps ship with)
const BUILT_IN = `${import.meta.env.BASE_URL}app-icon-default.png`;
const BUILT_IN_MASKABLE = `${import.meta.env.BASE_URL}app-icon-default-maskable.png`;

const APPS: { id: AppIconTarget; title: string; description: string }[] = [
  {
    id: 'owner',
    title: 'Restaurant app',
    description: 'The app owners and staff install: orders, kitchen, menu.',
  },
  {
    id: 'customer',
    title: 'Customer storefront',
    description: 'The app customers install from a restaurant menu.',
  },
];

/** How the icon looks on phones: iPhone (rounded square) and Android (circle, cropped) */
function Previews({ icon, maskable, label }: { icon: string; maskable: string; label: string }) {
  return (
    <div className="flex items-end gap-4">
      {[
        { src: icon, shape: 'rounded-[22%]', caption: 'iPhone' },
        { src: maskable, shape: 'rounded-full', caption: 'Android' },
        { src: icon, shape: 'rounded-xl', caption: 'Computer' },
      ].map((p) => (
        <div key={p.caption} className="flex flex-col items-center gap-1">
          <img src={p.src} alt={`${label} icon on ${p.caption}`} className={`w-14 h-14 object-cover shadow-sm border ${p.shape}`} style={{ borderColor: 'var(--adm-border)' }} />
          <span className="text-[10px]" style={{ color: 'var(--adm-muted)' }}>
            {p.caption}
          </span>
        </div>
      ))}
    </div>
  );
}

function AppIconTile({
  app,
  value,
  onChanged,
}: {
  app: (typeof APPS)[number];
  value: AppIconSet | null;
  onChanged: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [background, setBackground] = useState(value?.background || '#ffffff');
  const [busy, setBusy] = useState<'upload' | 'reset' | null>(null);

  const upload = async (file?: File) => {
    if (!file) return;
    setBusy('upload');
    try {
      await adminSettingsApi.uploadAppIcon(app.id, file, background);
      toast.success(`${app.title} icon saved. New installs use it straight away.`);
      onChanged();
    } catch (err: any) {
      toast.error(err.message || 'The icon could not be saved.');
    } finally {
      setBusy(null);
      if (input.current) input.current.value = '';
    }
  };

  const reset = async () => {
    setBusy('reset');
    try {
      await adminSettingsApi.resetAppIcon(app.id);
      toast.success(`${app.title} is back to the InstaDine icon.`);
      onChanged();
    } catch (err: any) {
      toast.error(err.message || 'Could not reset the icon.');
    } finally {
      setBusy(null);
    }
  };

  const bust = value ? `?v=${encodeURIComponent(value.updatedAt)}` : '';
  return (
    <div className="p-4 rounded-xl border space-y-3" style={{ borderColor: 'var(--adm-border)', backgroundColor: 'var(--adm-bg)' }}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-bold" style={{ color: 'var(--adm-text)' }}>
            {app.title}
          </p>
          <p className="text-[11px] mt-0.5" style={{ color: 'var(--adm-muted)' }}>
            {app.description}
          </p>
        </div>
        <span
          className="shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold"
          style={{
            backgroundColor: value ? 'rgba(16,185,129,0.12)' : 'var(--adm-surface)',
            color: value ? '#059669' : 'var(--adm-muted)',
          }}
        >
          {value ? 'Custom' : 'InstaDine'}
        </span>
      </div>

      <Previews
        icon={value ? value.icon512 + bust : BUILT_IN}
        maskable={value ? value.maskable512 + bust : BUILT_IN_MASKABLE}
        label={app.title}
      />

      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={input}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/svg+xml"
          className="hidden"
          onChange={(e) => void upload(e.target.files?.[0])}
        />
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => input.current?.click()}
          className="px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          style={{ backgroundColor: 'var(--adm-primary)', color: 'var(--adm-primary-contrast)' }}
        >
          {busy === 'upload' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
          {value ? 'Replace icon' : 'Upload icon'}
        </button>
        <label className="flex items-center gap-1.5 text-[11px] font-medium cursor-pointer" style={{ color: 'var(--adm-text)' }} title="Shown around the picture and behind see-through parts">
          <input
            type="color"
            value={background}
            onChange={(e) => setBackground(e.target.value)}
            className="w-7 h-7 rounded border cursor-pointer p-0"
            style={{ borderColor: 'var(--adm-border)' }}
            aria-label={`${app.title} icon background colour`}
          />
          Background
        </label>
        {value && (
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void reset()}
            className="px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            style={{ borderColor: 'var(--adm-border)', color: 'var(--adm-text)' }}
          >
            {busy === 'reset' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
            Use InstaDine icon
          </button>
        )}
      </div>
    </div>
  );
}

/** Home-screen icons for the two installable apps, each with its own picture */
export function AppIconsCard({
  icons,
  onChanged,
}: {
  icons: { owner: AppIconSet | null; customer: AppIconSet | null } | undefined;
  onChanged: () => void;
}) {
  return (
    <div className="p-5 rounded-xl border space-y-4 shadow-xs" style={{ backgroundColor: 'var(--adm-surface)', borderColor: 'var(--adm-border)' }}>
      <div className="flex items-center gap-2 pb-2 border-b" style={{ borderColor: 'var(--adm-border)' }}>
        <Smartphone className="w-4 h-4 text-emerald-500" />
        <h2 className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--adm-text)' }}>
          Installed app icons
        </h2>
      </div>
      <p className="text-[11px] leading-relaxed" style={{ color: 'var(--adm-muted)' }}>
        The icon on the phone home screen, dock or app list after someone installs the app. Upload a square PNG of at least
        512×512 pixels; every size phones need is made from it. Saved at once (no need to press Publish). Phones that already
        installed the app keep the old icon until the app is removed and installed again.
      </p>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {APPS.map((app) => (
          <AppIconTile key={app.id} app={app} value={icons?.[app.id] ?? null} onChanged={onChanged} />
        ))}
      </div>
    </div>
  );
}
