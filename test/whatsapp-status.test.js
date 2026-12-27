const test = require('node:test');
const assert = require('node:assert/strict');
const { createFonnteProvider, FonnteProviderError } = require('../src/services/fonnte-provider');
const { createWhatsAppService, classifyProviderStatus } = require('../src/services/whatsapp.service');
const { verifyAccessToken } = require('../src/utils/tokens');

function makeRepository(overrides = {}) {
  const calls = { response: [], failures: [], events: [], applied: [], status: [] };
  const repository = {
    findTemplate: async () => ({ id: 'tpl1', name: 'Pengingat Pembayaran', body: 'Pengingat {nama}', status: 'Aktif' }),
    findStudent: async () => ({ id: 'stu1', name: 'Siswa Uji', nis: '001', parentWhatsapp: '08123456789', status: 'Aktif' }),
    findInvoice: async () => ({ id: 'inv1', studentId: 'stu1', month: 1, year: 2026, amount: 100000, balance: 50000 }),
    findTransaction: async () => null,
    insertProviderAttempt: async () => 'local-1',
    recordProviderResponse: async (_id, response) => calls.response.push(response),
    recordProviderFailure: async (_id, failure) => calls.failures.push(failure),
    listProviderStatusEvents: async () => [],
    insertProviderStatusEvent: async (event) => {
      const duplicate = calls.events.some((item) => item.eventHash === event.eventHash);
      if (!duplicate) calls.events.push(event);
      return !duplicate;
    },
    applyProviderStatusEvent: async (event, status) => {
      calls.applied.push({ event, status });
      return 1;
    },
    updateMessageStatus: async (_id, status) => calls.status.push(status),
    calls,
    ...overrides,
  };
  return repository;
}

const request = { studentId: 'stu1', templateId: 'tpl1', invoiceId: 'inv1' };

test('the expired-token message belongs to application JWT auth and is separate from Fonnte auth', () => {
  assert.throws(() => verifyAccessToken('not-a-jwt', 'mock-jwt-secret'),
    (error) => error.status === 401 && error.message === 'Token tidak valid atau sudah kedaluwarsa');
});

test('Fonnte success HTTP response retains API fields for audit', async (t) => {
  const originalFetch = global.fetch;
  t.after(() => { global.fetch = originalFetch; });
  global.fetch = async () => new Response(JSON.stringify({
    status: true,
    requestid: 42,
    id: ['provider-900'],
    process: 'pending',
    detail: 'success! message in queue',
  }), { status: 200, headers: { 'content-type': 'application/json' } });

  const result = await createFonnteProvider({ apiToken: 'mock-token' }).sendMessage({ target: '628123456789', message: 'Pesan mock' });
  assert.equal(result.apiStatus, 'true');
  assert.equal(result.requestId, '42');
  assert.deepEqual(result.messageIds, ['provider-900']);
  assert.equal(result.process, 'pending');
  assert.equal(classifyProviderStatus(result.process, result.detail), null);
});

test('Fonnte rejected response retains provider reason', async (t) => {
  const originalFetch = global.fetch;
  t.after(() => { global.fetch = originalFetch; });
  global.fetch = async () => new Response(JSON.stringify({ status: false, reason: 'invalid target', requestid: 43 }), { status: 200 });
  await assert.rejects(
    () => createFonnteProvider({ apiToken: 'mock-token' }).sendMessage({ target: '628123456789', message: 'Pesan mock' }),
    (error) => error instanceof FonnteProviderError && error.providerReason === 'invalid target' && error.requestId === '43',
  );
});

test('device profile uses the documented endpoint and direct Authorization token after trimming', async (t) => {
  const originalFetch = global.fetch;
  t.after(() => { global.fetch = originalFetch; });
  let requested;
  global.fetch = async (url, options) => {
    requested = { url, options };
    return new Response(JSON.stringify({ status: true, device_status: 'connect' }), { status: 200 });
  };
  const result = await createFonnteProvider({ apiToken: '  mock-token  ' }).getDeviceStatus();
  assert.equal(requested.url, 'https://api.fonnte.com/device');
  assert.equal(requested.options.method, 'POST');
  assert.equal(requested.options.headers.Authorization, 'mock-token');
  assert.equal(result.connected, true);
});

