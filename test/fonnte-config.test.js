const test = require('node:test');
const assert = require('node:assert/strict');
const { loadConfig } = require('../src/config/env');

const base = {
  NODE_ENV: 'test', JWT_SECRET: 'x'.repeat(32), DB_HOST: 'h', DB_USER: 'u', DB_PASSWORD: '', DB_NAME: 'd',
};

function tokenFor(t, env) {
  const saved = { ...process.env };
  t.after(() => { process.env = saved; });
  process.env = { ...base, ...env };
  return loadConfig().fonnte.apiToken;
}

test('Fonnte token is read from FONNTE_TOKEN', (t) => {
  assert.equal(tokenFor(t, { FONNTE_TOKEN: ' new ', FONNTE_API_TOKEN: 'old' }), 'new');
});

test('the earlier FONNTE_API_TOKEN name still works', (t) => {
  assert.equal(tokenFor(t, { FONNTE_API_TOKEN: 'old' }), 'old');
});
