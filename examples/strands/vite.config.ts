import { defineConfig } from 'vite';
const backend = 'http://127.0.0.1:5491';
export default defineConfig({
  css: { postcss: { plugins: [] } },
  server: {
    port: 5492,
    strictPort: true,
    proxy: {
      '/guest-agent': backend,
      '/guest-receipt': backend,
      '/agent': backend,
      '/receipt': backend,
    },
  },
  build: {
    rollupOptions: {
      input: [
        'index.html',
        'angular.html',
        'react.html',
        'guest-angular.html',
        'guest-react.html',
      ],
    },
  },
});
