const assert = require('node:assert/strict');
const test = require('node:test');
const {
  MAX_TRACKED_EMAILS,
  recordFailedAttempt,
  clearFailedAttempts
} = require('../src/utils/loginAttemptStore');
const {
  MAX_PENDING_OTP_ENTRIES,
  createOtp,
  createRegisterOtp,
  deleteOtp
} = require('../src/utils/otpStore');

test('bounds failed-login tracking and rejects new keys when full', (t) => {
  const keys = Array.from({ length: MAX_TRACKED_EMAILS }, (_, index) => `login-limit-${index}@example.test`);
  t.after(() => keys.forEach(clearFailedAttempts));

  for (const key of keys) {
    recordFailedAttempt(key);
  }

  assert.equal(recordFailedAttempt('login-limit-overflow@example.test').capacityExceeded, true);
});

test('bounds pending OTP entries across registration and password-reset stores', (t) => {
  const emails = Array.from({ length: MAX_PENDING_OTP_ENTRIES }, (_, index) => `otp-limit-${index}@example.test`);
  t.after(() => emails.forEach(deleteOtp));

  for (const email of emails) {
    createOtp(email);
  }

  assert.throws(
    () => createRegisterOtp('otp-limit-overflow@example.test', { avatar: null }),
    (error) => error.statusCode === 503
  );
  assert.doesNotThrow(() => createOtp(emails[0]));
});
