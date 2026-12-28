const { spawn } = require('node:child_process');
const { randomBytes, randomUUID } = require('node:crypto');
const fs = require('node:fs');
const { createDatabasePool } = require('../src/config/database');
const { loadConfig } = require('../src/config/env');
const { hashPassword } = require('../src/utils/passwords');

const testDatabase = process.env.SPP_TEST_DATABASE || 'spp_db_restore_verify_20261225';
const testPort = 3101;
const baseUrl = `http://127.0.0.1:${testPort}/api/v1`;
const prefix = `IT${Date.now().toString(36).toUpperCase()}`;
const leadingZeroNis = `00${Array.from(randomBytes(8), (byte) => String(byte % 10)).join('')}`;
const editedLeadingZeroNis = `00${Array.from(randomBytes(8), (byte) => String(byte % 10)).join('')}`;
const candidateTestNis = `00${Array.from(randomBytes(8), (byte) => String(byte % 10)).join('')}`;
const candidateSecondNis = `00${Array.from(randomBytes(8), (byte) => String(byte % 10)).join('')}`;

function assert(condition, message) {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

async function main() {
  if (!/^spp_db_restore_verify_[a-zA-Z0-9_]+$/.test(testDatabase)) {
    throw new Error('Integration tests only run against an isolated spp_db_restore_verify_* schema');
  }
  process.env.DB_NAME = testDatabase;
  process.env.PORT = String(testPort);
  const config = loadConfig();
  const pool = createDatabasePool(config.database);
  const adminPassword = randomBytes(18).toString('base64url');
  const tuPassword = randomBytes(18).toString('base64url');
  const adminUsername = `${prefix.toLowerCase()}admin`;
  const tuUsername = `${prefix.toLowerCase()}tu`;
  let adminId;
  let classId;
  let studentId;
  let concurrentStudentId;
  let noHistoryStudentId;
  let tariffId;
  let disposableTariffId;
  let server;
  let previousApplicationProfile;
  let candidateTestIds = [];
  let candidateOriginalRows = [];
  let convertedCandidateStudentId;
  const paymentIdempotencyKeys = new Set();
  try {
    const [settingsRows] = await pool.execute('SELECT setting_value FROM app_settings WHERE setting_key = ?', ['application_profile']);
    previousApplicationProfile = settingsRows[0]?.setting_value;
    const adminHash = await hashPassword(adminPassword);
    const [insert] = await pool.execute(
      'INSERT INTO users (username, password_hash, display_name, role, status) VALUES (?, ?, ?, ?, ?)',
      [adminUsername, adminHash, 'Integration Test Admin', 'admin', 'Aktif'],
    );
    adminId = String(insert.insertId);
    server = spawn(process.execPath, ['src/server.js'], { env: process.env, stdio: ['ignore', 'ignore', 'ignore'] });
    const healthDeadline = Date.now() + 12000;
    while (Date.now() < healthDeadline) {
      try {
        const health = await fetch(`${baseUrl}/health`);
        if (health.ok) break;
      } catch { /* Server is still starting. */ }
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    const healthResponse = await fetch(`${baseUrl}/health`);
    assert(healthResponse.ok, 'test API health is available');

    async function call(method, path, body, token, suppliedIdempotencyKey) {
      const isPayment = method === 'POST' && /^\/payments(?:\/batch)?$/.test(path);
      const idempotencyKey = isPayment ? suppliedIdempotencyKey || randomUUID() : suppliedIdempotencyKey;
      if (idempotencyKey) paymentIdempotencyKeys.add(idempotencyKey);
      const response = await fetch(`${baseUrl}${path}`, {
        method,
        headers: {
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      const data = response.status === 204 ? null : await response.json();
      return { status: response.status, data: data?.data, meta: data?.meta, message: data?.message };
    }

    const login = await call('POST', '/auth/login', { username: adminUsername, password: adminPassword });
    assert(login.status === 200 && login.data.user.role === 'admin', 'admin login and role');
    const adminToken = login.data.accessToken;
    const nameCandidates = await call('GET', '/student-import-candidates?page=1&pageSize=100', undefined, adminToken);
    assert(nameCandidates.status === 200 && nameCandidates.data.items.length === 87
      && nameCandidates.meta.total === 87
      && nameCandidates.data.items.filter((item) => item.gradeLevel === 10).length === 25
      && nameCandidates.data.items.filter((item) => item.gradeLevel === 11).length === 27
      && nameCandidates.data.items.filter((item) => item.gradeLevel === 12).length === 35
      && nameCandidates.data.items.every((item) => item.reviewStatus === 'Data lengkap'
        || (['Data sementara', 'Perlu tinjauan nama'].includes(item.reviewStatus)
          && item.nis === null && item.parentWhatsapp === null))
      && nameCandidates.data.items.some((item) => item.name === 'ahmad shaleh' && item.reviewStatus === 'Perlu tinjauan nama'),
    'name-only workbook candidates are readable, grouped, and keep NIS and WhatsApp blank');
    const searchedCandidate = await call('GET', '/student-import-candidates?search=Agustian%20Ramadani&gradeLevel=12&status=Data%20sementara&pageSize=100', undefined, adminToken);
    assert(searchedCandidate.status === 200 && searchedCandidate.meta.total === 1
      && searchedCandidate.data.items[0].name === 'Agustian Ramadani', 'candidate search and grade/status filters');
    const reviewFilter = await call('GET', '/student-import-candidates?status=Perlu%20tinjauan%20nama&pageSize=100', undefined, adminToken);
    assert(reviewFilter.status === 200 && reviewFilter.meta.total === 1, 'candidate status filter finds the unnumbered review row');
    const unconfirmedMessage = await call('POST', '/wa-messages/send', {
      templateId: 'test-template', studentId: 'test-student', invoiceId: 'test-invoice',
    }, adminToken);
    assert(unconfirmedMessage.status === 400, 'real WhatsApp send requires explicit operator confirmation');

    const settings = { name: 'Integration Test Admin', email: 'integration@example.test', defaultPaymentMethod: 'QRIS', acceptedPaymentMethods: ['Tunai', 'Transfer Bank', 'QRIS'] };
    assert((await call('PUT', '/settings', settings, adminToken)).status === 200, 'settings update');
    assert((await call('GET', '/settings', undefined, adminToken)).data.email === settings.email, 'settings readback');

    let result = await call('POST', '/users', { username: tuUsername, password: tuPassword, displayName: 'Integration Test TU', role: 'tu' }, adminToken);
    assert(result.status === 201 && result.data.role === 'tu', 'create TU account');
    const tuId = result.data.id;
    const tuLogin = await call('POST', '/auth/login', { username: tuUsername, password: tuPassword });
    assert(tuLogin.status === 200 && tuLogin.data.user.role === 'tu', 'TU login');
    const tuToken = tuLogin.data.accessToken;
    assert((await call('GET', '/students', undefined, tuToken)).status === 200, 'TU can read students');
    assert((await call('GET', '/classes', undefined, tuToken)).status === 200, 'TU can read classes');
    assert((await call('GET', '/tariffs', undefined, tuToken)).status === 200, 'TU can read tariffs');
    assert((await call('POST', '/classes', { name: `${prefix}-TU-FORBIDDEN`, homeroomTeacher: 'Test Teacher' }, tuToken)).status === 403, 'TU cannot create classes');
    assert((await call('POST', '/tariffs', { schoolYear: '2098/2099', amount: 1000, scheme: 'TU-FORBIDDEN', status: 'Aktif' }, tuToken)).status === 403, 'TU cannot create tariffs');
    assert((await call('GET', '/settings', undefined, tuToken)).status === 403, 'TU cannot access settings');
    result = await call('PUT', `/users/${tuId}`, { username: tuUsername, displayName: 'Integration Test TU Updated', role: 'tu', password: tuPassword + 'x' }, adminToken);
    assert(result.status === 200 && result.data.displayName.endsWith('Updated'), 'update account and hash new password');
    assert((await call('POST', '/auth/login', { username: tuUsername, password: tuPassword + 'x' })).status === 200, 'updated password login');

    result = await call('POST', '/classes', { name: `${prefix}-CLASS`, homeroomTeacher: 'Test Teacher' }, adminToken);
    assert(result.status === 201, 'create class');
    classId = result.data.id;
    assert((await call('PUT', `/classes/${classId}`, { name: `${prefix}-CLASS-EDIT`, homeroomTeacher: 'Test Teacher' }, adminToken)).status === 200, 'update class');

    const agustianCandidate = nameCandidates.data.items.find((item) => item.name === 'Agustian Ramadani');
    const farisCandidate = nameCandidates.data.items.find((item) => item.name === 'Ahmad Sholeh Astuti Musthafa');
    const ahmadReviewCandidate = nameCandidates.data.items.find((item) => item.name === 'ahmad shaleh');
    candidateTestIds = [agustianCandidate.id, farisCandidate.id, ahmadReviewCandidate.id];
    const [originalCandidateRows] = await pool.execute(
      `SELECT id, nis, parent_whatsapp, review_status, name_review_required,
              verified_at, student_id, updated_at
       FROM student_import_candidates
       WHERE id IN (${candidateTestIds.map(() => '?').join(',')})`,
      candidateTestIds,
    );
    candidateOriginalRows = originalCandidateRows;
    const candidateReady = await call('PUT', `/student-import-candidates/${agustianCandidate.id}`, {
      nis: candidateTestNis, parentWhatsapp: '081234567890', nameReviewed: false, verified: false,
    }, adminToken);
    assert(candidateReady.status === 200 && candidateReady.data.nis === candidateTestNis
      && candidateReady.data.parentWhatsapp === '6281234567890' && candidateReady.data.reviewStatus === 'Data lengkap',
    'candidate edit preserves a leading-zero NIS and normalizes the guardian WhatsApp');
    const duplicateCandidateNis = await call('PUT', `/student-import-candidates/${farisCandidate.id}`, {
      nis: candidateTestNis, parentWhatsapp: '', nameReviewed: false, verified: false,
    }, adminToken);
    assert(duplicateCandidateNis.status === 409 && duplicateCandidateNis.meta?.fieldErrors?.nis, 'duplicate candidate NIS is rejected');
    const existingStudentNis = await call('PUT', `/student-import-candidates/${farisCandidate.id}`, {
      nis: '26001', parentWhatsapp: '', nameReviewed: false, verified: false,
    }, adminToken);
    assert(existingStudentNis.status === 409 && existingStudentNis.meta?.fieldErrors?.nis, 'NIS already used by a formal student is rejected');
    const invalidCandidateWhatsapp = await call('PUT', `/student-import-candidates/${farisCandidate.id}`, {
      nis: '', parentWhatsapp: 'not-a-phone', nameReviewed: false, verified: false,
    }, adminToken);
    assert(invalidCandidateWhatsapp.status === 400 && invalidCandidateWhatsapp.meta?.fieldErrors?.parentWhatsapp,
      'invalid guardian WhatsApp is rejected');
    assert((await call('POST', `/student-import-candidates/${agustianCandidate.id}/convert`, { classId }, adminToken)).status === 409,
      'candidate cannot be converted before operator verification');
    const candidateVerified = await call('PUT', `/student-import-candidates/${agustianCandidate.id}`, {
      nis: candidateTestNis, parentWhatsapp: '6281234567890', nameReviewed: false, verified: true,
    }, adminToken);
    assert(candidateVerified.status === 200 && candidateVerified.data.verifiedAt, 'complete candidate can be verified');
    const ahmadNeedsReview = await call('PUT', `/student-import-candidates/${ahmadReviewCandidate.id}`, {
      nis: candidateSecondNis, parentWhatsapp: '6281234567891', nameReviewed: false, verified: false,
    }, adminToken);
    assert(ahmadNeedsReview.status === 200 && ahmadNeedsReview.data.reviewStatus === 'Perlu tinjauan nama', 'unnumbered Ahmad Shaleh row stays flagged');
    const ahmadCannotVerify = await call('PUT', `/student-import-candidates/${ahmadReviewCandidate.id}`, {
      nis: candidateSecondNis, parentWhatsapp: '6281234567891', nameReviewed: false, verified: true,
    }, adminToken);
    assert(ahmadCannotVerify.status === 400, 'name review is required before verification');
    const ahmadReviewed = await call('PUT', `/student-import-candidates/${ahmadReviewCandidate.id}`, {
      nis: candidateSecondNis, parentWhatsapp: '6281234567891', nameReviewed: true, verified: true,
    }, adminToken);
    assert(ahmadReviewed.status === 200 && ahmadReviewed.data.reviewStatus === 'Data lengkap'
      && ahmadReviewed.data.verifiedAt && !ahmadReviewed.data.nameReviewRequired,
    'operator can clear the name-review flag and verify complete identity data');

    const migrationSql = fs.readFileSync('database/migrations/007_student_name_candidates.sql', 'utf8');
    for (const statement of migrationSql.split(';').map((item) => item.trim()).filter(Boolean)) await pool.query(statement);
    const preservedCandidate = await call('GET', `/student-import-candidates?search=Agustian%20Ramadani&pageSize=100`, undefined, adminToken);
    assert(preservedCandidate.data.items[0].nis === candidateTestNis
      && preservedCandidate.data.items[0].parentWhatsapp === '6281234567890'
      && Boolean(preservedCandidate.data.items[0].verifiedAt) && !preservedCandidate.data.items[0].studentId,
    'reimport leaves completed identity and verification untouched');

    result = await call('POST', '/tariffs', { schoolYear: '2098/2099', amount: 160000, scheme: 'Beasiswa PIP', status: 'Aktif' }, adminToken);
    assert(result.status === 201 && result.data.scheme === 'Beasiswa PIP', 'create tariff scheme');
    tariffId = result.data.id;
    result = await call('POST', '/tariffs', { schoolYear: '2098/2099', amount: 160000, scheme: 'Reguler', status: 'Aktif' }, adminToken);
    assert(result.status === 201, 'multiple tariff schemes in one school year');
    const regularTariffId = result.data.id;
    result = await call('POST', '/tariffs', { schoolYear: '2097/2098', amount: 1000, scheme: 'Reguler', status: 'Aktif' }, adminToken);
    disposableTariffId = result.data.id;

    result = await call('POST', '/students', { nis: leadingZeroNis, name: 'Integration Student', classId, parentWhatsapp: '6281111111111', status: 'Aktif', paymentScheme: 'Beasiswa PIP' }, adminToken);
    assert(result.status === 201 && result.data.paymentScheme === 'Beasiswa PIP' && result.data.nis === leadingZeroNis,
      'create student and preserve leading-zero NIS as text');
    studentId = result.data.id;
    const duplicateNis = await call('POST', '/students', { nis: leadingZeroNis, name: 'Duplicate NIS Student', classId, parentWhatsapp: '6281111111113', status: 'Aktif' }, adminToken);
    assert(duplicateNis.status === 409 && duplicateNis.meta?.fieldErrors?.nis, 'duplicate NIS remains uniquely rejected');
    result = await call('POST', '/students', { nis: `${prefix}NIS2`, name: 'Integration Student Concurrent', classId, parentWhatsapp: '6281111111112', status: 'Aktif', paymentScheme: 'Beasiswa PIP' }, adminToken);
    assert(result.status === 201, 'create isolated student for concurrent transaction test');
    concurrentStudentId = result.data.id;
    result = await call('PUT', `/students/${studentId}`, { nis: editedLeadingZeroNis, name: 'Integration Student Updated', classId, parentWhatsapp: '6281111111111', status: 'Aktif', paymentScheme: 'Beasiswa PIP' }, adminToken);
    assert(result.status === 200 && result.data.nis === editedLeadingZeroNis, 'edit student and preserve leading-zero NIS as text');
    const searchedNis = await call('GET', `/students?search=${encodeURIComponent(editedLeadingZeroNis)}`, undefined, adminToken);
    assert(searchedNis.status === 200 && searchedNis.data.items.some((item) => item.nis === editedLeadingZeroNis), 'student search preserves and matches leading-zero NIS');
    result = await call('POST', '/students', { nis: `${prefix}DEL`, name: 'Disposable Student', classId, parentWhatsapp: '6281111111112', status: 'Aktif', paymentScheme: 'Reguler' }, adminToken);
    noHistoryStudentId = result.data.id;
    assert((await call('DELETE', `/students/${noHistoryStudentId}`, undefined, adminToken)).status === 204, 'delete isolated student without history');
    noHistoryStudentId = null;

    result = await call('POST', '/invoices', { month: 9, year: 2098, schoolYear: '2098/2099' }, adminToken);
    assert(result.status === 201 && result.data.createdCount === result.data.totalActiveStudents
      && result.data.createdCount >= 2,
      `generate monthly invoices by student scheme (status=${result.status}, message=${result.message}, data=${JSON.stringify(result.data)})`);
    const invoiceList = await call('GET', '/invoices?month=9&year=2098&schoolYear=2098%2F2099', undefined, adminToken);
    const invoice = invoiceList.data.items.find((item) => item.studentId === studentId);
    const concurrentInvoice = invoiceList.data.items.find((item) => item.studentId === concurrentStudentId);
    assert(invoice && invoice.amount === 160000 && concurrentInvoice, 'invoice tariff snapshot');

    await call('PUT', '/settings', { ...settings, defaultPaymentMethod: 'Tunai', acceptedPaymentMethods: ['Tunai'] }, adminToken);
    assert((await call('POST', '/payments', { invoiceId: invoice.id, amount: 1000, date: '2098-09-09', method: 'QRIS' }, adminToken)).status === 400,
      'disabled payment method is rejected by the API');
    await call('PUT', '/settings', settings, adminToken);

    result = await call('POST', '/payments', { invoiceId: invoice.id, amount: 50000, date: '2098-09-10', method: 'QRIS' }, adminToken);
    assert(result.status === 201 && result.data.method === 'QRIS'
      && result.data.transactionNumber === 'TRX-209809-001', 'partial payment, QRIS, and first monthly number');
    const arrears = await call('GET', `/arrears?classId=${classId}&month=9&year=2098&schoolYear=2098%2F2099`, undefined, adminToken);
    assert(arrears.status === 200 && arrears.data.items.some((item) => item.studentId === studentId && item.totalBalance === 110000), 'arrears after partial payment');
    result = await call('POST', '/payments/batch', { payments: [{ invoiceId: invoice.id, amount: 110000 }], date: '2098-09-11', method: 'Tunai' }, adminToken);
    assert(result.status === 201 && result.data.items[0].invoiceStatus === 'paid'
      && result.data.items[0].transactionNumber === 'TRX-209809-002', 'final payment through atomic batch and next monthly number');
    assert((await call('POST', '/payments', { invoiceId: invoice.id, amount: 1, date: '2098-09-12' }, adminToken)).status === 409, 'overpayment after full settlement rejected');
    const transactions = await call('GET', `/transactions?from=2098-09-01&to=2098-09-30&classId=${classId}`, undefined, adminToken);
    assert(transactions.status === 200 && transactions.data.items.length === 2, 'transaction history');
    assert(transactions.data.items.some((item) => item.method === 'QRIS'), 'history persists payment method');
    const report = await call('GET', `/reports/payments?from=2098-09-01&to=2098-09-30&classId=${classId}&studentId=${studentId}`, undefined, adminToken);
    assert(report.status === 200 && report.data.summary.transactionCount === 2
      && report.data.items.every((item) => /^TRX-209809-\d{3}$/.test(item.transactionNumber)), 'filtered payment report uses short transaction numbers');
    const receipt = await call('GET', `/transactions/${transactions.data.items[0].id}`, undefined, adminToken);
    assert(receipt.status === 200 && /^TRX-209809-\d{3}$/.test(receipt.data.transactionNumber), 'receipt API uses short transaction number');

    result = await call('POST', '/invoices', { month: 10, year: 2098, schoolYear: '2098/2099' }, adminToken);
    assert(result.status === 201, 'create a second invoice period for isolated concurrency test');
    const monthTenInvoices = await call('GET', `/invoices?month=10&year=2098&schoolYear=2098%2F2099`, undefined, adminToken);
    const secondInvoice = monthTenInvoices.data.items.find((item) => item.studentId === studentId);
    assert(secondInvoice, 'second invoice is available for concurrency test');
    const retryBody = { invoiceId: secondInvoice.id, amount: 1000, date: '2098-10-10', method: 'Tunai' };
    const retryKey = `it-${prefix.toLowerCase()}-${randomBytes(8).toString('hex')}`;
    const retryResults = await Promise.all([
      call('POST', '/payments', retryBody, adminToken, retryKey),
      call('POST', '/payments', retryBody, adminToken, retryKey),
    ]);
    const retryNumber = retryResults[0].data?.transactionNumber;
    assert(retryResults.map((item) => item.status).sort().join(',') === '200,201'
      && retryResults.every((item) => item.data?.transactionNumber === retryNumber)
      && retryNumber === 'TRX-209810-001', 'concurrent retry with the same key stores one payment and replays its result');
    const retryAgain = await call('POST', '/payments', retryBody, adminToken, retryKey);
    assert(retryAgain.status === 200 && retryAgain.data.transactionNumber === retryNumber,
      'retry after an uncertain response returns the original transaction');
    const keyConflict = await call('POST', '/payments', { ...retryBody, amount: 1100 }, adminToken, retryKey);
    assert(keyConflict.status === 409, 'reusing a key with a different payment body is rejected');

    await pool.execute("UPDATE transaction_number_sequences SET last_number = 1 WHERE transaction_month = '209809'");
    const concurrentResults = await Promise.all([
      call('POST', '/payments', { invoiceId: secondInvoice.id, amount: 1000, date: '2098-09-12', method: 'Tunai' }, adminToken),
      call('POST', '/payments', { invoiceId: concurrentInvoice.id, amount: 1000, date: '2098-09-12', method: 'Tunai' }, adminToken),
    ]);
    const concurrentNumbers = concurrentResults.map((item) => item.data?.transactionNumber).sort();
    assert(concurrentResults.every((item) => item.status === 201)
      && concurrentNumbers[0] === 'TRX-209809-003' && concurrentNumbers[1] === 'TRX-209809-004',
    'simultaneous payments receive distinct consecutive monthly numbers');

    result = await call('POST', '/invoices/rapel', { studentId, periods: [{ month: 11, year: 2098 }, { month: 12, year: 2098 }] }, adminToken);
    assert(result.status === 201 && result.data.results.filter((item) => item.status === 'created').length === 2, 'rapel invoice generation');
    const rapelInvoices = await call('GET', `/invoices?year=2098&schoolYear=2098%2F2099`, undefined, adminToken);
    const rapelIds = rapelInvoices.data.items.filter((item) => item.studentId === studentId && [11, 12].includes(item.month)).map((item) => item.id);
    assert(rapelIds.length === 2, 'rapel invoices are persisted');
    const rapelBody = { payments: rapelIds.map((invoiceId) => ({ invoiceId, amount: 160000 })), date: '2098-11-20', method: 'Tunai' };
    const rapelKey = `it-${prefix.toLowerCase()}-${randomBytes(8).toString('hex')}`;
    const firstRapel = await call('POST', '/payments/batch', rapelBody, adminToken, rapelKey);
    const repeatedRapel = await call('POST', '/payments/batch', rapelBody, adminToken, rapelKey);
    assert(firstRapel.status === 201 && repeatedRapel.status === 200
      && firstRapel.data.items.length === 2 && repeatedRapel.data.items.length === 2
      && firstRapel.data.items.map((item) => item.transactionNumber).join(',')
        === repeatedRapel.data.items.map((item) => item.transactionNumber).join(',')
      && firstRapel.data.items[0].transactionNumber === 'TRX-209811-001'
      && firstRapel.data.items[1].transactionNumber === 'TRX-209811-002', 'rapel retry returns the same atomic transaction batch');

    const convertedCandidate = await call('POST', `/student-import-candidates/${agustianCandidate.id}/convert`, { classId }, adminToken);
    assert(convertedCandidate.status === 201 && !convertedCandidate.data.alreadyConverted, 'verified candidate converts to an official student');
    convertedCandidateStudentId = convertedCandidate.data.studentId;
    const officialCandidate = await call('GET', `/students/${convertedCandidateStudentId}`, undefined, adminToken);
    const [candidateInvoices] = await pool.execute('SELECT COUNT(*) AS total FROM invoices WHERE student_id = ?', [convertedCandidateStudentId]);
    const [candidateTransactions] = await pool.execute('SELECT COUNT(*) AS total FROM transactions WHERE student_id = ?', [convertedCandidateStudentId]);
    assert(officialCandidate.status === 200 && officialCandidate.data.name === agustianCandidate.name
      && officialCandidate.data.nis === candidateTestNis && officialCandidate.data.parentWhatsapp === '6281234567890'
      && Number(candidateInvoices[0].total) === 0 && Number(candidateTransactions[0].total) === 0,
    'conversion preserves identity and creates no invoices or transactions');
    const repeatedConversion = await call('POST', `/student-import-candidates/${agustianCandidate.id}/convert`, { classId }, adminToken);
    assert(repeatedConversion.status === 201 && repeatedConversion.data.alreadyConverted
      && repeatedConversion.data.studentId === convertedCandidateStudentId, 'repeated conversion is idempotent');
    for (const statement of migrationSql.split(';').map((item) => item.trim()).filter(Boolean)) await pool.query(statement);
    const reimportedConvertedCandidate = await call('GET', '/student-import-candidates?search=Agustian%20Ramadani&pageSize=100', undefined, adminToken);
    assert(reimportedConvertedCandidate.data.items[0].nis === candidateTestNis
      && reimportedConvertedCandidate.data.items[0].parentWhatsapp === '6281234567890'
      && reimportedConvertedCandidate.data.items[0].studentId === convertedCandidateStudentId,
    'reimport leaves converted identity and link untouched');

    assert((await call('DELETE', `/users/${tuId}`, undefined, adminToken)).status === 204, 'delete TU account');
    assert((await call('DELETE', `/tariffs/${disposableTariffId}`, undefined, adminToken)).status === 204, 'delete isolated tariff');
    assert((await call('DELETE', `/classes/${classId}`, undefined, adminToken)).status === 409, 'class with referenced student cannot be deleted');
    process.stdout.write('API smoke test passed: auth/roles, settings/accounts, CRUD, tariff schemes, monthly/rapel invoices, partial/final payments, method, arrears, history, reports.\n');
  } finally {
    if (server) server.kill();
    if (studentId) {
      await pool.execute('DELETE FROM transactions WHERE student_id = ?', [studentId]);
      await pool.execute('DELETE FROM invoices WHERE student_id = ?', [studentId]);
      await pool.execute('DELETE FROM wa_messages WHERE student_id = ?', [studentId]);
      await pool.execute('DELETE FROM students WHERE id = ?', [studentId]);
    }
    if (concurrentStudentId) {
      await pool.execute('DELETE FROM transactions WHERE student_id = ?', [concurrentStudentId]);
      await pool.execute('DELETE FROM invoices WHERE student_id = ?', [concurrentStudentId]);
      await pool.execute('DELETE FROM wa_messages WHERE student_id = ?', [concurrentStudentId]);
      await pool.execute('DELETE FROM students WHERE id = ?', [concurrentStudentId]);
    }
    if (convertedCandidateStudentId) await pool.execute('DELETE FROM students WHERE id = ?', [convertedCandidateStudentId]);
    for (const candidate of candidateOriginalRows) {
      await pool.execute(
        `UPDATE student_import_candidates
         SET nis = ?, parent_whatsapp = ?, review_status = ?, name_review_required = ?,
             verified_at = ?, student_id = ?, updated_at = ?
         WHERE id = ?`,
        [
          candidate.nis,
          candidate.parent_whatsapp,
          candidate.review_status,
          candidate.name_review_required,
          candidate.verified_at,
          candidate.student_id,
          candidate.updated_at,
          candidate.id,
        ],
      );
    }
    // This period is reserved for this isolated smoke test and absent from the restored snapshot.
    await pool.execute("DELETE FROM invoices WHERE year = 2098 AND school_year = '2098/2099'");
    await pool.execute("DELETE FROM transaction_number_sequences WHERE transaction_month IN ('209809', '209811')");
    if (paymentIdempotencyKeys.size) {
      const keys = [...paymentIdempotencyKeys];
      await pool.execute(
        `DELETE FROM payment_idempotency_requests WHERE idempotency_key IN (${keys.map(() => '?').join(',')})`,
        keys,
      );
    }
    if (noHistoryStudentId) await pool.execute('DELETE FROM students WHERE id = ?', [noHistoryStudentId]);
    if (classId) await pool.execute('DELETE FROM classes WHERE id = ?', [classId]);
    if (tariffId) await pool.execute('DELETE FROM spp_tariffs WHERE id = ?', [tariffId]);
    if (disposableTariffId) await pool.execute('DELETE FROM spp_tariffs WHERE id = ?', [disposableTariffId]);
    await pool.execute('DELETE FROM spp_tariffs WHERE school_year = ? AND scheme = ?', ['2098/2099', 'Reguler']);
    if (previousApplicationProfile === undefined) {
      await pool.execute('DELETE FROM app_settings WHERE setting_key = ?', ['application_profile']);
    } else {
      await pool.execute(
        `INSERT INTO app_settings (setting_key, setting_value) VALUES (?, ?)
         ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)`,
        ['application_profile', previousApplicationProfile],
      );
    }
    if (adminId) await pool.execute('DELETE FROM users WHERE id = ?', [adminId]);
    await pool.execute('DELETE FROM users WHERE username IN (?, ?)', [adminUsername, tuUsername]);
    await pool.end();
  }
}

main().catch((error) => {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
});
