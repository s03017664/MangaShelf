import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.mangashelf.app',
  appName: 'MangaShelf 漫畫書閣',
  webDir: 'dist',
  server: {
    androidScheme: 'https'
  },
  android: {
    backgroundColor: '#111114',
    allowMixedContent: false
  },
  plugins: {
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#111114'
    }
  }
};

export default config;
