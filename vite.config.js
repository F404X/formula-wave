import { defineConfig } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

// `npm run dev:mobile` serves HTTPS on the LAN: phones only allow tilt sensors and AudioWorklet on secure origins.
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: mode === 'mobile' ? [basicSsl()] : [],
  build: { target: 'es2020', chunkSizeWarningLimit: 1100 },
}));
