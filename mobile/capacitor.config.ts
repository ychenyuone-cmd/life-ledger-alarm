import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.lifeledger.alarm',
  appName: '小满生活',
  webDir: 'dist',
  server: {
    url: 'https://life-ledger-alarm.vercel.app',
    androidScheme: 'https',
    cleartext: true,
  },
  plugins: {
    LocalNotifications: {
      iconColor: '#2563EB',
    },
  },
};

export default config;
