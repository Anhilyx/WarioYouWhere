import { defineConfig, loadEnv } from 'vite';
import vue from '@vitejs/plugin-vue';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
export default defineConfig(({ mode }) => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const env = loadEnv(mode, root, '');
  // Use IPv4 loopback because the local backend binds to 0.0.0.0 by default.
  const target = `http://127.0.0.1:${env.BACKEND_PORT || 3000}`;
  return { plugins: [vue()], envDir: root, server: { port: Number(env.FRONTEND_PORT || 8080), strictPort: true, proxy: { '/api': { target }, '/socket.io': { target, ws: true } } }, build: { outDir: path.join(fileURLToPath(new URL('.', import.meta.url)), 'dist'), rollupOptions: { output: { manualChunks: { map: ['leaflet','@geoman-io/leaflet-geoman-free'], framework: ['vue','pinia'], realtime: ['socket.io-client'] } } } } };
});