test('Fonnte status false with token-invalid reason is classified as authentication rejection', async (t) => {
  const originalFetch = global.fetch;
  t.after(() => { global.fetch = originalFetch; });
  global.fetch = async () => new Response(JSON.stringify({ status: false, reason: 'token invalid' }), { status: 200 });
  await assert.rejects(() => createFonnteProvider({ apiToken: 'mock-token' }).getDeviceStatus(),
    (error) => error.code === 'invalid_token' && error.outcome === 'rejected');
});

test('HTTP 401 is classified as authentication rejection even when its body is not JSON', async (t) => {
  const originalFetch = global.fetch;
  t.after(() => { global.fetch = originalFetch; });
  global.fetch = async () => new Response('unauthorized', { status: 401 });
  await assert.rejects(() => createFonnteProvider({ apiToken: 'mock-token' }).getDeviceStatus(),
    (error) => error.code === 'invalid_token' && error.httpStatus === 401);
});

test('Fonnte connected and disconnected device states are independent from API authentication', async (t) => {
  const originalFetch = global.fetch;
  t.after(() => { global.fetch = originalFetch; });
  global.fetch = async () => new Response(JSON.stringify({ status: true, device_status: 'disconnect' }), { status: 200 });
  const result = await createFonnteProvider({ apiToken: 'mock-token' }).getDeviceStatus();
  assert.equal(result.deviceStatus, 'disconnect');
  assert.equal(result.connected, false);
});

test('Fonnte timeout and network failures retain distinct error codes', async (t) => {
  const originalFetch = global.fetch;
  t.after(() => { global.fetch = originalFetch; });
  global.fetch = async () => { throw Object.assign(new Error('timeout'), { name: 'TimeoutError' }); };
  await assert.rejects(() => createFonnteProvider({ apiToken: 'mock-token' }).getDeviceStatus(),
    (error) => error.code === 'timeout');
  global.fetch = async () => { throw new Error('network down'); };
  await assert.rejects(() => createFonnteProvider({ apiToken: 'mock-token' }).getDeviceStatus(),
    (error) => error.code === 'network_error');
});

test('gateway status clearly separates token rejection, disconnected device, timeout, network error, and success', async () => {
  const getStatus = (provider) => createWhatsAppService(makeRepository(), provider, { apiToken: 'mock-only' }).providerStatus();
  const connected = await getStatus({ getDeviceStatus: async () => ({ deviceStatus: 'connect', connected: true }) });
  const disconnected = await getStatus({ getDeviceStatus: async () => ({ deviceStatus: 'disconnect', connected: false }) });
  const rejected = await getStatus({ getDeviceStatus: async () => { throw new FonnteProviderError('rejected', { code: 'invalid_token' }); } });
  const timeout = await getStatus({ getDeviceStatus: async () => { throw new FonnteProviderError('unknown', { code: 'timeout' }); } });
  const network = await getStatus({ getDeviceStatus: async () => { throw new FonnteProviderError('unknown', { code: 'network_error' }); } });
  assert.equal(connected.status, 'connected');
  assert.equal(disconnected.status, 'disconnected');
  assert.equal(rejected.errorCode, 'invalid_token');
  assert.equal(rejected.message, 'Token perangkat Fonnte tidak valid atau ditolak');
  assert.equal(timeout.errorCode, 'timeout');
  assert.equal(network.errorCode, 'network_error');
});

test('template editing only uses the local repository while Fonnte is unavailable', async () => {
  let writes = 0;
  let providerCalls = 0;
  const repository = {
    findTemplate: async () => ({ id: 'tpl1', name: 'Pengingat Pembayaran', body: 'Pengingat {nama}', status: 'Aktif' }),
    updateTemplate: async () => { writes += 1; },
  };
  const service = createWhatsAppService(repository, {
    getDeviceStatus: async () => { providerCalls += 1; throw new Error('gateway unavailable'); },
  }, { apiToken: 'mock-only' });
  await service.updateTemplate('tpl1', { name: 'Pengingat Baru', body: 'Halo {nama}' });
  assert.equal(writes, 1);
  assert.equal(providerCalls, 0);
});

test('delivery callbacks map only confirmed sent or failed states', () => {
  assert.equal(classifyProviderStatus('Sent'), 'Terkirim');
  assert.equal(classifyProviderStatus('Processing'), null);
  assert.equal(classifyProviderStatus('Pending'), null);
  assert.equal(classifyProviderStatus('Waiting'), null);
  assert.equal(classifyProviderStatus('Expired'), 'Gagal');
  assert.equal(classifyProviderStatus('unexpected'), null);
});

