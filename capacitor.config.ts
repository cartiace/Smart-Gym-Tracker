import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.smartgym.tracker',
  appName: 'SMART GYM',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  android: {
    backgroundColor: '#0A0B0A',
    allowMixedContent: false,
  },
  ios: {
    backgroundColor: '#0A0B0A',
    contentInset: 'never',
  },
  plugins: {
    SystemBars: {
      style: 'DARK',
      insetsHandling: 'native',
      initialViewportFitValueHint: 'cover',
    },
  },
};

export default config;
