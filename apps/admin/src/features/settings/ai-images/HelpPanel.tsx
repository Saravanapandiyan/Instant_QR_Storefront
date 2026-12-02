import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { card, Collapsible, muted } from './shared.tsx';

/** A setting or label followed by what it means */
function Terms({ items }: { items: [string, string][] }) {
  return (
    <dl className="space-y-3">
      {items.map(([term, meaning]) => (
        <div key={term}>
          <dt className="font-semibold">{term}</dt>
          <dd className="leading-relaxed" style={muted}>{meaning}</dd>
        </div>
      ))}
    </dl>
  );
}

function List({ ordered, items }: { ordered?: boolean; items: ReactNode[] }) {
  const Tag = ordered ? 'ol' : 'ul';
  return (
    <Tag className={`pl-5 space-y-1.5 leading-relaxed ${ordered ? 'list-decimal' : 'list-disc'}`}>
      {items.map((item, index) => (
        <li key={index}>{item}</li>
      ))}
    </Tag>
  );
}

function Topic({ title, summary, children }: { title: string; summary: string; children: ReactNode }) {
  return (
    <Collapsible title={title} summary={summary}>
      <div className="space-y-3 text-xs">{children}</div>
    </Collapsible>
  );
}

/** Plain-language guide to this page, shown beside it */
export function HelpPanel({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const close = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[80] flex justify-end bg-black/60" onClick={onClose}>
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="AI dish photos help"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg h-full flex flex-col border-l shadow-2xl"
        style={card}
      >
        <div className="flex items-center justify-between gap-3 p-4 border-b" style={{ borderColor: 'var(--adm-border)' }}>
          <div>
            <h2 className="text-base font-bold">How AI dish photos work</h2>
            <p className="text-xs" style={muted}>Select a topic to read more.</p>
          </div>
          <button type="button" autoFocus onClick={onClose} aria-label="Close help" className="p-2 rounded-lg border cursor-pointer" style={card}>
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          <div className="space-y-3 text-xs">
            <p className="leading-relaxed">
              Restaurant owners often have no picture for a dish. With this feature, a computer service draws a
              realistic photo from the dish name, category and description, and adds it to the menu.
            </p>
            <List
              ordered
              items={[
                'The owner chooses dishes that need a photo: on the Menu page, while adding or editing a dish, in Quick Setup or in menu import.',
                'The owner carries on working. Photos are made in the background.',
                'The system asks the first image service for each photo. If that service cannot do it, a backup service can take over.',
                'Each photo is checked, resized to fit the dish card (480 × 320) and added to the dish.',
                'The owner gets a notification when photos are ready.',
              ]}
            />
            <p className="leading-relaxed" style={muted}>
              AI photos are illustrations. They may not look exactly like the food the restaurant serves, so owners
              should check them. Dishes with the same name and category in one request share one photo.
            </p>
          </div>

          <div className="space-y-2">
            <Topic title="Getting started" summary="Set it up the first time">
              <List
                ordered
                items={[
                  'Under a service, paste your account details and select Save.',
                  'Select Test connection. A green message means the details work.',
                  'Turn on the switch in step 3.',
                  'Select Preview 5 sample dishes and check that you like the quality.',
                  'Turn on "Offer AI photos to restaurant owners" at the top of the page.',
                ]}
              />
              <p style={muted}>The page says "Ready" when owners can use the feature.</p>
            </Topic>

            <Topic title="The two image services" summary="Cloudflare and Google Gemini">
              <Terms
                items={[
                  ['Cloudflare Workers AI', 'Makes photos within seconds. Needs an Account ID and an API token from your Cloudflare account. Cloudflare gives a free daily allowance, roughly 170 photos at the default quality. This is an estimate; check your Cloudflare dashboard and current price list.'],
                  ['Google Gemini', 'Needs an API key from Google AI Studio with billing enabled, because image creation is not free. It can send photos in groups at a lower price (up to 24 hours) or one by one within seconds.'],
                  ['Account ID, API token and API key', 'These work like a username and password that let this system use your account. Keep them private. Saved secrets are stored encrypted and only the last 4 characters are shown.'],
                ]}
              />
            </Topic>

            <Topic title="Switches, order and status" summary="What the labels mean">
              <Terms
                items={[
                  ['Offer AI photos to restaurant owners', 'The main switch. When off, owners do not see the AI option.'],
                  ['Used first / Backup', 'The order the services are tried. Change it with the arrows, then select Save changes.'],
                  ['Use a backup automatically', 'When on, unfinished photos move to the next service if one fails or reaches a limit. Finished photos are never made again.'],
                  ['Not connected', 'Account details are missing.'],
                  ['Next: test the connection', 'Details are saved but not yet checked.'],
                  ['Next: switch it on', 'The check passed. The service is still off.'],
                  ['On', 'The service is ready to make photos.'],
                  ['Paused after errors', 'The service had problems, so it gets no new photos for a while. It is tried again automatically, except after a wrong key or token. Fix the cause and select Test connection, or select Try again now.'],
                ]}
              />
              <p style={muted}>
                Switches and account details save immediately. Other changes need Save changes. Changing account details
                or the model switches that service off until you test it again.
              </p>
              <p style={muted}>
                If no service is left on, new requests are rejected and waiting photos are cancelled, with credits
                returned.
              </p>
            </Topic>

            <Topic title="Photo settings" summary="Model and quality">
              <Terms
                items={[
                  ['AI model', 'The program that draws the picture. Keep the default unless you have a reason to change it.'],
                  ['Image quality (steps)', 'Cloudflare only. More steps can add detail but take longer and cost more. 4 is a good choice.'],
                  ['Delivery speed', 'Gemini only. "batch" is cheaper and slower. "immediate" is faster and costs more.'],
                  ['Picture shape', 'Gemini only. 3:2 matches the dish cards.'],
                ]}
              />
            </Topic>

            <Topic title="Spending limits" summary="Stop unexpected bills">
              <Terms
                items={[
                  ['Most requests per day or month', 'The service stops receiving photos after this many requests. Tests, samples and retries count too. 0 means no limit.'],
                  ['Monthly budget (USD)', 'The service stops when the estimated cost reaches this amount. Also set a budget alert with the service itself, because the figure here is only an estimate. 0 means no limit.'],
                ]}
              />
            </Topic>

            <Topic title="Limits for restaurant owners" summary="How much each owner can create">
              <Terms
                items={[
                  ['Photos per request', 'The most photos an owner can ask for in one go.'],
                  ['Photos per owner each month', 'A monthly allowance for each owner. 0 means no limit.'],
                  ['Credits charged per photo', '0 makes photos free for owners. Otherwise credits are set aside when requested and returned if the photo fails, is cancelled or is not used. These are the same credits used for orders.'],
                ]}
              />
              <p style={muted}>
                If an owner deletes or renames a dish, or adds their own photo while waiting, the AI photo is not used.
              </p>
            </Topic>

            <Topic title="Advanced settings" summary="Usually left unchanged">
              <Terms
                items={[
                  ['Images made at the same time', 'How many photos are requested at once.'],
                  ['Most requests per minute', 'Slows requests so the service does not refuse them for being too fast.'],
                  ['Retries after an error', 'How many more times to try after a temporary problem.'],
                  ['Wait for a reply (seconds)', 'How long to wait before treating a request as failed.'],
                  ['Prices used to estimate cost', 'Numbers used to calculate the cost shown on this page. Update them if the service changes its prices. They do not change your bill.'],
                  ['Wait before the first retry / Longest wait', 'The pause before trying again. It grows after each failure, up to the longest wait.'],
                  ['Give up after (hours)', 'A photo still unfinished after this time is marked failed and credits are returned.'],
                  ['Errors in a row before pausing a service', 'How many failures it takes to pause a service.'],
                  ['Pause length', 'How long a paused service rests before it is tried again.'],
                  ['Check again after quota runs out', 'A quota is the amount the service allows you. This sets how often to check whether it is available again.'],
                ]}
              />
            </Topic>

            <Topic title="Usage and cost" summary="Reading the figures">
              <Terms
                items={[
                  ['Photos made / Failed', 'Photos created for owners, and requests that did not work.'],
                  ['No reply (may be charged)', 'The service did not answer in time. It may still charge you. The owner is not charged twice.'],
                  ['Requests sent', 'Every call to the service, including tests, samples and retries.'],
                  ['Made as backup', 'Photos this service made after another one could not.'],
                  ['Cost (estimated)', 'Calculated from the prices in Advanced. Your real bill is on the service’s own dashboard.'],
                ]}
              />
            </Topic>

            <Topic title="If something goes wrong" summary="Common problems">
              <Terms
                items={[
                  ['Test connection says "Authentication error"', 'The Account ID or token is wrong, expired or missing the Workers AI permission. Select Change, paste it again, save and test.'],
                  ['The switch in step 3 cannot be turned on', 'The connection test has not passed yet.'],
                  ['Owners cannot see the AI option', 'Check that the main switch is on and the page says Ready.'],
                  ['Photos are waiting for a long time', 'Gemini batch can take up to 24 hours. Also look for a paused service or a limit that has been reached.'],
                  ['A photo failed', 'The owner can select Retry failed on the Menu page. Recent errors are listed at the bottom of this page.'],
                  ['Test connection passes for Gemini but photos fail', 'The test does not check billing. Enable billing in your Google account.'],
                ]}
              />
            </Topic>
          </div>
        </div>
      </aside>
    </div>
  );
}
