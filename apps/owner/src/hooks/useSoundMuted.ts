import { useEffect, useState } from 'react';
import { isSoundMuted, onSoundMutedChange, setSoundMuted } from '../lib/audioAlert';

/** Order sound on/off, shared by the header and the pages */
export function useSoundMuted(): [boolean, (muted: boolean) => void] {
  const [muted, setMuted] = useState<boolean>(() => isSoundMuted());
  useEffect(() => onSoundMutedChange(setMuted), []);
  return [muted, setSoundMuted];
}
