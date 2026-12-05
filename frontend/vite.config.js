import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

const isPathOrChild = (pathname, route) => pathname === route || pathname.startsWith(`${route}/`)

export const isAdminApiRequest = (method, pathname) => {
  let decodedPath
  try {
    decodedPath = decodeURIComponent(pathname)
  } catch {
    return true
  }

  const normalizedPath = decodedPath.replace(/\/+/g, '/').replace(/\/+$/, '').toLowerCase() || '/'
  const normalizedMethod = String(method || 'GET').toUpperCase()
  const adminOnlyRoutes = [
    '/api/v1/admin',
    '/api/v1/users',
    '/api/v1/questions/admin',
    '/api/v1/questions/upload-image',
  ]

  if (adminOnlyRoutes.some((route) => isPathOrChild(normalizedPath, route))) {
    return true
  }

  return isPathOrChild(normalizedPath, '/api/v1/questions') &&
    !['GET', 'HEAD'].includes(normalizedMethod)
}

const isAdminPortalServer = (server) => {
  if (String(process.env.ADMIN_PORTAL_DEV_SERVER || '').trim() === '1') {
    return true
  }

  const serverConfig = server?.config?.server
  return (
    serverConfig?.port === 5174 &&
    ['127.0.0.1', 'localhost'].includes(String(serverConfig?.host || ''))
  )
}

const publicApiGuard = {
  name: 'block-admin-api-on-public-dev-server',
  configureServer(server) {
    if (isAdminPortalServer(server)) return

    server.middlewares.use((req, res, next) => {
      const pathname = new URL(req.url || '/', 'http://localhost').pathname
      if (!isAdminApiRequest(req.method, pathname)) {
        next()
        return
      }

      res.statusCode = 403
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.end(JSON.stringify({
        success: false,
        message: 'API quản trị không khả dụng qua cổng học viên công khai.',
      }))
    })
  },
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [vue(), publicApiGuard],
  server: {
    allowedHosts: ['sector-factsheet-uncombed.ngrok-free.dev'],
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:5000',
        xfwd: true,
      },
      '/uploads': 'http://127.0.0.1:5000',
    },
  },
})
