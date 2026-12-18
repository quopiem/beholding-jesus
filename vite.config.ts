import { resolve } from 'path'
import { fileURLToPath } from 'url'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import { offlineBuild } from './offline-build.ts'
import react from '@vitejs/plugin-react'

const __dirname = fileURLToPath(new URL('.', import.meta.url))

function localPushApiPlugin(): Plugin {
  return {
    name: 'bjc-local-push-api',
    configureServer(server) {
      const env = loadEnv('development', process.cwd(), '')
      for (const [k, v] of Object.entries(env)) {
        if (!process.env[k] && v) process.env[k] = v
      }

      server.middlewares.use('/api/send-push', async (req: any, res: any, next: any) => {
        if (req.url && req.url !== '/' && !req.url.startsWith('?')) {
          return next()
        }

        try {
          const rawChunks: Buffer[] = []
          await new Promise<void>((resolveBody, rejectBody) => {
            req.on('data', (chunk: Buffer) => rawChunks.push(chunk))
            req.on('end', () => resolveBody())
            req.on('error', rejectBody)
          })
          const rawText = Buffer.concat(rawChunks).toString('utf8')
          if (rawText) {
            try {
              req.body = JSON.parse(rawText)
            } catch {
              req.body = rawText
            }
          } else {
            req.body = {}
          }

          const wrappedRes: any = {
            setHeader: (k: string, v: string) => res.setHeader(k, v),
            status(code: number) {
              res.statusCode = code
              return wrappedRes
            },
            json(payload: unknown) {
              if (!res.getHeader('Content-Type')) {
                res.setHeader('Content-Type', 'application/json')
              }
              res.end(JSON.stringify(payload))
              return wrappedRes
            },
            end(chunk?: any) {
              res.end(chunk)
              return wrappedRes
            },
          }

          const mod = await server.ssrLoadModule('/api/send-push.ts')
          await mod.default(req, wrappedRes)
        } catch (err: any) {
          console.error('[BJC Dev Push API] error:', err)
          if (!res.writableEnded) {
            res.statusCode = 500
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ error: err?.message || 'Dev push handler failed' }))
          }
        }
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), localPushApiPlugin(), offlineBuild(__dirname)],
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        admin: resolve(__dirname, 'admin.html')
      }
    }
  }
})
