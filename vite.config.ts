import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { PROD_CSP } from './shared/csp';

function prodCspPlugin(): Plugin {
  return {
    name: 'inject-prod-csp',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace(
        '<head>',
        `<head>\n    <meta http-equiv="Content-Security-Policy" content="${PROD_CSP}" />`
      );
    }
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), prodCspPlugin()],
  build: {
    outDir: 'dist',
    emptyOutDir: true
  }
});
