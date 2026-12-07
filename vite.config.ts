import { defineConfig, loadEnv } from 'vite'
import { Agent } from 'node:https'
import tls from 'node:tls'
import path from 'path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import vue from '@vitejs/plugin-vue'


function figmaAssetResolver() {
  return {
    name: 'figma-asset-resolver',
    resolveId(id) {
      if (id.startsWith('figma:asset/')) {
        const filename = id.replace('figma:asset/', '')
        return path.resolve(__dirname, 'src/assets', filename)
      }
    },
  }
}

function createApiProxy(target: string) {
  const url = new URL(target)
  const isLocalHttps = url.protocol === 'https:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  const systemCertificates = isLocalHttps ? tls.getCACertificates?.('system') : undefined
  const agent = systemCertificates?.length
    ? new Agent({
      keepAlive: true,
      ca: [...tls.getCACertificates('default'), ...systemCertificates],
    })
    : undefined

  return { target, changeOrigin: true, agent }
}

export default defineConfig(({ mode }) => {
  // Dev proxy target is environment-configurable (VITE_API_TARGET in .env
  // or shell). Runtime code always uses relative /api paths, so production
  // only needs a reverse proxy; this only removes the hardcoded localhost
  // from local development.
  // Vite does not automatically expose .env values to the config through
  // process.env. Load the mode-specific files explicitly so local dev and CI
  // use the same API target that the project documents.
  const env = loadEnv(mode, process.cwd(), '')
  const apiTarget = env.VITE_API_TARGET || process.env.VITE_API_TARGET || 'http://127.0.0.1:5007'
  const warningApiTarget = env.VITE_WARNING_API_TARGET || process.env.VITE_WARNING_API_TARGET || apiTarget
  const apiProxy = createApiProxy(apiTarget)
  return {
    plugins: [
      figmaAssetResolver(),
      // The React and Tailwind plugins are both required for Make, even if
      // Tailwind is not being actively used - do not remove them
      react(),
      vue(),
      tailwindcss(),
    ],
    resolve: {
      alias: {
        // Alias @ to the src directory
        '@': path.resolve(__dirname, './src'),
      },
    },

    server: {
      host: '127.0.0.1',
      strictPort: true,
      // Browser tooling may create a temporary profile inside the workspace.
      // Keep Vite from watching its locked cache files and crashing the dev
      // server when the profile is active.
      watch: {
        // Scratch/build output inside the workspace can be locked while it is
        // being written (a dotnet publish into tmp/, an export, a browser
        // profile). An unhandled FSWatcher EBUSY used to kill the dev server,
        // so every non-source directory stays out of the watcher.
        ignored: ['**/.edge-temp/**', '**/precision-white/prototype/dist/**', '**/tmp/**', '**/output/**'],
      },
      proxy: {
        '/api/warnings': warningApiTarget === apiTarget ? apiProxy : createApiProxy(warningApiTarget),
        '/api/realtime': apiProxy,
        '/api': apiProxy,
      },
    },

    // File types to support raw imports. Never add .css, .tsx, or .ts files to this.
    assetsInclude: ['**/*.svg', '**/*.csv'],
  }
})

