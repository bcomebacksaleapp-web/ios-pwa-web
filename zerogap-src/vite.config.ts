import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { readdirSync, statSync, writeFileSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

// Build output goes straight into ../zerogap, the folder GitHub Pages serves at /ios-pwa-web/zerogap/.
const OUT = '../zerogap';
const pkg = JSON.parse(readFileSync('./package.json', 'utf8')) as { version: string };
const BUILD = `${pkg.version}-${new Date().toISOString().replace(/[-:T]/g, '').slice(0, 12)}`;

function listFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? listFiles(p) : [p];
  });
}

// Writes sw.js after the build with every output file listed, so the app opens offline after the first visit.
function serviceWorker(): Plugin {
  return {
    name: 'zerogap-sw',
    apply: 'build',
    closeBundle() {
      const files = listFiles(OUT)
        .map((p) => './' + relative(OUT, p).split('\\').join('/'))
        .filter((p) => p !== './sw.js' && !p.endsWith('.map') && !p.endsWith('README.md'));
      const tpl = readFileSync('./sw-template.js', 'utf8');
      writeFileSync(
        join(OUT, 'sw.js'),
        tpl.replace('__VERSION__', `zerogap-${BUILD}`).replace('__FILES__', JSON.stringify(['./', ...files])),
      );
    },
  };
}

export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(BUILD) },
  plugins: [react(), tailwindcss(), serviceWorker()],
  build: { outDir: OUT, emptyOutDir: true, sourcemap: false, target: 'es2020' },
  test: { environment: 'node', include: ['tests/**/*.test.{ts,tsx}'] },
} as never);
