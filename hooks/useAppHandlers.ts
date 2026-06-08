import { useEffect } from 'react';
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { StatusBar, Style } from '@capacitor/status-bar';
import { Keyboard } from '@capacitor/keyboard';

/**
 * Wires up native Android behaviours:
 *  - Back button: go back in history, or exit the app if at the root.
 *  - Status bar: style + colour kept in sync with the current theme.
 *  - Keyboard: scrolls the active input into view when the soft keyboard opens.
 *
 * Call once at the top-level AppContent component. Has no effect on web.
 */
export const useAppHandlers = (isDark: boolean) => {
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    // --- Status bar ---
    StatusBar.setStyle({ style: isDark ? Style.Light : Style.Dark });
    StatusBar.setBackgroundColor({ color: isDark ? '#0a0a0f' : '#ffffff' });
  }, [isDark]);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    // --- Back button ---
    const backHandlerPromise = App.addListener('backButton', ({ canGoBack }) => {
      if (canGoBack) {
        window.history.back();
      } else {
        App.exitApp();
      }
    });

    // --- Keyboard: scroll focused input into view ---
    const showHandlerPromise = Keyboard.addListener('keyboardWillShow', () => {
      setTimeout(() => {
        const el = document.activeElement as HTMLElement | null;
        el?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
      }, 100);
    });

    return () => {
      backHandlerPromise.then(h => h.remove());
      showHandlerPromise.then(h => h.remove());
    };
  }, []);
};
