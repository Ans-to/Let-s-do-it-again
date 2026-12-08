import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.lunacommand.app',
  appName: 'Luna Command',
  webDir: 'dist',
  bundledWebRuntime: false,
  backgroundColor: '#07080d',
  android: {
    allowMixedContent: false
  }
};

export default config;
