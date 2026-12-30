const test = require('node:test');
const assert = require('node:assert/strict');
const { createPasswordResetService } = require('../src/services/password-reset.service');
const { verifyPassword } = require('../src/utils/passwords');

function makeHarness({ account = { id: 7, username: 'tu-demo', recovery_whatsapp: '6281234567890' }, recentRequests = 0, providerFailure = false } = {}) {
  const state = { sent: [], otpHash: null, ttl: null, consumed: null, invalidatedUserId: null };
  const repository = {
    async findRecoveryAccount(username) {
      return account && username === account.username ? account : null;
    },
    async countRecentRequests() { return recentRequests; },
    async createOtp(userId, otpHash, ttl) {
      state.otpHash = otpHash;
      state.ttl = ttl;
      state.userId = userId;
    },
    async invalidateLatestOtp(userId) {
      state.invalidatedUserId = userId;
      state.otpHash = null;
    },
    async verifyAndConsume(args) {
      state.consumed = args;
      return args.userId === state.userId && args.otpHash === state.otpHash;
    },
  };
  const provider = {
    async sendMessage(payload) {
      if (providerFailure) throw new Error('Fonnte rejected the message');
      state.sent.push(payload);
    },
  };
  return {
    state,
    service: createPasswordResetService(repository, provider, {
      otpSecret: 'test-only-secret-with-at-least-32-bytes',
    }),
  };
}

test('requestOtp sends a six-digit OTP and stores only its digest with a five-minute TTL', async () => {
  const { service, state } = makeHarness();
  await service.requestOtp('tu-demo');
  const match = state.sent[0].message.match(/: (\d{6})\./);
  assert.ok(match);
  assert.equal(state.ttl, 5);
  assert.equal(state.userId, 7);
  assert.equal(state.otpHash.length, 64);
  assert.notEqual(state.otpHash, match[1]);
});

test('confirmOtp updates password only after a valid OTP', async () => {
  const { service, state } = makeHarness();
  await service.requestOtp('tu-demo');
  const otp = state.sent[0].message.match(/: (\d{6})\./)[1];
  await service.confirmOtp({ username: 'tu-demo', otp, newPassword: 'password-baru-aman' });
  assert.equal(state.consumed.userId, 7);
  assert.equal(await verifyPassword('password-baru-aman', state.consumed.newPasswordHash), true);
});

test('requestOtp does not send a message when account has no recovery number', async () => {
  const { service, state } = makeHarness({ account: { id: 7, username: 'tu-demo', recovery_whatsapp: null } });
  await service.requestOtp('tu-demo');
  assert.equal(state.sent.length, 0);
});

test('requestOtp does not send when request rate limit is reached', async () => {
  const { service, state } = makeHarness({ recentRequests: 3 });
  await service.requestOtp('tu-demo');
  assert.equal(state.sent.length, 0);
});

test('requestOtp reports delivery failure and invalidates the unused OTP', async () => {
  const { service, state } = makeHarness({ providerFailure: true });
  await assert.rejects(
    service.requestOtp('tu-demo'),
    (error) => error.status === 503 && /Pengiriman kode OTP belum berhasil/.test(error.message),
  );
  assert.equal(state.invalidatedUserId, 7);
  assert.equal(state.otpHash, null);
  assert.equal(state.sent.length, 0);
});
