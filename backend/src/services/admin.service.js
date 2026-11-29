const AdminDashboardModel = require('../models/adminDashboard.model');
const TrafficSignModel = require('../models/trafficSign.model');
const ChapterModel = require('../models/chapter.model');
const LicenseTypeModel = require('../models/licenseType.model');
const ExamStructureRuleModel = require('../models/examRule.model');
const TrafficFineModel = require('../models/trafficFine.model');
const ExcelJS = require('exceljs');
const {
  parsePositiveInteger,
  parsePagination,
  normalizeImageUrl
} = require('../utils/inputValidation');

const response = (data, message, statusCode = 200) => ({ data, message, statusCode });
const createError = (message, statusCode) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

class AdminService {
  async exportDashboardActivity({ query = {} } = {}) {
    const period = query.period || 'month';
    const year = Number(query.year);
    const currentYear = new Date().getFullYear();

    if (!['month', 'quarter'].includes(period)) {
      throw createError('Chu kỳ báo cáo không hợp lệ.', 400);
    }

    if (!Number.isInteger(year) || year < 2000 || year > currentYear) {
      throw createError(`Năm báo cáo phải nằm trong khoảng 2000-${currentYear}.`, 400);
    }

    const { examRows, studentRows } = await AdminDashboardModel.getActivityReportRows({ period, year });
    const examByPeriod = new Map(examRows.map(row => [Number(row.period_number), row]));
    const studentsByPeriod = new Map(studentRows.map(row => [
      Number(row.period_number),
      Number(row.new_students) || 0
    ]));
    const periodCount = period === 'month' ? 12 : 4;
    const reportRows = Array.from({ length: periodCount }, (_, index) => {
      const periodNumber = index + 1;
      const exam = examByPeriod.get(periodNumber);
      const totalExams = Number(exam?.total_exams) || 0;
      const passedExams = Number(exam?.passed_exams) || 0;
      const failedExams = Number(exam?.failed_exams) || 0;
      const scoreSum = Number(exam?.score_sum) || 0;

      return {
        label: period === 'month'
          ? `Tháng ${String(periodNumber).padStart(2, '0')}`
          : `Quý ${periodNumber}`,
        newStudents: studentsByPeriod.get(periodNumber) || 0,
        totalExams,
        passedExams,
        failedExams,
        passRate: totalExams > 0 ? passedExams / totalExams : 0,
        averageScore: totalExams > 0 ? scoreSum / totalExams : 0,
        scoreSum
      };
    });

    const totalExams = reportRows.reduce((total, row) => total + row.totalExams, 0);
    const totalPassed = reportRows.reduce((total, row) => total + row.passedExams, 0);
    const totalFailed = reportRows.reduce((total, row) => total + row.failedExams, 0);
    const totalScore = reportRows.reduce((total, row) => total + row.scoreSum, 0);
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Tập Lái 24h';
    workbook.subject = 'Báo cáo hoạt động hệ thống';
    workbook.created = new Date();

    const worksheet = workbook.addWorksheet(period === 'month' ? 'Theo tháng' : 'Theo quý');
    worksheet.columns = [
      { width: 20 },
      { width: 18 },
      { width: 21 },
      { width: 15 },
      { width: 19 },
      { width: 15 },
      { width: 20 }
    ];
    worksheet.properties.tabColor = { argb: 'FF0F766E' };
    worksheet.views = [{ showGridLines: false, state: 'frozen', ySplit: 9 }];
    worksheet.pageSetup = {
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 1,
      margins: { left: 0.3, right: 0.3, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 }
    };
    const tableBorder = {
      top: { style: 'thin', color: { argb: 'FF94A3B8' } },
      left: { style: 'thin', color: { argb: 'FF94A3B8' } },
      bottom: { style: 'thin', color: { argb: 'FF94A3B8' } },
      right: { style: 'thin', color: { argb: 'FF94A3B8' } }
    };

    worksheet.mergeCells('A1:G1');
    worksheet.getCell('A1').value = 'BÁO CÁO HOẠT ĐỘNG HỆ THỐNG';
    worksheet.getCell('A1').font = { name: 'Arial', bold: true, size: 19, color: { argb: 'FFFFFFFF' } };
    worksheet.getCell('A1').alignment = { horizontal: 'center', vertical: 'middle' };
    worksheet.getCell('A1').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F766E' } };
    worksheet.getCell('A1').border = {
      top: { style: 'medium', color: { argb: 'FF0B4F4A' } },
      left: { style: 'medium', color: { argb: 'FF0B4F4A' } },
      bottom: { style: 'medium', color: { argb: 'FF0B4F4A' } },
      right: { style: 'medium', color: { argb: 'FF0B4F4A' } }
    };
    worksheet.getRow(1).height = 38;
    worksheet.mergeCells('A2:G2');
    worksheet.getCell('A2').value = `BÁO CÁO ${period === 'month' ? 'THEO THÁNG' : 'THEO QUÝ'} • NĂM ${year}`;
    worksheet.getCell('A2').font = { name: 'Arial', bold: true, size: 12, color: { argb: 'FF0F766E' } };
    worksheet.getCell('A2').alignment = { horizontal: 'center', vertical: 'middle' };
    worksheet.getRow(2).height = 25;
    worksheet.mergeCells('A3:G3');
    worksheet.getCell('A3').value = `Tạo lúc ${new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}  |  Số liệu gồm học viên mới và bài thi đã nộp`;
    worksheet.getCell('A3').font = { name: 'Arial', size: 9, color: { argb: 'FF64748B' } };
    worksheet.getCell('A3').alignment = { horizontal: 'center', vertical: 'middle' };
    worksheet.getRow(3).height = 21;
    worksheet.addRow([]);
    worksheet.getRow(4).height = 9;

    const totalNewStudents = reportRows.reduce((total, row) => total + row.newStudents, 0);
    const totalPassRate = totalExams > 0 ? totalPassed / totalExams : 0;
    const totalAverageScore = totalExams > 0 ? totalScore / totalExams : 0;
    const summaryCards = [
      { start: 'A', end: 'B', label: 'HỌC VIÊN MỚI', value: totalNewStudents, note: 'Tài khoản đăng ký trong năm', color: 'FF2563EB', pale: 'FFEFF6FF' },
      { start: 'C', end: 'D', label: 'LƯỢT THI ĐÃ NỘP', value: totalExams, note: `${totalPassed} đạt  •  ${totalFailed} chưa đạt`, color: 'FF0F766E', pale: 'FFECFDF5' },
      { start: 'E', end: 'F', label: 'TỶ LỆ ĐẠT', value: totalPassRate, note: 'Tính trên lượt thi đã nộp', color: 'FF16A34A', pale: 'FFF0FDF4', numberFormat: '0.0%' },
      { start: 'G', end: 'G', label: 'ĐIỂM TRUNG BÌNH', value: totalAverageScore, note: 'Số câu đúng mỗi lượt', color: 'FF7C3AED', pale: 'FFF5F3FF', numberFormat: '0.0' }
    ];

    summaryCards.forEach((card) => {
      const ranges = [
        { row: 5, value: card.label, font: { name: 'Arial', bold: true, size: 9, color: { argb: card.color } }, fill: card.pale },
        { row: 6, value: card.value, font: { name: 'Arial', bold: true, size: 21, color: { argb: card.color } }, fill: 'FFFFFFFF' },
        { row: 7, value: card.note, font: { name: 'Arial', size: 9, color: { argb: 'FF64748B' } }, fill: card.pale }
      ];

      ranges.forEach((item) => {
        const range = `${card.start}${item.row}:${card.end}${item.row}`;
        if (card.start !== card.end) worksheet.mergeCells(range);
        const cell = worksheet.getCell(`${card.start}${item.row}`);
        cell.value = item.value;
        cell.font = item.font;
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: item.fill } };
        cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
        cell.border = {
          top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          right: { style: 'thin', color: { argb: 'FFE2E8F0' } }
        };
        if (item.row === 6 && card.numberFormat) cell.numFmt = card.numberFormat;
      });
    });
    worksheet.getRow(5).height = 22;
    worksheet.getRow(6).height = 36;
    worksheet.getRow(7).height = 24;
    worksheet.addRow([]);
    worksheet.getRow(8).height = 10;

    const headerRow = worksheet.addRow([
      'Kỳ',
      'Học viên mới',
      'Lượt thi đã nộp',
      'Thi đạt',
      'Thi không đạt',
      'Tỷ lệ đạt',
      'Điểm trung bình'
    ]);
    headerRow.height = 30;
    headerRow.eachCell((cell) => {
      cell.font = { name: 'Arial', bold: true, size: 10, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF164E63' } };
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FF164E63' } },
        left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        bottom: { style: 'medium', color: { argb: 'FF0F766E' } },
        right: { style: 'thin', color: { argb: 'FFCBD5E1' } }
      };
    });

    reportRows.forEach((row, index) => {
      const excelRow = worksheet.addRow([
        row.label,
        row.newStudents,
        row.totalExams,
        row.passedExams,
        row.failedExams,
        row.passRate,
        row.averageScore
      ]);
      excelRow.height = 25;
      excelRow.eachCell((cell, columnNumber) => {
        cell.font = { name: 'Arial', size: 10, color: { argb: 'FF334155' } };
        cell.alignment = {
          horizontal: columnNumber === 1 ? 'left' : 'center',
          vertical: 'middle'
        };
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: index % 2 === 0 ? 'FFFFFFFF' : 'FFF1F5F9' }
        };
        cell.border = tableBorder;
      });
      excelRow.getCell(1).font = { name: 'Arial', bold: true, size: 10, color: { argb: 'FF0F766E' } };
      excelRow.getCell(4).font = { name: 'Arial', bold: true, size: 10, color: { argb: 'FF15803D' } };
      excelRow.getCell(5).font = { name: 'Arial', bold: true, size: 10, color: { argb: 'FFDC2626' } };
      excelRow.getCell(6).numFmt = '0.0%';
      excelRow.getCell(7).numFmt = '0.0';
    });

    const totalRow = worksheet.addRow([
      `TỔNG NĂM ${year}`,
      totalNewStudents,
      totalExams,
      totalPassed,
      totalFailed,
      totalPassRate,
      totalAverageScore
    ]);
    totalRow.height = 29;
    totalRow.eachCell((cell) => {
      cell.font = { name: 'Arial', bold: true, size: 10, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F766E' } };
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      cell.border = {
        top: { style: 'medium', color: { argb: 'FF0B4F4A' } },
        left: { style: 'thin', color: { argb: 'FF99F6E4' } },
        bottom: { style: 'medium', color: { argb: 'FF0B4F4A' } },
        right: { style: 'thin', color: { argb: 'FF99F6E4' } }
      };
    });
    totalRow.getCell(1).alignment = { horizontal: 'left', vertical: 'middle' };
    totalRow.getCell(6).numFmt = '0.0%';
    totalRow.getCell(7).numFmt = '0.0';

    worksheet.autoFilter = {
      from: 'A9',
      to: `G${9 + periodCount}`
    };
    const noteRow = worksheet.addRow([]);
    noteRow.height = 9;
    worksheet.mergeCells(`A${noteRow.number + 1}:G${noteRow.number + 1}`);
    const footer = worksheet.getCell(`A${noteRow.number + 1}`);
    footer.value = 'Ghi chú: “Thi không đạt” là lượt thi chưa đạt; chỉ tính các lượt đã nộp bài.';
    footer.font = { name: 'Arial', italic: true, size: 9, color: { argb: 'FF64748B' } };
    footer.alignment = { vertical: 'middle' };
    worksheet.getRow(noteRow.number + 1).height = 20;

    const buffer = await workbook.xlsx.writeBuffer();
    return {
      buffer,
      fileName: `hoat-dong-he-thong-${period === 'month' ? 'thang' : 'quy'}-${year}.xlsx`
    };
  }

  async getDashboardStats() {
    const stats = await AdminDashboardModel.getStats();
    const totalExams = Number(stats.examStats[0].total_exams) || 0;
    const passedExams = Number(stats.examStats[0].passed_exams) || 0;
    const failedExams = Number(stats.examStats[0].failed_exams) || 0;
    const paralysisFailedExams = Number(stats.examStats[0].paralysis_failed_exams) || 0;
    const passRate = totalExams > 0 ? Math.round((passedExams / totalExams) * 100) : 0;
    const averageScore = Number(Number(stats.examStats[0].average_score).toFixed(1)) || 0;

    const licenseStats = stats.licenseStatsRows.map(row => {
      const total = Number(row.total_exams) || 0;
      const passed = Number(row.passed_exams) || 0;
      const failed = Number(row.failed_exams) || 0;
      return {
        id: row.id,
        code: row.code,
        name: row.name,
        totalQuestions: row.total_questions,
        passingScore: row.passing_score,
        totalExams: total,
        passedExams: passed,
        failedExams: failed,
        passRate: total > 0 ? Math.round((passed / total) * 100) : 0,
        averageScore: Number(Number(row.average_score).toFixed(1))
      };
    });

    const chapterStats = stats.chapterStatsRows.map(row => ({
      id: row.id,
      title: row.title,
      questionCount: Number(row.question_count) || 0,
      paralysisCount: Number(row.paralysis_count) || 0
    }));

    const trendMap = new Map();
    stats.trendRows.forEach(row => {
      const total = Number(row.total_count) || 0;
      const passed = Number(row.passed_count) || 0;
      const failed = Number(row.failed_count) || 0;
      trendMap.set(row.raw_date, {
        dateLabel: row.date_label,
        totalCount: total,
        passedCount: passed,
        failedCount: failed,
        passRate: total > 0 ? Math.round((passed / total) * 100) : 0
      });
    });

    const trends = [];
    for (let i = 6; i >= 0; i--) {
      const date = new Date();
      date.setDate(date.getDate() - i);
      const yyyy = date.getFullYear();
      const mm = String(date.getMonth() + 1).padStart(2, '0');
      const dd = String(date.getDate()).padStart(2, '0');
      const dateKey = `${yyyy}-${mm}-${dd}`;
      const dateLabel = `${dd}/${mm}`;
      trends.push(trendMap.has(dateKey)
        ? { dateKey, ...trendMap.get(dateKey) }
        : { dateKey, dateLabel, totalCount: 0, passedCount: 0, failedCount: 0, passRate: 0 });
    }

    const recentExams = stats.recentExamsRows.map(row => ({
      id: row.id,
      userName: row.user_name,
      userEmail: row.user_email,
      licenseCode: row.license_code,
      score: row.score,
      totalQuestions: row.total_questions,
      isPassed: !!row.is_passed,
      hasParalysisFailed: !!row.has_paralysis_failed,
      timeSpentSeconds: row.time_spent_seconds,
      submittedAt: row.submitted_at
    }));

    const topStudents = stats.topStudentsRows.map(row => ({
      id: row.id,
      fullName: row.full_name,
      email: row.email,
      examCount: Number(row.exam_count) || 0,
      passedCount: Number(row.passed_count) || 0,
      passRate: Number(row.exam_count) > 0
        ? Math.round((Number(row.passed_count) / Number(row.exam_count)) * 100)
        : 0,
      avgScore: Number(Number(row.avg_score).toFixed(1)) || 0
    }));

    return response({
      kpi: {
        totalStudents: stats.userCount[0].total,
        totalAdmins: stats.adminCount[0].total,
        totalQuestions: stats.questionCount[0].total,
        totalParalysisQuestions: Number(stats.questionCount[0].paralysis_count) || 0,
        totalExams,
        passedExams,
        failedExams,
        normalFailedExams: Math.max(0, failedExams - paralysisFailedExams),
        paralysisFailedExams,
        passRate,
        averageScore,
        totalSigns: stats.signCount[0].total,
        totalFines: stats.fineCount[0].total
      },
      licenseStats,
      chapterStats,
      trends,
      recentExams,
      topStudents
    }, 'Lấy dữ liệu thống kê Dashboard thành công');
  }

  async getSignCategories() {
    return response({ categories: await TrafficSignModel.getCategories() }, 'Lấy danh sách nhóm biển báo thành công');
  }

  async getSigns({ query }) {
    const { page, limit } = parsePagination(query, { defaultPage: 1, defaultLimit: 20 });
    const categoryId = query.categoryId === undefined || query.categoryId === ''
      ? null
      : parsePositiveInteger(query.categoryId, 'categoryId');
    const keyword = query.keyword ? String(query.keyword).trim() : '';
    const result = await TrafficSignModel.findWithFilter({ categoryId, keyword, page, limit });
    return response({
      total: result.total,
      page: result.page,
      limit: result.limit,
      totalPages: result.totalPages,
      signs: result.signs.map(sign => sign.toJSON())
    }, 'Lấy danh sách biển báo thành công');
  }

  async createSign({ body, file }) {
    const { categoryId, signCode, name, description } = body || {};
    const validCategoryId = parsePositiveInteger(categoryId, 'categoryId');
    const imageUrl = normalizeImageUrl(file ? `/uploads/signs/${file.filename}` : body?.imageUrl);
    const sign = await TrafficSignModel.create({ categoryId: validCategoryId, signCode, name, description, imageUrl });
    return response({ sign: sign.toJSON() }, 'Thêm biển báo mới thành công', 201);
  }

  async updateSign({ params, body, file }) {
    const { categoryId, signCode, name, description } = body || {};
    const signId = parsePositiveInteger(params.id, 'ID biển báo');
    const validCategoryId = parsePositiveInteger(categoryId, 'categoryId');
    const imageUrl = normalizeImageUrl(file ? `/uploads/signs/${file.filename}` : body?.imageUrl);
    const sign = await TrafficSignModel.update(signId, {
      categoryId: validCategoryId,
      signCode,
      name,
      description,
      imageUrl
    });
    return response({ sign: sign.toJSON() }, 'Cập nhật biển báo thành công');
  }

  async uploadSignImage({ file }) {
    if (!file) throw createError('Vui lòng chọn tệp hình ảnh để tải lên', 400);
    return response({ imageUrl: `/uploads/signs/${file.filename}` }, 'Tải ảnh biển báo lên thành công');
  }

  async deleteSign({ params }) {
    await TrafficSignModel.deleteById(parsePositiveInteger(params.id, 'ID biển báo'));
    return response({}, 'Xóa biển báo thành công');
  }

  async getChapters() {
    const chapters = await ChapterModel.findAll();
    return response({ chapters: chapters.map(chapter => chapter.toJSON()) }, 'Lấy danh sách chương lý thuyết thành công');
  }

  async getChapterById({ params }) {
    const chapterId = parsePositiveInteger(params.id, 'ID chương');
    const chapter = await ChapterModel.findById(chapterId);
    if (!chapter) throw createError(`Không tìm thấy chương lý thuyết với ID = ${params.id}`, 404);
    return response({ chapter: chapter.toJSON() }, 'Lấy chi tiết chương thành công');
  }

  async createChapter({ body }) {
    const { title, description, orderNumber } = body || {};
    const chapter = await ChapterModel.create({ title, description, orderNumber });
    return response({ chapter: chapter.toJSON() }, 'Thêm mới chương lý thuyết thành công', 201);
  }

  async updateChapter({ params, body }) {
    const { title, description, orderNumber } = body || {};
    const chapterId = parsePositiveInteger(params.id, 'ID chương');
    const chapter = await ChapterModel.update(chapterId, { title, description, orderNumber });
    return response({ chapter: chapter.toJSON() }, 'Cập nhật chương lý thuyết thành công');
  }

  async deleteChapter({ params }) {
    await ChapterModel.deleteById(parsePositiveInteger(params.id, 'ID chương'));
    return response({}, 'Xóa chương lý thuyết thành công');
  }

  async getLicenseTypes() {
    const licenseTypes = await LicenseTypeModel.findAll({ activeOnly: false, includeStats: true });
    return response({ licenseTypes: licenseTypes.map(license => license.toJSON()) }, 'Lấy danh sách phòng thi / hạng bằng thành công');
  }

  async getLicenseTypeById({ params }) {
    const licenseId = parsePositiveInteger(params.id, 'ID hạng bằng');
    const license = await LicenseTypeModel.findById(licenseId, true);
    if (!license) throw createError('Không tìm thấy phòng thi / hạng bằng', 404);
    return response({ licenseType: license.toJSON() }, 'Lấy chi tiết phòng thi thành công');
  }

  async createLicenseType({ body }) {
    const license = await LicenseTypeModel.create(body);
    return response({ licenseType: license.toJSON() }, 'Thêm mới phòng thi / hạng bằng sát hạch thành công', 201);
  }

  async updateLicenseType({ params, body }) {
    const licenseId = parsePositiveInteger(params.id, 'ID hạng bằng');
    const license = await LicenseTypeModel.update(licenseId, body);
    return response({ licenseType: license.toJSON() }, 'Cập nhật cấu hình phòng thi thành công');
  }

  async toggleLicenseTypeStatus({ params }) {
    const licenseId = parsePositiveInteger(params.id, 'ID hạng bằng');
    const license = await LicenseTypeModel.toggleActive(licenseId);
    const statusText = license.isActive ? 'Đã mở phòng thi' : 'Đã đóng phòng thi';
    return response({ licenseType: license.toJSON() }, `${statusText} thành công`);
  }

  async deleteLicenseType({ params }) {
    await LicenseTypeModel.deleteById(parsePositiveInteger(params.id, 'ID hạng bằng'));
    return response({}, 'Đã xóa phòng thi sát hạch thành công');
  }

  async getLicenseMatrix({ params }) {
    const licenseId = parsePositiveInteger(params.id, 'ID hạng bằng');
    const license = await LicenseTypeModel.findById(licenseId);
    if (!license) throw createError('Không tìm thấy phòng thi', 404);
    const chapters = await ChapterModel.findAll();
    const existingRules = await ExamStructureRuleModel.findByLicenseTypeId(licenseId);
    const ruleMap = new Map();
    existingRules.forEach(rule => ruleMap.set(rule.chapterId, rule));
    const matrix = chapters.map(chapter => {
      const existing = ruleMap.get(chapter.id);
      return {
        chapterId: chapter.id,
        chapterTitle: chapter.title,
        orderNumber: chapter.orderNumber,
        totalQuestionsInBank: chapter.totalQuestions || 0,
        paralysisInBank: chapter.paralysisQuestions || 0,
        questionCount: existing ? existing.questionCount : 0,
        paralysisCount: existing ? existing.paralysisCount : 0
      };
    });
    return response({ licenseType: license.toJSON(), matrix }, 'Lấy ma trận cấu hình đề thi thành công');
  }

  async updateLicenseMatrix({ params, body }) {
    const { rules } = body || {};
    if (!Array.isArray(rules)) {
      throw createError('Dữ liệu ma trận quy tắc không hợp lệ (cần danh sách mảng)', 400);
    }
    const licenseId = parsePositiveInteger(params.id, 'ID hạng bằng');
    const normalizedRules = rules.map(rule => {
      if (!rule || typeof rule !== 'object') {
        throw createError('Dữ liệu ma trận quy tắc không hợp lệ', 400);
      }
      return {
        ...rule,
        chapterId: parsePositiveInteger(rule.chapterId, 'chapterId')
      };
    });
    const license = await LicenseTypeModel.findById(licenseId);
    if (!license) throw createError('Không tìm thấy phòng thi', 404);
    const totalConfiguredQuestions = normalizedRules.reduce((sum, rule) => sum + Number(rule.questionCount || 0), 0);
    if (totalConfiguredQuestions !== license.totalQuestions) {
      throw createError(
        `Tổng số câu hỏi trong ma trận (${totalConfiguredQuestions} câu) không khớp với tổng số câu quy định của phòng thi Hạng ${license.code} (${license.totalQuestions} câu). Vui lòng kiểm tra lại.`,
        400
      );
    }
    await ExamStructureRuleModel.saveRules(licenseId, normalizedRules);
    return response({ totalQuestions: totalConfiguredQuestions }, 'Đã lưu cấu hình ma trận đề thi thành công');
  }

  async getFineCategories() {
    return response({ categories: await TrafficFineModel.getCategories() }, 'Lấy danh mục nhóm phương tiện xử phạt thành công');
  }

  async getFines({ query = {} } = {}) {
    const { vehicleType, fineCategoryId, keyword, minFine, maxFine, page = 1, limit = 15 } = query;
    const pagination = parsePagination({ page, limit }, { defaultPage: 1, defaultLimit: 15 });
    const result = await TrafficFineModel.findWithFilter({
      vehicleType,
      fineCategoryId: fineCategoryId === undefined || fineCategoryId === ''
        ? null
        : parsePositiveInteger(fineCategoryId, 'fineCategoryId'),
      keyword,
      minFine: minFine ? Number(minFine) : null,
      maxFine: maxFine ? Number(maxFine) : null,
      page: pagination.page,
      limit: pagination.limit
    });
    return response({
      total: result.total,
      page: result.page,
      limit: result.limit,
      totalPages: result.totalPages,
      fines: result.fines.map(fine => fine.toJSON())
    }, 'Lấy danh sách mức xử phạt vi phạm thành công');
  }

  async getFineById({ params }) {
    const fineId = parsePositiveInteger(params.id, 'ID mức phạt');
    const fine = await TrafficFineModel.findById(fineId);
    if (!fine) throw createError('Không tìm thấy thông tin mức xử phạt', 404);
    return response({ fine: fine.toJSON() }, 'Lấy chi tiết mức xử phạt thành công');
  }

  async createFine({ body }) {
    const fineCategoryId = parsePositiveInteger(
      body?.fineCategoryId ?? body?.fine_category_id,
      'fineCategoryId'
    );
    const fine = await TrafficFineModel.create({ ...body, fineCategoryId });
    return response({ fine: fine.toJSON() }, 'Thêm mới mức xử phạt vi phạm thành công', 201);
  }

  async updateFine({ params, body }) {
    const fineId = parsePositiveInteger(params.id, 'ID mức phạt');
    const fineCategoryId = body?.fineCategoryId ?? body?.fine_category_id;
    const updates = { ...body };
    if (fineCategoryId !== undefined) {
      updates.fineCategoryId = parsePositiveInteger(fineCategoryId, 'fineCategoryId');
    }
    const fine = await TrafficFineModel.update(fineId, updates);
    return response({ fine: fine.toJSON() }, 'Cập nhật mức xử phạt vi phạm thành công');
  }

  async deleteFine({ params }) {
    await TrafficFineModel.deleteById(parsePositiveInteger(params.id, 'ID mức phạt'));
    return response({}, 'Đã xóa mức xử phạt thành công');
  }
}

module.exports = new AdminService();
