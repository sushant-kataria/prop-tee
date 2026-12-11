import { CapacitorConfig } from '@capacitor/cli';
import { KeyboardResize } from '@capacitor/keyboard';

const config: CapacitorConfig = {
  appId: 'com.ashirwadpg.app',
  appName: 'AshirwadPG',
  webDir: 'dist',
  server: {
    // Serve assets over https:// so cookies, Supabase auth,
    // and modern Web APIs all work correctly inside the WebView.
    androidScheme: 'https',
    // Keep the WorkOS sign-in pages inside the app, so the sign-in comes back
    // to the app (https://localhost) instead of opening in Chrome.
    allowNavigation: ['api.workos.com', '*.authkit.app'],
  },
  android: {
    // Build an AAB for Play Store submission.
    buildOptions: {
      releaseType: 'AAB',
    },
  },
  plugins: {
    SplashScreen: {
      // Hidden by the app as soon as the first screen is ready (lib/nativeApp.ts),
      // with a 3 second safety net, instead of always waiting 2 seconds.
      launchAutoHide: false,
      backgroundColor: '#ffffff',
      androidSplashResourceName: 'splash',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false,
    },
    StatusBar: {
      // Dark icons on the light-coloured status bar.
      style: 'Dark',
      backgroundColor: '#ffffff',
      // Status bar sits above the WebView — no need to pad content.
      overlaysWebView: false,
    },
    Keyboard: {
      // Shrink the body so inputs are never hidden behind the keyboard.
      resize: KeyboardResize.Body,
      resizeOnFullScreen: true,
    },
  },
};

export default config;
