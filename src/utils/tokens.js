const { createHmac, timingSafeEqual } = require('node:crypto');
const { HttpError } = require('./http-error');

const ISSUER = 'spp-api';

function encodeJson(value) {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function signAccessToken(userId, { secret, expiresInSeconds }, now = Math.floor(Date.now() / 1000)) {
  const header = encodeJson({ alg: 'HS256', typ: 'JWT' });
  const payload = encodeJson({
    iss: ISSUER,
    sub: String(userId),
    iat: now,
    exp: now + expiresInSeconds,
  });
  const content = `${header}.${payload}`;
  const signature = createHmac('sha256', secret).update(content).digest('base64url');
  return `${content}.${signature}`;
}

function verifyAccessToken(token, secret, now = Math.floor(Date.now() / 1000)) {
  try {
    if (typeof token !== 'string' || token.length > 4096) throw new Error('invalid token');
    const parts = token.split('.');
    if (parts.length !== 3) throw new Error('invalid token');
    const [headerPart, payloadPart, signaturePart] = parts;
    const header = JSON.parse(Buffer.from(headerPart, 'base64url').toString('utf8'));
    if (header.alg !== 'HS256' || header.typ !== 'JWT') throw new Error('invalid token');

    const content = `${headerPart}.${payloadPart}`;
    const expected = createHmac('sha256', secret).update(content).digest();
    const actual = Buffer.from(signaturePart, 'base64url');
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
      throw new Error('invalid token');
    }

    const payload = JSON.parse(Buffer.from(payloadPart, 'base64url').toString('utf8'));
    if (payload.iss !== ISSUER || typeof payload.sub !== 'string' || payload.sub.length === 0
      || !Number.isSafeInteger(payload.iat) || !Number.isSafeInteger(payload.exp)
      || payload.iat > now || payload.exp <= now || payload.exp <= payload.iat
      || payload.exp - payload.iat > 86400) {
      throw new Error('invalid token');
    }
    return { userId: payload.sub };
  } catch (_error) {
    throw new HttpError(401, 'Token tidak valid atau sudah kedaluwarsa');
  }
}

module.exports = { signAccessToken, verifyAccessToken };
