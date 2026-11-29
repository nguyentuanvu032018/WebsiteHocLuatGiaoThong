const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const UserModel = require('../models/user.model');
const { 
  createOtp, 
  verifyOtp, 
  deleteOtp,
  createRegisterOtp,
  verifyRegisterOtp,
  deleteRegisterOtp
} = require('../utils/otpStore');
const { sendOtpEmail, sendRegisterOtpEmail } = require('../utils/email.service');
const {
  checkLoginLock,
  recordFailedAttempt,
  clearFailedAttempts
} = require('../utils/loginAttemptStore');
const { getJwtSecret, JWT_EXPIRES_IN } = require('../config/jwt.config');
const { deleteAvatarFile } = require('../utils/fileCleanup');
const {
  normalizeFullName,
  normalizePhone,
  validatePassword
} = require('../utils/userValidation');

const DUMMY_PASSWORD_HASH = bcrypt.hashSync('not-a-real-account-password', 10);
const PASSWORD_RESET_REQUEST_MESSAGE = 'Nếu email được đăng ký và tài khoản đang hoạt động, mã xác nhận sẽ được gửi. Vui lòng kiểm tra hộp thư (kể cả thư mục Spam).';
const INVALID_RESET_OTP_MESSAGE = 'Mã xác nhận không chính xác hoặc đã hết hạn. Vui lòng yêu cầu mã mới.';

/**
 * Lớp Dịch vụ Xác thực & Người dùng (Auth Service Class)
 * Chịu trách nhiệm xử lý toàn bộ logic nghiệp vụ về tài khoản, mã hóa và token
 */
class AuthService {
  /**
   * Sinh mã JWT Token cho đối tượng người dùng
   * @param {Object} user 
   * @returns {string} token
   */
  generateToken(user) {
    return jwt.sign(
      {
        id: user.id,
        email: user.email,
        role: user.role,
        tokenVersion: user.tokenVersion ?? 1
      },
      getJwtSecret(),
      { algorithm: 'HS256', expiresIn: JWT_EXPIRES_IN }
    );
  }

  /**
   * Bước 1: Gửi mã OTP xác nhận đăng ký tài khoản tới email
   * @param {Object} param0 
   * @returns {Promise<{ message: string }>}
   */
  async sendRegisterOtp({ fullName, email, password, phone, avatar = null }) {
    const normalizedFullName = normalizeFullName(fullName, 'Vui lòng nhập họ và tên của bạn');
    if (typeof email !== 'string' || !email.trim()) {
      throw { statusCode: 400, message: 'Vui lòng cung cấp địa chỉ email' };
    }
    if (typeof password !== 'string' || !password) {
      throw { statusCode: 400, message: 'Vui lòng nhập mật khẩu' };
    }

    const normalizedEmail = email.trim().toLowerCase();
    const normalizedPassword = validatePassword(password);
    const normalizedPhone = normalizePhone(phone);

    // 2. Kiểm tra định dạng email
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(normalizedEmail) || normalizedEmail.length > 150) {
      throw { statusCode: 400, message: 'Định dạng email không hợp lệ' };
    }

    // 4. Kiểm tra email đã tồn tại hay chưa thông qua UserModel
    const isExisted = await UserModel.existsByEmail(normalizedEmail);
    if (isExisted) {
      throw { statusCode: 409, message: 'Email này đã được đăng ký trong hệ thống. Vui lòng đăng nhập hoặc sử dụng email khác.' };
    }

    // 5. Băm mật khẩu bằng bcrypt trước khi lưu tạm
    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(normalizedPassword, salt);

    // 6. Tạo OTP 6 chữ số và lưu tạm thông tin đăng ký (hiệu lực 3 phút)
    const otp = createRegisterOtp(normalizedEmail, {
      fullName: normalizedFullName,
      email: email.trim(),
      passwordHash,
      phone: normalizedPhone,
      avatar: avatar || null
    });

    // 7. Gửi email chứa OTP (non-blocking / fire-and-forget an toàn)
    sendRegisterOtpEmail(normalizedEmail, otp, normalizedFullName).catch((smtpError) => {
      deleteRegisterOtp(normalizedEmail);
      console.error('[AuthService] Lỗi gửi email OTP đăng ký:', smtpError.message || smtpError);
    });

