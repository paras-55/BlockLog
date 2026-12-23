import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.blocklog.app',
  appName: 'BlockLog',
  webDir: 'dist',
  backgroundColor: '#08090a',
  server: {
    url: 'https://blocklog-lovat.vercel.app',
    cleartext: false,
  },
};

export default config;