const assert = require('node:assert/strict');
const test = require('node:test');
const {
  normalizeFullName,
  normalizePhone,
  validatePassword
} = require('../src/utils/userValidation');

test('trims and accepts ordinary Vietnamese names', () => {
  assert.equal(normalizeFullName('  Nguyễn Văn An  '), 'Nguyễn Văn An');
});

test('normalizes optional phone numbers and rejects invalid values', () => {
  assert.equal(normalizePhone('  0912345678  '), '0912345678');
  assert.equal(normalizePhone(undefined), null);
  assert.equal(normalizePhone('   '), null);

  for (const value of [12345678, '1234567', '1234567890123456', '<script>']) {
    assert.throws(
      () => normalizePhone(value),
      error => error.statusCode === 400
    );
  }
});

test('limits passwords to bcrypt-supported UTF-8 byte length', () => {
  assert.equal(validatePassword('123456'), '123456');

  for (const value of ['12345', 'ắ'.repeat(25), null]) {
    assert.throws(
      () => validatePassword(value),
      error => error.statusCode === 400
    );
  }
});

test('rejects empty names, HTML markup, control characters, and names over the database limit', () => {
  for (const value of ['', '   ', '<img src=x onerror=alert(1)>', 'Tên\nMới', 'a'.repeat(101)]) {
    assert.throws(
      () => normalizeFullName(value),
      (error) => error.statusCode === 400
    );
  }
});
