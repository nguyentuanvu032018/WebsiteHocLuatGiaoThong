const assert = require('node:assert/strict');
const test = require('node:test');

const originalSecret = process.env.JWT_SECRET;
process.env.JWT_SECRET = 'a'.repeat(64);
const { getJwtSecret } = require('../src/config/jwt.config');

if (originalSecret === undefined) {
  delete process.env.JWT_SECRET;
} else {
  process.env.JWT_SECRET = originalSecret;
}

const withSecret = (secret, callback) => {
  const previousSecret = process.env.JWT_SECRET;
  if (secret === undefined) {
    delete process.env.JWT_SECRET;
  } else {
    process.env.JWT_SECRET = secret;
  }

  try {
    callback();
  } finally {
    if (previousSecret === undefined) {
      delete process.env.JWT_SECRET;
    } else {
      process.env.JWT_SECRET = previousSecret;
    }
  }
};

test('accepts a secret with at least 64 characters', () => {
  withSecret('a'.repeat(64), () => {
    assert.equal(getJwtSecret(), 'a'.repeat(64));
  });
});

test('rejects missing and short secrets', () => {
  withSecret(undefined, () => {
    assert.throws(getJwtSecret, /JWT_SECRET/);
  });
  withSecret('sample-secret', () => {
    assert.throws(getJwtSecret, /ít nhất 64 ký tự/);
  });
});
