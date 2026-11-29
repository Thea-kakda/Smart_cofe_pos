import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
      // Same-origin API access for the real backend (Checkpoint 11). Keeps the
      // httpOnly refresh_token cookie working without CORS during development;
      // the backend exposes no HTTP CORS policy, so the browser must call the
      // API from the same origin the dev server serves.
      // Server-side variable (not VITE_*): never exposed to the browser.
      // 127.0.0.1 by default, not localhost: Node can resolve localhost to ::1
      // while Tomcat binds IPv4, which surfaces as ECONNREFUSED.
      proxy: {
        '/api': {
          target: process.env.API_PROXY_TARGET || 'http://127.0.0.1:8080',
          changeOrigin: true,
          // No rewrite: the browser path already carries /api/v1 and the backend
          // serves it at the root. A rewrite here would double or drop the prefix.
          configure: (proxy) => {
            // Backend downtime is expected in dev: answer a clean JSON 502 the
            // SPA can classify as "offline" (NOT an auth failure), and log each
            // distinct outage once instead of dumping a stack trace per request.
            let downSince = 0;
            proxy.on('error', (err, _req, res) => {
              const code = (err as NodeJS.ErrnoException).code || 'PROXY_ERROR';
              const now = Date.now();
              if (now - downSince > 10_000) {
                downSince = now;
                console.warn(
                  `[proxy] backend unreachable (${code}) via ${process.env.API_PROXY_TARGET || 'http://127.0.0.1:8080'} — is Spring Boot running on 8080? Further identical failures are suppressed for 10s.`,
                );
              }
              if (res && !res.headersSent) {
                res.writeHead(502, { 'Content-Type': 'application/json' });
              }
              res?.end(
                JSON.stringify({
                  success: false,
                  error: {
                    code: 'BACKEND_UNREACHABLE',
                    message: 'The API proxy could not reach the backend. Start the Spring Boot server or adjust API_PROXY_TARGET.',
                  },
                }),
              );
            });
            proxy.on('proxyRes', () => {
              // First successful hop after an outage: say so once, briefly.
              if (downSince) {
                console.warn('[proxy] backend reachable again');
                downSince = 0;
              }
            });
          },
        },
      },
    },
  };
});
