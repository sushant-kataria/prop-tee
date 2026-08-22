import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  return {
    server: {
      port: 3000,
      host: '0.0.0.0',
      proxy: {
        '/user_management': {
          target: 'https://api.workos.com',
          changeOrigin: true,
          secure: true,
        },
      },
    },
    plugins: [react(), tailwindcss()],
    define: {
      'process.env.API_KEY': JSON.stringify(env.GEMINI_API_KEY),
      'process.env.GEMINI_API_KEY': JSON.stringify(env.GEMINI_API_KEY),
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    build: {
      // Raise the warning threshold — our bundles are intentionally sizeable.
      chunkSizeWarningLimit: 1000,
      rollupOptions: {
        output: {
          // Split heavy third-party libraries into separate cacheable chunks.
          manualChunks: {
            'react-vendor': ['react', 'react-dom', 'react-router-dom'],
            'supabase': ['@supabase/supabase-js'],
            'workos': ['@workos-inc/authkit-react'],
            'charts': ['recharts'],
            'pdf': ['jspdf', 'jspdf-autotable'],
            'capacitor': [
              '@capacitor/core',
              '@capacitor/app',
              '@capacitor/status-bar',
              '@capacitor/splash-screen',
              '@capacitor/keyboard',
            ],
          },
        },
      },
    },
  };
});
