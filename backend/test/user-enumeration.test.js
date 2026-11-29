const assert = require('node:assert/strict');
const { after, test } = require('node:test');
const bcrypt = require('bcryptjs');
const nodemailer = require('nodemailer');

const originalJwtSecret = process.env.JWT_SECRET;
process.env.JWT_SECRET = 'b'.repeat(64);

const UserModel = require('../src/models/user.model');
const { clearFailedAttempts } = require('../src/utils/loginAttemptStore');
const { createOtp, deleteOtp } = require('../src/utils/otpStore');
const authService = require('../src/services/auth.service');

after(() => {
  if (originalJwtSecret === undefined) {
    delete process.env.JWT_SECRET;
  } else {
    process.env.JWT_SECRET = originalJwtSecret;
  }
});

test('login compares passwords before reporting disabled accounts and uses a dummy hash for unknown emails', async (t) => {
  const originalFindByEmail = UserModel.findByEmail;
  const originalCompare = bcrypt.compare;
  const email = `disabled-${Date.now()}@example.test`;
  const missingEmail = `missing-${Date.now()}@example.test`;
  const disabledUser = {
    email,
    passwordHash: 'stored-hash',
    isActive: false
  };
  const comparisons = [];
  let lookupUser = disabledUser;

  UserModel.findByEmail = async (requestedEmail) => (
    requestedEmail === email ? lookupUser : null
  );
  bcrypt.compare = async (password, passwordHash) => {
    comparisons.push({ password, passwordHash });
    return password === 'correct-password';
  };

  t.after(() => {
    UserModel.findByEmail = originalFindByEmail;
    bcrypt.compare = originalCompare;
    clearFailedAttempts(email);
    clearFailedAttempts(missingEmail);
  });

  const disabledWrongPasswordError = await authService
    .loginUser({ email, password: 'wrong-password' })
    .then(() => null, (error) => error);
  assert.equal(disabledWrongPasswordError.statusCode, 401);
  assert.equal(comparisons[0].passwordHash, disabledUser.passwordHash);

  await assert.rejects(
    authService.loginUser({ email, password: 'correct-password' }),
    (error) => error.statusCode === 403
  );
  assert.equal(comparisons[1].passwordHash, disabledUser.passwordHash);

  lookupUser = null;
  const missingUserError = await authService
    .loginUser({ email: missingEmail, password: 'wrong-password' })
    .then(() => null, (error) => error);
  assert.equal(missingUserError.statusCode, disabledWrongPasswordError.statusCode);
  assert.equal(missingUserError.message, disabledWrongPasswordError.message);
  assert.match(comparisons[2].passwordHash, /^\$2[aby]\$/);
  assert.notEqual(comparisons[2].passwordHash, disabledUser.passwordHash);
});

test('forgot-password returns the same result and only emails active accounts', async (t) => {
  const originalFindByEmail = UserModel.findByEmail;
  const originalCreateTransport = nodemailer.createTransport;
  const unknownEmail = `unknown-${Date.now()}@example.test`;
  const disabledEmail = `inactive-${Date.now()}@example.test`;
  const activeEmail = `active-${Date.now()}@example.test`;
  const sentEmails = [];
  let lookupUser = null;

  UserModel.findByEmail = async () => lookupUser;
  nodemailer.createTransport = () => ({
    sendMail: async (mailOptions) => {
      sentEmails.push(mailOptions);
    }
  });

  t.after(() => {
    UserModel.findByEmail = originalFindByEmail;
    nodemailer.createTransport = originalCreateTransport;
    deleteOtp(activeEmail);
  });

  const unknownResult = await authService.sendPasswordResetOtp(unknownEmail);
  lookupUser = { email: disabledEmail, fullName: 'Disabled User', isActive: false };
  const disabledResult = await authService.sendPasswordResetOtp(disabledEmail);
  lookupUser = { email: activeEmail, fullName: 'Active User', isActive: true };
  const activeResult = await authService.sendPasswordResetOtp(activeEmail);

  assert.equal(unknownResult.message, disabledResult.message);
  assert.equal(unknownResult.message, activeResult.message);
  assert.equal(sentEmails.length, 1);
  assert.equal(sentEmails[0].to, activeEmail);

  const unknownVerifyError = await authService
    .verifyPasswordResetOtp(unknownEmail, '000000')
    .then(() => null, (error) => error);
  const unknownResetError = await authService
    .resetPassword(unknownEmail, '000000', 'new-password')
    .then(() => null, (error) => error);
  const activeOtp = createOtp(activeEmail);
  const wrongActiveOtp = activeOtp === '000000' ? '000001' : '000000';
  const activeVerifyError = await authService
    .verifyPasswordResetOtp(activeEmail, wrongActiveOtp)
    .then(() => null, (error) => error);
  const activeResetError = await authService
    .resetPassword(activeEmail, wrongActiveOtp, 'new-password')
    .then(() => null, (error) => error);

  assert.equal(unknownVerifyError.statusCode, 400);
  assert.equal(unknownVerifyError.message, activeVerifyError.message);
  assert.equal(unknownResetError.message, activeResetError.message);
});
