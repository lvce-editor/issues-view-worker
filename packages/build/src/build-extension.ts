import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'

export const extension = fileURLToPath(new URL('../../issues-view-worker/', import.meta.url))

export const buildExtension = async (minify: boolean): Promise<void> => {
  await build({
    bundle: true,
    entryPoints: [`${extension}/src/issuesViewWorkerMain.ts`],
    external: ['electron', 'node:*'],
    format: 'esm',
    minify,
    outdir: `${extension}/dist`,
    platform: 'browser',
    target: 'esnext',
  })
}

if (import.meta.main) {
  await buildExtension(false)
}
