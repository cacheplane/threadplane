import { config } from '@b4run/cli';

export default config({
  appDir: 'src/app',
  server: {
    // The pages a browser may call this server from: the dev ports of Vite and
    // of the Angular CLI. `localhost` and `127.0.0.1` are different origins.
    cors: {
      origins: [
        'http://localhost:5173',
        'http://127.0.0.1:5173',
        'http://localhost:4200',
        'http://127.0.0.1:4200',
      ],
    },
  },
});
