import { useEffect, useState } from 'react';
import { getAudioStatus, onAudioStatusChange, type AudioStatus } from '../lib/audioAlert';

/** Whether the browser currently allows the app to make sound */
export function useAudioStatus(): AudioStatus {
  const [status, setStatus] = useState<AudioStatus>(() => getAudioStatus());
  useEffect(() => {
    setStatus(getAudioStatus());
    return onAudioStatusChange(setStatus);
  }, []);
  return status;
}
