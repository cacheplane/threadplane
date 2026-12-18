import { defineConfig } from 'vite';
const backend = 'http://127.0.0.1:5491';
export default defineConfig({
  server: {
    port: 5492,
    strictPort: true,
    proxy: { '/agent': backend, '/receipt': backend },
  },
  build: {
    rollupOptions: { input: ['index.html', 'angular.html', 'react.html'] },
  },
});
