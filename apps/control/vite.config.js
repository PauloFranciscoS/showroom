import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    port: 3003,
    host: true,
  },
  preview: {
    port: 3003,
    host: true,
  },
  build: { target: 'es2019', minify: true },
  plugins: [
    {
      name: 'spa-fallback-control',
      configureServer(server) {
        server.middlewares.use((req, _res, next) => {
          if (req.url && req.url.startsWith('/c/')) {
            req.url = '/index.html';
          }
          next();
        });
      },
    },
  ],
});
