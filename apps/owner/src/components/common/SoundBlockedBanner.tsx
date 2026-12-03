import React from 'react';
import { Volume2 } from 'lucide-react';
import { playOrderChimeOnce, unlockAudio } from '../../lib/audioAlert';
import { useAudioStatus } from '../../hooks/useAudioStatus';

/**
 * Phones and Safari only allow sound after a touch. If an order arrives before that, this asks for
 * one tap, so the next orders ring.
 */
export const SoundBlockedBanner: React.FC<{ show: boolean }> = ({ show }) => {
  const status = useAudioStatus();
  if (!show || status !== 'blocked') return null;
  return (
    <div className="fixed top-16 md:top-auto md:bottom-4 left-1/2 -translate-x-1/2 z-[95] max-w-[92vw]">
      <button
        type="button"
        onClick={async () => {
          if (await unlockAudio()) playOrderChimeOnce();
        }}
        className="flex items-center gap-2 px-4 py-3 rounded-2xl bg-amber-500 text-black text-xs sm:text-sm font-bold shadow-2xl cursor-pointer"
      >
        <Volume2 className="w-4 h-4 shrink-0" />
        Tap here to turn on order sounds
      </button>
    </div>
  );
};