test('API status true is immediately stored as delivered and retains both provider IDs', async () => {
  const repository = makeRepository();
  const service = createWhatsAppService(repository, {
    sendMessage: async () => ({ apiStatus: 'true', requestId: 'req-1', messageIds: ['msg-1'], process: 'pending', detail: 'success! message in queue' }),
  }, { apiToken: 'mock-only' });
  const result = await service.send(request);
  assert.equal(result.status, 'Terkirim');
  assert.equal(repository.calls.response[0].status, 'Terkirim');
  assert.equal(repository.calls.response[0].requestId, 'req-1');
  assert.deepEqual(repository.calls.response[0].messageIds, ['msg-1']);
});

test('API status true remains delivered even when process details are unavailable', async () => {
  const repository = makeRepository();
  const service = createWhatsAppService(repository, {
    sendMessage: async () => ({ apiStatus: 'true', requestId: null, messageIds: [], process: null, detail: null }),
  }, { apiToken: 'mock-only' });
  const result = await service.send(request);
  assert.equal(result.status, 'Terkirim');
  assert.deepEqual(repository.calls.response[0].messageIds, []);
});

test('timeout records an unknown status', async () => {
  const repository = makeRepository();
  const service = createWhatsAppService(repository, {
    sendMessage: async () => { throw new FonnteProviderError('timeout', { code: 'timeout' }); },
  }, { apiToken: 'mock-only' });
  await assert.rejects(() => service.send(request), (error) => error.status === 503 && error.message === 'Status tidak diketahui.');
  assert.deepEqual(repository.calls.status, ['Status tidak diketahui']);
});

test('status callback requires the configured secret and is idempotent', async () => {
  const repository = makeRepository();
  const service = createWhatsAppService(repository, {}, { webhookSecret: 'test-secret-0123456789-0123456789' });
  const callback = { secret: 'test-secret-0123456789-0123456789', id: 'msg-1', stateid: 'state-2', status: 'Sent', state: 'Sent' };
  await assert.rejects(() => service.providerStatusWebhook({ ...callback, secret: 'wrong' }), (error) => error.status === 401);
  assert.deepEqual(await service.providerStatusWebhook(callback), { accepted: true, duplicate: false, matched: true });
  assert.deepEqual(await service.providerStatusWebhook(callback), { accepted: true, duplicate: true, matched: true });
  assert.equal(repository.calls.events.length, 1);
  assert.equal(repository.calls.applied[0].status, 'Terkirim');
});

test('webhook failure updates internal status and pending callback cannot restore a queue state', async () => {
  const repository = makeRepository();
  const service = createWhatsAppService(repository, {}, { webhookSecret: 'test-secret-0123456789-0123456789' });
  const secret = 'test-secret-0123456789-0123456789';
  await service.providerStatusWebhook({ secret, id: 'msg-failed', status: 'Failed', state: 'Failed' });
  await service.providerStatusWebhook({ secret, id: 'msg-failed', status: 'Pending', state: 'Pending' });
  assert.equal(repository.calls.applied[0].status, 'Gagal');
  assert.equal(repository.calls.applied[1].status, null);
});

test('a callback received before the send response is replayed after provider ID is saved', async () => {
  const repository = makeRepository({
    listProviderStatusEvents: async (messageId) => messageId === 'msg-early'
      ? [{ providerMessageId: 'msg-early', providerStateId: 'state-early', providerStatus: 'Sent', providerState: 'Sent' }]
      : [],
  });
  const service = createWhatsAppService(repository, {
    sendMessage: async () => ({ apiStatus: 'true', requestId: 'req-early', messageIds: ['msg-early'], process: 'pending', detail: 'success! message in queue' }),
  }, { apiToken: 'mock-only' });
  await service.send(request);
  assert.equal(repository.calls.applied[0].status, 'Terkirim');
});

test('provider rejection is recorded as failed and never calls a real provider', async () => {
  const repository = makeRepository();
  const service = createWhatsAppService(repository, {
    sendMessage: async () => { throw new FonnteProviderError('rejected', { providerReason: 'invalid target', requestId: 'req-failed' }); },
  }, { apiToken: 'mock-only' });
  await assert.rejects(() => service.send(request), (error) => error.status === 502);
  assert.equal(repository.calls.failures[0].status, 'Gagal');
  assert.equal(repository.calls.failures[0].reason, 'invalid target');
});
