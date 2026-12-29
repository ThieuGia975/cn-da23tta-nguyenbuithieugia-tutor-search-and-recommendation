import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    headers: { 'X-Frame-Options': 'DENY', 'Content-Security-Policy': "frame-ancestors 'none'" },
    host: '0.0.0.0',
    proxy: {
      '/api': { target: 'http://127.0.0.1:3000', ws: true },
      '/admin-api': { target: 'http://127.0.0.1:3000' },
    },
  },
});
