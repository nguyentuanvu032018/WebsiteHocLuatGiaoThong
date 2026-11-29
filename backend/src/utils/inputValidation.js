function createValidationError(message) {
  const error = new Error(message);
  error.statusCode = 400;
  return error;
}

function parsePositiveInteger(value, fieldName = 'ID') {
  if (
    (typeof value !== 'string' && typeof value !== 'number') ||
    (typeof value === 'string' && !value.trim())
  ) {
    throw createValidationError(`${fieldName} phải là số nguyên dương hợp lệ`);
  }

  if (typeof value === 'string' && !/^\d+$/.test(value.trim())) {
    throw createValidationError(`${fieldName} phải là số nguyên dương hợp lệ`);
  }

  const parsedValue = Number(value);
  if (!Number.isSafeInteger(parsedValue) || parsedValue <= 0) {
    throw createValidationError(`${fieldName} phải là số nguyên dương hợp lệ`);
  }

  return parsedValue;
}

function parsePagination(query = {}, {
  defaultPage = 1,
  defaultLimit = 15,
  maxLimit = 100
} = {}) {
  const params = query || {};
  const page = params.page === undefined
    ? defaultPage
    : parsePositiveInteger(params.page, 'page');
  const limit = params.limit === undefined
    ? defaultLimit
    : parsePositiveInteger(params.limit, 'limit');

  if (limit > maxLimit) {
    throw createValidationError(`limit không được vượt quá ${maxLimit}`);
  }
  if (!Number.isSafeInteger((page - 1) * limit)) {
    throw createValidationError('page vượt quá giới hạn cho phép');
  }

  return { page, limit };
}

function normalizeImageUrl(value) {
  if (value === undefined || value === null) return value;
  if (typeof value !== 'string') {
    throw createValidationError('Đường dẫn ảnh không hợp lệ');
  }

  const imageUrl = value.trim();
  if (!imageUrl) return null;
  if (imageUrl.length > 255) {
    throw createValidationError('Đường dẫn ảnh không được vượt quá 255 ký tự');
  }
  if (/[\u0000-\u001f\u007f\\]/.test(imageUrl)) {
    throw createValidationError('Đường dẫn ảnh chỉ được là /uploads/... hoặc URL HTTPS hợp lệ');
  }

  if (imageUrl.startsWith('/uploads/')) {
    const localOrigin = 'https://local.invalid';
    let parsedUrl;
    let decodedPath;
    try {
      parsedUrl = new URL(imageUrl, localOrigin);
      decodedPath = decodeURIComponent(parsedUrl.pathname);
    } catch {
      throw createValidationError('Đường dẫn ảnh chỉ được là /uploads/... hoặc URL HTTPS hợp lệ');
    }

    if (
      parsedUrl.origin !== localOrigin ||
      !parsedUrl.pathname.startsWith('/uploads/') ||
      /[\u0000-\u001f\u007f\\]/.test(decodedPath) ||
      decodedPath.split(/[\\/]/).includes('..')
    ) {
      throw createValidationError('Đường dẫn ảnh chỉ được là /uploads/... hoặc URL HTTPS hợp lệ');
    }

    return imageUrl;
  }

  if (!/^https:\/\//i.test(imageUrl)) {
    throw createValidationError('Đường dẫn ảnh chỉ được là /uploads/... hoặc URL HTTPS hợp lệ');
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(imageUrl);
  } catch {
    throw createValidationError('Đường dẫn ảnh chỉ được là /uploads/... hoặc URL HTTPS hợp lệ');
  }

  if (
    parsedUrl.protocol !== 'https:' ||
    !parsedUrl.hostname ||
    parsedUrl.username ||
    parsedUrl.password
  ) {
    throw createValidationError('Đường dẫn ảnh chỉ được là /uploads/... hoặc URL HTTPS hợp lệ');
  }

  return imageUrl;
}

module.exports = {
  parsePositiveInteger,
  parsePagination,
  normalizeImageUrl
};
