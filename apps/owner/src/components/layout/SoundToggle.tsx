import React from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { useSoundMuted } from '../../hooks/useSoundMuted';
import { playOrderChimeOnce } from '../../lib/audioAlert';

/** Top bar: the new-order sound on or off (remembered on this device) */
export const SoundToggle: React.FC = () => {
  const [muted, setMuted] = useSoundMuted();
  return (
    <button
      type="button"
      onClick={() => {
        const next = !muted;
        setMuted(next);
        if (!next) playOrderChimeOnce();
      }}
      aria-pressed={!muted}
      aria-label={muted ? 'Sound off. Turn on the new-order sound' : 'Sound on. Turn off the new-order sound'}
      title={muted ? 'Sound off' : 'Sound on'}
      className={`inline-flex items-center justify-center w-10 h-10 rounded-[8px] border border-border bg-surface transition-colors cursor-pointer hover:bg-surface-2 ${
        muted ? 'text-muted hover:text-text' : 'text-primary'
      }`}
    >
      {muted ? <VolumeX size={19} /> : <Volume2 size={19} />}
    </button>
  );
};
