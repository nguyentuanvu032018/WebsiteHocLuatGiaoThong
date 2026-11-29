const assert = require('node:assert/strict');
const test = require('node:test');
const nodemailer = require('nodemailer');
const { sendOtpEmail, sendRegisterOtpEmail } = require('../src/utils/email.service');

test('escapes fullName in password-reset and registration OTP emails', async (t) => {
  const originalCreateTransport = nodemailer.createTransport;
  let sentMail;
  nodemailer.createTransport = () => ({
    sendMail: async (mailOptions) => {
      sentMail = mailOptions;
    }
  });
  t.after(() => {
    nodemailer.createTransport = originalCreateTransport;
  });

  const fullName = '<img src="x" onerror="alert(1)"> & \'';
  const escapedName = '&lt;img src=&quot;x&quot; onerror=&quot;alert(1)&quot;&gt; &amp; &#39;';

  await sendRegisterOtpEmail('student@example.test', '123456', fullName);
  assert.ok(sentMail.html.includes(`<strong>${escapedName}</strong>`));
  assert.ok(!sentMail.html.includes('<img src="x"'));

  await sendOtpEmail('student@example.test', '654321', fullName);
  assert.ok(sentMail.html.includes(`<strong>${escapedName}</strong>`));
  assert.ok(!sentMail.html.includes('<img src="x"'));
});
