const assert = require('node:assert/strict');
const test = require('node:test');
const AdminService = require('../src/services/admin.service');
const QuestionService = require('../src/services/question.service');
const AuthService = require('../src/services/auth.service');
const QuestionModel = require('../src/models/question.model');
const TrafficFineModel = require('../src/models/trafficFine.model');
const UserModel = require('../src/models/user.model');
const {
  parsePositiveInteger,
  parsePagination,
  normalizeImageUrl
} = require('../src/utils/inputValidation');

test('accepts only positive safe integer IDs', () => {
  assert.equal(parsePositiveInteger('12', 'ID câu hỏi'), 12);

  for (const value of [0, -1, 1.5, '1.5', '1e2', '0x10', 'abc', '', Number.MAX_SAFE_INTEGER + 1, null]) {
    assert.throws(
      () => parsePositiveInteger(value, 'ID câu hỏi'),
      error => error.statusCode === 400
    );
  }
});

test('validates pagination values and enforces the maximum limit', () => {
  assert.deepEqual(
    parsePagination({ page: '2', limit: '100' }, { defaultPage: 1, defaultLimit: 15 }),
    { page: 2, limit: 100 }
  );
  assert.deepEqual(
    parsePagination({}, { defaultPage: 1, defaultLimit: 15 }),
    { page: 1, limit: 15 }
  );

  for (const query of [
    { page: '0' },
    { page: '-1' },
    { page: '1.5' },
    { limit: '0' },
    { limit: '101' },
    { page: String(Number.MAX_SAFE_INTEGER), limit: '2' }
  ]) {
    assert.throws(
      () => parsePagination(query, { defaultPage: 1, defaultLimit: 15 }),
      error => error.statusCode === 400
    );
  }
});

test('allows only HTTPS or safe local uploads image URLs', () => {
  assert.equal(normalizeImageUrl('/uploads/questions/photo.png'), '/uploads/questions/photo.png');
  assert.equal(normalizeImageUrl('https://images.example.com/photo.png'), 'https://images.example.com/photo.png');
  assert.equal(normalizeImageUrl(''), null);
  assert.equal(normalizeImageUrl(undefined), undefined);

  for (const value of [
    'javascript:alert(1)',
    'data:image/svg+xml,<svg>',
    'http://images.example.com/photo.png',
    'https:images.example.com/photo.png',
    '//images.example.com/photo.png',
    '/uploads/../private.png',
    '/uploads/%2e%2e/private.png',
    `https://images.example.com/${'a'.repeat(250)}.png`,
    42
  ]) {
    assert.throws(
      () => normalizeImageUrl(value),
      error => error.statusCode === 400
    );
  }
});

test('admin fine listing rejects invalid pagination before querying the model', async () => {
  const originalFindWithFilter = TrafficFineModel.findWithFilter;
  let modelCalled = false;
  TrafficFineModel.findWithFilter = async () => {
    modelCalled = true;
    return { total: 0, page: 1, limit: 15, totalPages: 0, fines: [] };
  };

  try {
    await assert.rejects(
      AdminService.getFines({ query: { page: '-1', limit: '15' } }),
      error => error.statusCode === 400
    );
    assert.equal(modelCalled, false);

    await AdminService.getFines({ query: { page: '2', limit: '100' } });
    assert.equal(modelCalled, true);
  } finally {
    TrafficFineModel.findWithFilter = originalFindWithFilter;
  }
});

test('admin fine lookup rejects invalid IDs before querying the model', async () => {
  const originalFindById = TrafficFineModel.findById;
  let modelCalled = false;
  TrafficFineModel.findById = async () => {
    modelCalled = true;
    return null;
  };

  try {
    await assert.rejects(
      AdminService.getFineById({ params: { id: '0' } }),
      error => error.statusCode === 400
    );
    assert.equal(modelCalled, false);
  } finally {
    TrafficFineModel.findById = originalFindById;
  }
});

test('question service rejects invalid IDs and image URLs before model writes', async () => {
  const originalFindById = QuestionModel.findById;
  const originalCreate = QuestionModel.create;
  let modelCalled = false;
  QuestionModel.findById = async () => {
    modelCalled = true;
    return null;
  };
  QuestionModel.create = async () => {
    modelCalled = true;
    return { toJSON: () => ({}) };
  };

  try {
    await assert.rejects(
      QuestionService.getQuestionById('2.5'),
      error => error.statusCode === 400
    );
    await assert.rejects(
      QuestionService.createQuestion({
        chapterId: '3.5',
        content: 'Question',
        imageUrl: '/uploads/questions/photo.png',
        answers: [
          { answerText: 'Wrong', isCorrect: false },
          { answerText: 'Right', isCorrect: true }
        ]
      }),
      error => error.statusCode === 400
    );
    await assert.rejects(
      QuestionService.createQuestion({
        chapterId: '3',
        content: 'Question',
        imageUrl: 'javascript:alert(1)',
        answers: [
          { answerText: 'Wrong', isCorrect: false },
          { answerText: 'Right', isCorrect: true }
        ]
      }),
      error => error.statusCode === 400
    );
    assert.equal(modelCalled, false);
  } finally {
    QuestionModel.findById = originalFindById;
    QuestionModel.create = originalCreate;
  }
});

test('registration rejects invalid phone and overlong passwords before database lookup', async () => {
  const originalExistsByEmail = UserModel.existsByEmail;
  let databaseCalled = false;
  UserModel.existsByEmail = async () => {
    databaseCalled = true;
    return false;
  };

  const validRegistration = {
    fullName: 'Nguyễn Văn An',
    email: 'student@example.com',
    password: 'valid-password',
    phone: '0912345678'
  };

  try {
    await assert.rejects(
      AuthService.sendRegisterOtp({ ...validRegistration, phone: '123' }),
      error => error.statusCode === 400
    );
    await assert.rejects(
      AuthService.sendRegisterOtp({ ...validRegistration, password: 'ắ'.repeat(25) }),
      error => error.statusCode === 400
    );
    assert.equal(databaseCalled, false);
  } finally {
    UserModel.existsByEmail = originalExistsByEmail;
  }
});
