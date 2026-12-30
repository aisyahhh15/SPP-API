const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/app');
const { createMailer } = require('../src/services/mailer');
const { createPasswordResetService } = require('../src/services/password-reset.service');

const jwt = { secret: 'a'.repeat(32), expiresInSeconds: 3600 };
const tick = () => new Promise((resolve) => setImmediate(resolve));

async function serve(t, passwordReset) {
  const server = createApp({}, jwt, {}, [], passwordReset).listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await new Promise((resolve) => server.once('listening', resolve));
  return (path, body) => fetch(`http://127.0.0.1:${server.address().port}/api/v1${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
}

test('forgot password reports that email is not configured', async (t) => {
  const post = await serve(t, {});
  assert.equal((await post('/auth/forgot-password', { email: 'a@example.org' })).status, 503);
});

test('forgot and reset endpoints validate input', async (t) => {
  const post = await serve(t, {});
  assert.equal((await post('/auth/forgot-password', { email: 'not-an-email' })).status, 400);
  assert.equal((await post('/auth/reset-password', { token: 'short', password: 'long-enough-1' })).status, 400);
  assert.equal((await post('/auth/reset-password', { token: 'a'.repeat(43), password: 'short' })).status, 400);
});

test('the emailed link carries the raw token and only its hash is stored', async () => {
  let storedHash;
  let message;
  const service = createPasswordResetService(
    { issueToken: async (email, hash) => { storedHash = hash; return { email, displayName: 'Admin' }; } },
    { mailer: { send: async (mail) => { message = mail; } }, appUrl: 'https://spp.example.org' },
  );
  service.requestReset('admin@example.org');
  await tick();
  const token = message.text.match(/https:\/\/spp\.example\.org\/reset-password#token=([A-Za-z0-9_-]{43})/)[1];
  assert.match(storedHash, /^[0-9a-f]{64}$/);
  assert.ok(!message.text.includes(storedHash));
  assert.notEqual(storedHash, token);
});

test('Brevo mailer sends over HTTPS and fails on a rejected message', async () => {
  const calls = [];
  const config = { from: 'sekolah@example.org', brevoApiKey: 'test-key' };
  const mailer = createMailer(config, async (url, options) => { calls.push({ url, options }); return { ok: true }; });
  await mailer.send({ to: 'admin@example.org', subject: 's', text: 't' });
  assert.equal(calls[0].url, 'https://api.brevo.com/v3/smtp/email');
  assert.equal(calls[0].options.headers['api-key'], 'test-key');
  assert.deepEqual(JSON.parse(calls[0].options.body).to, [{ email: 'admin@example.org' }]);

  const rejected = createMailer(config, async () => ({ ok: false, status: 401 }));
  await assert.rejects(rejected.send({ to: 'a@example.org', subject: 's', text: 't' }), /HTTP 401/);
});
