const assert = require('node:assert/strict');
const test = require('node:test');
const ExcelJS = require('exceljs');
const { pool } = require('../src/config/db.config');
const AdminDashboardModel = require('../src/models/adminDashboard.model');
const adminService = require('../src/services/admin.service');

test('rejects unsupported dashboard activity report periods', async () => {
  await assert.rejects(
    adminService.exportDashboardActivity({ query: { period: 'week', year: new Date().getFullYear() } }),
    (error) => error.statusCode === 400
  );
});

test('queries only submitted exam activity and student registrations within the selected year', async (t) => {
  const originalQuery = pool.query;
  const queries = [];
  t.after(() => {
    pool.query = originalQuery;
  });
  pool.query = async (sql, params) => {
    queries.push({ sql, params });
    return [[]];
  };

  await AdminDashboardModel.getActivityReportRows({ period: 'quarter', year: 2026 });

  assert.equal(queries.length, 2);
  assert.match(queries[0].sql, /QUARTER\(s\.submitted_at\)/);
  assert.match(queries[0].sql, /s\.submitted_at >= \? AND s\.submitted_at < \?/);
  assert.match(queries[1].sql, /QUARTER\(u\.created_at\)/);
  assert.match(queries[1].sql, /u\.role = 'student'/);
  assert.deepEqual(queries[0].params, ['2026-01-01 00:00:00', '2027-01-01 00:00:00']);
});

test('exports monthly activity with empty months and a yearly total', async (t) => {
  const originalMethod = AdminDashboardModel.getActivityReportRows;
  t.after(() => {
    AdminDashboardModel.getActivityReportRows = originalMethod;
  });
  AdminDashboardModel.getActivityReportRows = async () => ({
    examRows: [{
      period_number: 2,
      total_exams: 4,
      passed_exams: 3,
      failed_exams: 1,
      score_sum: 120
    }],
    studentRows: [{ period_number: 2, new_students: 2 }]
  });

  const report = await adminService.exportDashboardActivity({
    query: { period: 'month', year: new Date().getFullYear() }
  });
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(report.buffer);
  const worksheet = workbook.getWorksheet('Theo tháng');

  assert.equal(worksheet.rowCount, 24);
  assert.equal(worksheet.getCell('A6').value, 2);
  assert.equal(worksheet.getCell('C6').value, 4);
  assert.equal(worksheet.getCell('E6').value, 0.75);
  assert.equal(worksheet.getCell('A10').value, 'Tháng 01');
  assert.equal(worksheet.getCell('C10').value, 0);
  assert.equal(worksheet.getCell('A11').value, 'Tháng 02');
  assert.equal(worksheet.getCell('B11').value, 2);
  assert.equal(worksheet.getCell('C11').value, 4);
  assert.equal(worksheet.getCell('F11').value, 0.75);
  assert.equal(worksheet.getCell('A22').value, `TỔNG NĂM ${new Date().getFullYear()}`);
  assert.equal(worksheet.getCell('C22').value, 4);
  assert.equal(worksheet.getCell('C11').border.left.style, 'thin');
  assert.equal(worksheet.getCell('C11').border.right.style, 'thin');
  assert.equal(worksheet.getCell('A1').border.top.style, 'medium');
  assert.equal(worksheet.views[0].showGridLines, false);
});

test('exports quarterly activity as four periods', async (t) => {
  const originalMethod = AdminDashboardModel.getActivityReportRows;
  t.after(() => {
    AdminDashboardModel.getActivityReportRows = originalMethod;
  });
  AdminDashboardModel.getActivityReportRows = async () => ({
    examRows: [{
      period_number: 4,
      total_exams: 2,
      passed_exams: 1,
      failed_exams: 1,
      score_sum: 30
    }],
    studentRows: [{ period_number: 4, new_students: 1 }]
  });

  const report = await adminService.exportDashboardActivity({
    query: { period: 'quarter', year: new Date().getFullYear() }
  });
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(report.buffer);
  const worksheet = workbook.getWorksheet('Theo quý');

  assert.equal(worksheet.rowCount, 16);
  assert.equal(worksheet.getCell('A10').value, 'Quý 1');
  assert.equal(worksheet.getCell('C10').value, 0);
  assert.equal(worksheet.getCell('A13').value, 'Quý 4');
  assert.equal(worksheet.getCell('B13').value, 1);
  assert.equal(worksheet.getCell('C13').value, 2);
  assert.equal(worksheet.getCell('A14').value, `TỔNG NĂM ${new Date().getFullYear()}`);
});
