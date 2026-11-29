const assert = require('node:assert/strict');
const test = require('node:test');
const authService = require('../src/services/auth.service');
const { recordFailedAttempt, clearFailedAttempts } = require('../src/utils/loginAttemptStore');

test('per-account login lock identifies its scope separately from the IP limiter', async (t) => {
  const email = `login-lock-${Date.now()}@example.test`;
  t.after(() => clearFailedAttempts(email));
  for (let attempt = 0; attempt < 5; attempt += 1) {
    recordFailedAttempt(email);
  }

  await assert.rejects(
    authService.loginUser({ email, password: 'wrong-password' }),
    (error) => error.statusCode === 429 && error.errors.scope === 'account'
  );
});
