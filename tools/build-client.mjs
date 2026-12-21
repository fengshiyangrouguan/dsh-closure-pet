import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
await build({
  entryPoints: [path.join(root, 'assets/src/agy-entry.js')],
  outfile: path.join(root, 'client/client.js'),
  bundle: true, format: 'iife', platform: 'browser',
  target: ['chrome100'], legalComments: 'none', logLevel: 'info',
})
