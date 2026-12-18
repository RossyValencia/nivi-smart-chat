import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // El frontend NUNCA habla con Claude: todo pasa por el backend.
    proxy: { '/api': 'http://127.0.0.1:3001' },
  },
});
