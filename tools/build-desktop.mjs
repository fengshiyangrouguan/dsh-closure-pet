import { build } from 'esbuild'

await build({
  entryPoints: ['assets/src/desktop-entry.js'],
  outfile: 'lib/desktop-pet.js',
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: 'chrome100',
  legalComments: 'none',
  logLevel: 'info',
})