    return { 
      message: 'Mã xác nhận 6 chữ số đã được gửi đến email của bạn. Vui lòng kiểm tra hộp thư (kể cả thư mục Spam).' 
    };
  }

  /**
   * Bước 2: Xác minh OTP đăng ký và tạo tài khoản học viên chính thức
   * @param {Object} param0 
   * @returns {Promise<{ user: Object, token: string, message: string }>}
   */
  async verifyRegisterOtp({ email, otp }) {
    if (!email || !otp) {
      throw { statusCode: 400, message: 'Vui lòng cung cấp email và mã xác nhận' };
    }

    const normalizedEmail = email.trim().toLowerCase();

    // 1. Xác minh mã OTP trong registerStore
    const result = verifyRegisterOtp(normalizedEmail, String(otp).trim());
    if (!result.valid) {
      throw { statusCode: 400, message: result.reason };
    }

    const { userData } = result;
    if (!userData) {
      throw { statusCode: 400, message: 'Không tìm thấy dữ liệu đăng ký. Vui lòng thử lại.' };
    }

    // 2. Kiểm tra lại lần nữa email đã tồn tại hay chưa (phòng trường hợp race condition)
    const isExisted = await UserModel.existsByEmail(normalizedEmail);
    if (isExisted) {
      deleteRegisterOtp(normalizedEmail);
      throw { statusCode: 409, message: 'Email này đã được đăng ký trong hệ thống' };
    }

    // 3. Tạo học viên mới vào CSDL MySQL
    const newUser = await UserModel.create({
      fullName: userData.fullName,
      email: userData.email,
      passwordHash: userData.passwordHash,
      phone: userData.phone,
      avatar: userData.avatar || null,
      role: 'student'
    });

    // 4. Xóa OTP đăng ký đã dùng (giữ lại file avatar vừa gắn cho tài khoản mới)
    deleteRegisterOtp(normalizedEmail, { keepAvatar: true });

    // 5. Cấp phát JWT Token
    const token = this.generateToken(newUser);

    return {
      user: newUser.toJSON(),
      token,
      message: 'Đăng ký tài khoản học viên thành công!'
    };
  }

  /**
   * Xử lý tăng bộ đếm nhập sai và ném lỗi chuẩn (401 hoặc 429 khi đủ 5 lần)
   * @param {string} email
   */
  handleFailedLoginAttempt(email) {
    const failStatus = recordFailedAttempt(email);
    if (failStatus.capacityExceeded) {
      throw {
        statusCode: 503,
        message: 'Dịch vụ đăng nhập đang quá tải. Vui lòng thử lại sau ít phút.'
      };
    }
    if (failStatus.locked) {
      throw {
        statusCode: 429,
        message: `Bạn đã nhập sai mật khẩu 5 lần liên tiếp. Vui lòng đợi ${failStatus.remainingSeconds} giây trước khi thử lại.`,
        errors: { retryAfter: failStatus.remainingSeconds, scope: 'account' }
      };
    }
    throw {
      statusCode: 401,
      message: `Email hoặc mật khẩu không chính xác (Còn ${failStatus.remainingAttempts} lần thử)`,
      errors: { remainingAttempts: failStatus.remainingAttempts }
    };
  }

  /**
   * Đăng nhập hệ thống
   * @param {Object} param0 
   * @returns {Promise<{user: Object, token: string}>}
   */
  async loginUser({ email, password }) {
    if (!email || !password) {
      throw { statusCode: 400, message: 'Vui lòng nhập email và mật khẩu' };
    }

    const trimmedEmail = email.trim();

    // 0. Kiểm tra tài khoản có đang bị tạm khóa do nhập sai quá 5 lần không
    const lockStatus = checkLoginLock(trimmedEmail);
    if (lockStatus.locked) {
      throw {
        statusCode: 429,
        message: `Bạn đã nhập sai mật khẩu quá 5 lần. Vui lòng đợi ${lockStatus.remainingSeconds} giây trước khi thử lại.`,
        errors: { retryAfter: lockStatus.remainingSeconds, scope: 'account' }
      };
    }

    // 1. Tìm người dùng bằng email với cơ chế phân biệt chính xác chữ hoa và chữ thường (caseSensitive = true)
    const user = await UserModel.findByEmail(trimmedEmail, true);
    const userMatchesEmail = Boolean(user && user.email === trimmedEmail);

    // So sánh cả email không tồn tại bằng một hash giả để giảm khác biệt thời gian phản hồi.
    const passwordHash = userMatchesEmail ? user.passwordHash : DUMMY_PASSWORD_HASH;
    const isMatch = await bcrypt.compare(password, passwordHash);
    if (!userMatchesEmail || !isMatch) {
      this.handleFailedLoginAttempt(trimmedEmail);
    }

    // Chỉ kiểm tra trạng thái tài khoản sau khi đã so khớp mật khẩu.
    if (!user.isActive) {
      throw { statusCode: 403, message: 'Tài khoản của bạn đã bị khóa. Vui lòng liên hệ quản trị viên.' };
    }

    // 4. Đăng nhập thành công -> xóa bộ đếm sai
    clearFailedAttempts(trimmedEmail);

    // 5. Cấp phát JWT Token
    const token = this.generateToken(user);

    return {
      user: user.toJSON(),
      token
    };
  }

  /**
   * Lấy thông tin người dùng theo ID
   * @param {number} userId 
   * @returns {Promise<Object>}
   */
  async getUserById(userId) {
    const user = await UserModel.findById(userId);
    if (!user) {
      throw { statusCode: 404, message: 'Không tìm thấy thông tin người dùng' };
    }
    return user.toJSON();
  }

  async logout(userId) {
    const revoked = await UserModel.incrementTokenVersion(userId);
    if (!revoked) {
      throw { statusCode: 404, message: 'Tài khoản không còn tồn tại' };
    }
    return { message: 'Đăng xuất thành công. Phiên đăng nhập đã bị thu hồi.' };
  }

  /**
   * Cập nhật thông tin cá nhân (Họ và tên, SĐT, Avatar)
   * Tuyệt đối không cho phép đổi email hoặc mật khẩu qua hàm này
   */
  async updateProfile(userId, { fullName, phone, avatar }) {
    const normalizedFullName = normalizeFullName(fullName);
    const trimmedPhone = normalizePhone(phone);

    const user = await UserModel.findById(userId);
    if (!user) {
      throw { statusCode: 404, message: 'Không tìm thấy thông tin người dùng' };
    }

    const previousAvatar = user.avatar;
    const updatedUser = await UserModel.updateProfile(userId, {
      fullName: normalizedFullName,
      phone: trimmedPhone,
      avatar
    });

    if (avatar !== undefined && previousAvatar && previousAvatar !== avatar) {
      deleteAvatarFile(previousAvatar);
    }

    return updatedUser.toJSON();
  }

  /**
   * Bước 1: Gửi mã OTP 6 số về email để đặt lại mật khẩu
   * POST /api/v1/auth/forgot-password
   * @param {string} email 
   */
  async sendPasswordResetOtp(email) {
    if (!email || !email.trim()) {
      throw { statusCode: 400, message: 'Vui lòng cung cấp địa chỉ email' };
    }

    const normalizedEmail = email.trim().toLowerCase();

    // Kiểm tra email có tồn tại trong hệ thống
    const user = await UserModel.findByEmail(normalizedEmail);
    if (!user) {
      return { message: PASSWORD_RESET_REQUEST_MESSAGE };
    }

    // Kiểm tra tài khoản có bị khóa không
    if (!user.isActive) {
      return { message: PASSWORD_RESET_REQUEST_MESSAGE };
    }

    // Tạo OTP 6 chữ số, lưu vào store (hết hạn sau 3 phút)
    const otp = createOtp(normalizedEmail);

    // Gửi email chứa OTP — chạy nền (non-blocking) để tránh timeout HTTP
    // Nếu gửi thất bại, OTP sẽ tự hết hạn sau 3 phút
    sendOtpEmail(normalizedEmail, otp, user.fullName).catch((smtpError) => {
      // Xóa OTP vừa tạo vì email không gửi được
      deleteOtp(normalizedEmail);
      console.error('[AuthService] Lỗi gửi email OTP:', smtpError.message || smtpError);
    });

    return { message: PASSWORD_RESET_REQUEST_MESSAGE };
  }

  /**
   * Bước 2: Xác minh mã OTP người dùng nhập
   * POST /api/v1/auth/verify-otp
   * @param {string} email 
   * @param {string} otp 
   */
  async verifyPasswordResetOtp(email, otp) {
    if (!email || !otp) {
      throw { statusCode: 400, message: 'Vui lòng cung cấp email và mã xác nhận' };
    }

    const normalizedEmail = email.trim().toLowerCase();
    const result = verifyOtp(normalizedEmail, String(otp).trim());

    if (!result.valid) {
      throw { statusCode: 400, message: INVALID_RESET_OTP_MESSAGE };
    }

    return { message: 'Mã xác nhận hợp lệ. Bạn có thể đặt lại mật khẩu.' };
  }

  /**
   * Bước 3: Đặt lại mật khẩu mới sau khi OTP hợp lệ
   * POST /api/v1/auth/reset-password
   * @param {string} email 
   * @param {string} otp 
   * @param {string} newPassword 
   */
  async resetPassword(email, otp, newPassword) {
    if (!email || !otp || !newPassword) {
      throw { statusCode: 400, message: 'Vui lòng cung cấp đầy đủ email, mã xác nhận và mật khẩu mới' };
    }

    validatePassword(newPassword, 'Mật khẩu mới');

    const normalizedEmail = email.trim().toLowerCase();

    // Xác minh lại OTP lần cuối trước khi đổi mật khẩu
    const result = verifyOtp(normalizedEmail, String(otp).trim());
    if (!result.valid) {
      throw { statusCode: 400, message: INVALID_RESET_OTP_MESSAGE };
    }

    // Tìm người dùng
    const user = await UserModel.findByEmail(normalizedEmail);
    if (!user) {
      throw { statusCode: 404, message: 'Không tìm thấy tài khoản với email này' };
    }

    // Băm mật khẩu mới
    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(newPassword, salt);

    // Cập nhật mật khẩu vào CSDL
    await UserModel.updatePassword(user.id, passwordHash);

    // Xóa OTP đã dùng
    deleteOtp(normalizedEmail);

    return { message: 'Đặt lại mật khẩu thành công! Bạn có thể đăng nhập bằng mật khẩu mới.' };
  }
}

// Xuất ra một instance duy nhất (Singleton Pattern)
module.exports = new AuthService();
