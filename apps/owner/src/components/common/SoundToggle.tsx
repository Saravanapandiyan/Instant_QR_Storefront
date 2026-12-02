import React from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { cn } from '../../lib/utils';

/** Order-alert sound on/off. Shows only the icon on phones. */
export const SoundToggle: React.FC<{ muted: boolean; onToggle: () => void; className?: string }> = ({
  muted,
  onToggle,
  className,
}) => (
  <button
    type="button"
    onClick={onToggle}
    aria-pressed={!muted}
    aria-label={muted ? 'Order sound is off. Turn it on' : 'Order sound is on. Turn it off'}
    title={muted ? 'Turn on the order alert sound' : 'Mute the order alert sound'}
    className={cn(
      'flex items-center justify-center gap-1.5 min-w-10 h-10 px-2.5 md:px-3 rounded-xl text-xs font-bold border transition-colors cursor-pointer shadow-xs whitespace-nowrap shrink-0',
      muted ? 'bg-surface border-border text-muted hover:text-text' : 'bg-primary/10 border-primary/30 text-primary',
      className,
    )}
  >
    {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4 animate-pulse" />}
    <span className="hidden md:inline">{muted ? 'Sound: Muted' : 'Sound: ON'}</span>
  </button>
);
