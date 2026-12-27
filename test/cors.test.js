const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/app');

test('CORS reflects only configured frontend origins and rejects other preflights', async (t) => {
  const app = createApp({ query: async () => [[]] }, { secret: 'a'.repeat(32), expiresInSeconds: 3600 }, {}, [
    'https://spp.example.org',
  ]);
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}/api/v1/health`;

  const allowed = await fetch(baseUrl, { headers: { Origin: 'https://spp.example.org' } });
  assert.equal(allowed.status, 200);
  assert.equal(allowed.headers.get('access-control-allow-origin'), 'https://spp.example.org');

  const blocked = await fetch(baseUrl, { headers: { Origin: 'https://other.example.org' } });
  assert.equal(blocked.status, 200);
  assert.equal(blocked.headers.get('access-control-allow-origin'), null);

  const preflight = await fetch(baseUrl, {
    method: 'OPTIONS',
    headers: {
      Origin: 'https://other.example.org',
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'authorization,idempotency-key,content-type',
    },
  });
  assert.equal(preflight.status, 403);
});
