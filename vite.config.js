import { defineConfig } from 'vite'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

// Include lazy parser chunks and the PDF worker so a hosted demo can reload offline.
function offlineBuild() {
  return {
    name: 'offline-demo',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      const files = Object.keys(bundle).sort()
      const version = createHash('sha256').update(files.join('\n')).update(String(bundle['index.html'].source)).digest('hex').slice(0, 16)
      const worker = readFileSync(new URL('./src/offline-worker.js', import.meta.url), 'utf8')
      const header = 'const cacheVersion = ' + JSON.stringify(version)
        + '\nconst assets = ' + JSON.stringify(files.map(file => './' + file)) + '\n'
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: header + worker })
    },
  }
}
export default defineConfig({ base: './', plugins: [offlineBuild()] })
