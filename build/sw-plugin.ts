import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';

const here = dirname(fileURLToPath(import.meta.url));

/**
 * Emits dist/sw.js: the service-worker template filled with the exact list of built files
 * and a version hash of their contents. A new deploy changes the hash, so browsers notice
 * the new worker and the app offers to reload. (A tiny stand-in for vite-plugin-pwa.)
 */
export function serviceWorker(): Plugin {
  return {
    name: 'reeniappi-service-worker',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const built = Object.keys(bundle).filter((f) => !f.endsWith('.map'));
      const publicDir = join(here, '..', 'public');
      const publicFiles = readdirSync(publicDir).filter((f) => !f.startsWith('.'));
      const files = ['./', ...new Set(['index.html', ...built, ...publicFiles])].sort();

      const hash = createHash('sha256');
      for (const f of built) {
        const out = bundle[f];
        hash.update(f);
        hash.update(out.type === 'chunk' ? out.code : out.source);
      }
      for (const f of publicFiles) hash.update(f).update(readFileSync(join(publicDir, f)));
      const version = hash.digest('hex').slice(0, 12);

      const source = readFileSync(join(here, 'sw-template.js'), 'utf8')
        .replace('__VERSION__', version)
        .replace('__PRECACHE__', JSON.stringify(files, null, 2));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}
