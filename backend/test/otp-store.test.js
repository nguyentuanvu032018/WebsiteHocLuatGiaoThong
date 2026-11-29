const assert = require('node:assert/strict');
const test = require('node:test');
const {
  createOtp,
  verifyOtp,
  deleteOtp,
  createRegisterOtp,
  verifyRegisterOtp,
  deleteRegisterOtp
} = require('../src/utils/otpStore');

test('generates six-digit OTP codes and normalizes email keys in both stores', (t) => {
  const passwordResetEmail = `  Reset-${Date.now()}@Example.Test  `;
  const registrationEmail = `  Register-${Date.now()}@Example.Test  `;
  t.after(() => {
    deleteOtp(passwordResetEmail);
    deleteRegisterOtp(registrationEmail);
  });

  const resetOtp = createOtp(passwordResetEmail);
  assert.match(resetOtp, /^\d{6}$/);
  assert.equal(verifyOtp(passwordResetEmail.trim().toLowerCase(), resetOtp).valid, true);
  deleteOtp(passwordResetEmail.toUpperCase());
  assert.equal(verifyOtp(passwordResetEmail, resetOtp).valid, false);

  const userData = { email: registrationEmail.trim(), avatar: null };
  const registerOtp = createRegisterOtp(registrationEmail, userData);
  assert.match(registerOtp, /^\d{6}$/);
  assert.equal(
    verifyRegisterOtp(registrationEmail.trim().toLowerCase(), registerOtp).valid,
    true
  );
  deleteRegisterOtp(registrationEmail.toUpperCase());
  assert.equal(verifyRegisterOtp(registrationEmail, registerOtp).valid, false);
});
