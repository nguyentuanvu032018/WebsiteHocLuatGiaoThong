import assert from 'node:assert/strict'
import test from 'node:test'
import config, { isAdminApiRequest } from '../vite.config.js'

test('blocks admin API paths and question management methods', () => {
  const blockedRequests = [
    ['GET', '/api/v1/admin/dashboard/stats'],
    ['DELETE', '/api/v1/users/4'],
    ['GET', '/api/v1/questions/admin'],
    ['GET', '/api/v1/questions/%61dmin/4'],
    ['POST', '/api/v1/questions/upload-image'],
    ['POST', '/api/v1/questions'],
    ['PUT', '/api/v1/questions/4'],
    ['PATCH', '/api/v1/questions/4/toggle-active'],
    ['DELETE', '/api/v1/questions/4'],
  ]

  for (const [method, pathname] of blockedRequests) {
    assert.equal(isAdminApiRequest(method, pathname), true, `${method} ${pathname}`)
  }
})

test('keeps public read-only APIs available through the student proxy', () => {
  const allowedRequests = [
    ['GET', '/api/v1/questions'],
    ['GET', '/api/v1/questions/4'],
    ['GET', '/api/v1/questions/paralysis'],
    ['GET', '/api/v1/exams/license-types'],
  ]

  for (const [method, pathname] of allowedRequests) {
    assert.equal(isAdminApiRequest(method, pathname), false, `${method} ${pathname}`)
  }
})

test('blocks malformed encoded API paths rather than forwarding them', () => {
  assert.equal(isAdminApiRequest('GET', '/api/v1/questions/%ZZ/admin'), true)
})

test('forwards client IP headers through the API proxy', () => {
  assert.equal(config.server.proxy['/api'].xfwd, true)
})
