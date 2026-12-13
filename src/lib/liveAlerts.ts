const ALERTS_STORAGE_KEY = 'taqvion_live_alerts_enabled';

export function areLiveAlertsEnabled(): boolean {
  try {
    return localStorage.getItem(ALERTS_STORAGE_KEY) !== 'false';
  } catch {
    return true;
  }
}

export function setLiveAlertsEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(ALERTS_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore
  }
}

export async function requestBrowserAlertPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') {
    setLiveAlertsEnabled(true);
    return 'granted';
  }
  const result = await Notification.requestPermission();
  if (result === 'granted') {
    setLiveAlertsEnabled(true);
  }
  return result;
}

export function playOrderChime(): void {
  if (!areLiveAlertsEnabled()) return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playTone = (freq: number, startOffset: number, duration: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(0.08, now + startOffset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration);
    };

    playTone(587.33, 0, 0.14); // D5
    playTone(880.0, 0.12, 0.22); // A5
    setTimeout(() => {
      void ctx.close();
    }, 600);
  } catch {
    // Audio playback blocked before user gesture
  }
}

export function triggerBrowserNotification(title: string, body: string): void {
  if (!areLiveAlertsEnabled()) return;
  playOrderChime();
  if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
    try {
      new Notification(title, {
        body,
        icon: '/pwa-192.png',
        tag: 'taqvion-live-order',
      });
    } catch {
      // ignore if restricted inside iframe
    }
  }
}
