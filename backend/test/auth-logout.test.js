const assert = require('node:assert/strict');
const { after, test } = require('node:test');
const { once } = require('node:events');

const originalJwtSecret = process.env.JWT_SECRET;
const originalJwtExpiry = process.env.JWT_EXPIRES_IN;
const testJwtSecret = 'a'.repeat(64);
process.env.JWT_SECRET = testJwtSecret;
process.env.JWT_EXPIRES_IN = '8h';

const express = require('express');
const jwt = require('jsonwebtoken');
const authRoutes = require('../src/routes/auth.routes');
const UserModel = require('../src/models/user.model');

after(() => {
  if (originalJwtSecret === undefined) {
    delete process.env.JWT_SECRET;
  } else {
    process.env.JWT_SECRET = originalJwtSecret;
  }
  if (originalJwtExpiry === undefined) {
    delete process.env.JWT_EXPIRES_IN;
  } else {
    process.env.JWT_EXPIRES_IN = originalJwtExpiry;
  }
});

test('logout revokes existing JWTs and verification rejects non-HS256 algorithms', async (t) => {
  const originalFindById = UserModel.findById;
  const originalIncrementTokenVersion = UserModel.incrementTokenVersion;
  let userLookups = 0;
  const user = {
    id: 21,
    fullName: 'Test Student',
    email: 'student@example.test',
    role: 'student',
    isActive: true,
    tokenVersion: 1
  };
  UserModel.findById = async (id) => {
    userLookups += 1;
    return Number(id) === user.id ? { ...user } : null;
  };
  UserModel.incrementTokenVersion = async (id) => {
    if (Number(id) !== user.id) return false;
    user.tokenVersion += 1;
    return true;
  };

  const app = express();
  app.use('/api/v1/auth', authRoutes);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    UserModel.findById = originalFindById;
    UserModel.incrementTokenVersion = originalIncrementTokenVersion;
  });

  const apiUrl = `http://127.0.0.1:${server.address().port}/api/v1/auth`;
  const authService = require('../src/services/auth.service');
  const token = authService.generateToken(user);
  const decodedToken = jwt.decode(token, { complete: true });
  assert.equal(decodedToken.header.alg, 'HS256');
  assert.equal(decodedToken.payload.exp - decodedToken.payload.iat, 8 * 60 * 60);

  const logoutResponse = await fetch(`${apiUrl}/logout`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` }
  });
  assert.equal(logoutResponse.status, 200);
  assert.equal(user.tokenVersion, 2);

  const revokedTokenResponse = await fetch(`${apiUrl}/me`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  assert.equal(revokedTokenResponse.status, 401);

  const lookupsBeforeWrongAlgorithm = userLookups;
  const wrongAlgorithmToken = jwt.sign(
    { id: user.id, email: user.email, role: user.role, tokenVersion: user.tokenVersion },
    testJwtSecret,
    { algorithm: 'HS384' }
  );
  const wrongAlgorithmResponse = await fetch(`${apiUrl}/me`, {
    headers: { Authorization: `Bearer ${wrongAlgorithmToken}` }
  });
  assert.equal(wrongAlgorithmResponse.status, 401);
  assert.equal(userLookups, lookupsBeforeWrongAlgorithm);
});
