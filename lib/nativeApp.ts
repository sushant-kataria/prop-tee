import { Capacitor } from '@capacitor/core';
import { SplashScreen } from '@capacitor/splash-screen';

/** True inside the Android app, false on the website. */
export const isNativeApp = Capacitor.isNativePlatform();

let splashHidden = false;

/**
 * Hides the Android launch screen. Called once the first screen is ready,
 * with a fallback timer in index.tsx, so the app no longer waits a fixed 2 seconds.
 */
export function hideSplash(): void {
  if (!isNativeApp || splashHidden) return;
  splashHidden = true;
  SplashScreen.hide({ fadeOutDuration: 200 }).catch(() => {});
}
