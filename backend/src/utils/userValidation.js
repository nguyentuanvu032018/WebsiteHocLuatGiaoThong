const MAX_FULL_NAME_LENGTH = 100;
const DISALLOWED_FULL_NAME_CHARACTERS = /[<>\u0000-\u001f\u007f]/;
const PHONE_PATTERN = /^[0-9+() -]{8,15}$/;
const MIN_PASSWORD_LENGTH = 6;
const MAX_PASSWORD_BYTES = 72;

function normalizeFullName(value, requiredMessage = 'Họ và tên không được để trống') {
  if (typeof value !== 'string' || !value.trim()) {
    throw { statusCode: 400, message: requiredMessage };
  }

  const fullName = value.trim();
  if (fullName.length > MAX_FULL_NAME_LENGTH || DISALLOWED_FULL_NAME_CHARACTERS.test(fullName)) {
    throw {
      statusCode: 400,
      message: 'Họ và tên không hợp lệ (tối đa 100 ký tự và không chứa ký tự HTML).'
    };
  }

  return fullName;
}

function normalizePhone(value) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') {
    throw { statusCode: 400, message: 'Số điện thoại không hợp lệ (từ 8-15 ký tự số)' };
  }

  const phone = value.trim();
  if (!phone) return null;
  if (!PHONE_PATTERN.test(phone)) {
    throw { statusCode: 400, message: 'Số điện thoại không hợp lệ (từ 8-15 ký tự số)' };
  }

  return phone;
}

function validatePassword(password, fieldName = 'Mật khẩu') {
  if (
    typeof password !== 'string' ||
    password.length < MIN_PASSWORD_LENGTH ||
    Buffer.byteLength(password, 'utf8') > MAX_PASSWORD_BYTES
  ) {
    throw {
      statusCode: 400,
      message: `${fieldName} phải có ít nhất ${MIN_PASSWORD_LENGTH} ký tự và không vượt quá ${MAX_PASSWORD_BYTES} byte.`
    };
  }

  return password;
}

module.exports = { normalizeFullName, normalizePhone, validatePassword };
