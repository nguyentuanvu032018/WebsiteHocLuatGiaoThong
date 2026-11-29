const assert = require('node:assert/strict');
const express = require('express');
const test = require('node:test');
const { loginLimiter } = require('../src/middlewares/rateLimit.middleware');

test('login limiter resolves trusted proxy IPs and isolates client buckets', async (t) => {
  const testApp = express();
  testApp.set('trust proxy', 'loopback');
  testApp.post('/auth/login', loginLimiter, (req, res) => {
    res.json({ ip: req.ip });
  });

  const server = await new Promise((resolve) => {
    const listeningServer = testApp.listen(0, '127.0.0.1', () => resolve(listeningServer));
  });
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
    server.closeAllConnections();
  }));

  const url = `http://127.0.0.1:${server.address().port}/auth/login`;
  const sendLogin = async (clientIp) => fetch(url, {
    method: 'POST',
    headers: {
      Connection: 'close',
      'X-Forwarded-For': `203.0.113.250, ${clientIp}, 127.0.0.1`
    }
  });

  for (let attempt = 0; attempt < 10; attempt += 1) {
    const response = await sendLogin('198.51.100.10');
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.ip, '198.51.100.10');
  }

  const limitedResponse = await sendLogin('198.51.100.10');
  assert.equal(limitedResponse.status, 429);
  assert.equal((await limitedResponse.json()).errors.scope, 'ip');
  const otherClientResponse = await sendLogin('198.51.100.11');
  assert.equal(otherClientResponse.status, 200);
  assert.equal((await otherClientResponse.json()).ip, '198.51.100.11');
});
