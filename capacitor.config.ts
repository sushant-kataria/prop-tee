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
  },
  android: {
    // Build an AAB for Play Store submission.
    buildOptions: {
      releaseType: 'AAB',
    },
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 2000,
      launchAutoHide: true,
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
