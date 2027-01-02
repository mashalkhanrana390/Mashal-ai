import { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.mashalkhan.mashalai',
  appName: 'Mashal AI',
  webDir: 'public/app',
  server: {
    androidScheme: 'http'
  }
};

export default config;
