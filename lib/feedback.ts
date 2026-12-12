import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle } from '@capacitor/haptics';

export function feedback() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (Capacitor.isNativePlatform()) {
    void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
  } else {
    navigator.vibrate?.(8);
  }
}
