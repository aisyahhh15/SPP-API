const path = require('node:path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

function requiredString(name) {
  const value = process.env[name];
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value.trim();
}

function databasePassword() {
  if (process.env.DB_PASSWORD === undefined) {
    throw new Error('Missing required environment variable: DB_PASSWORD');
  }
  return process.env.DB_PASSWORD;
}

function boundedInteger(name, fallback, minimum, maximum) {
  const rawValue = process.env[name];
  if (rawValue === undefined || rawValue.trim() === '') return fallback;
  if (!/^\d+$/.test(rawValue.trim())) {
    throw new Error(`${name} must be an integer between ${minimum} and ${maximum}`);
  }
  const value = Number(rawValue);
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) {
    throw new Error(`${name} must be an integer between ${minimum} and ${maximum}`);
  }
  return value;
}

function corsOrigins(nodeEnv) {
  const configured = (process.env.CORS_ORIGINS || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  const origins = configured.length
    ? configured
    : nodeEnv === 'production' ? [] : ['http://localhost:5173', 'http://127.0.0.1:5173'];
  for (const origin of origins) {
    let parsed;
    try { parsed = new URL(origin); } catch { throw new Error('CORS_ORIGINS must contain comma-separated origin URLs'); }
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.origin !== origin) {
      throw new Error('CORS_ORIGINS entries must be exact HTTP or HTTPS origins without a path');
    }
  }
  return Object.freeze([...new Set(origins)]);
}

// Email settings are optional: a missing or invalid value disables password reset
// instead of stopping the API, so login and payments keep working.
function appPublicUrl(nodeEnv) {
  const value = (process.env.APP_PUBLIC_URL || '').trim().replace(/\/+$/, '');
  if (!value) return null;
  try {
    const parsed = new URL(value);
    if (parsed.origin === value && (parsed.protocol === 'https:' || nodeEnv !== 'production')) return value;
  } catch { /* reported below */ }
  process.stderr.write('APP_PUBLIC_URL is invalid; password reset email is disabled\n');
  return null;
}

function mailSettings(nodeEnv) {
  const read = (name) => (process.env[name] || '').trim();
  const from = read('MAIL_FROM');
  const brevoApiKey = read('BREVO_API_KEY');
  const host = read('SMTP_HOST');
  if (!from || (!brevoApiKey && !host)) return null;
  if (brevoApiKey) return Object.freeze({ from, brevoApiKey });
  const port = Number(read('SMTP_PORT') || 587);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    process.stderr.write('SMTP_PORT is invalid; password reset email is disabled\n');
    return null;
  }
  return Object.freeze({
    from,
    smtp: Object.freeze({
      host, port, user: read('SMTP_USER'), password: process.env.SMTP_PASSWORD || '',
      requireTls: nodeEnv === 'production',
    }),
  });
}

function loadConfig() {
  const nodeEnv = process.env.NODE_ENV || 'development';
  if (!['development', 'test', 'production'].includes(nodeEnv)) {
    throw new Error('NODE_ENV must be development, test, or production');
  }

  const jwtSecret = requiredString('JWT_SECRET');
  if (Buffer.byteLength(jwtSecret, 'utf8') < 32) {
    throw new Error('JWT_SECRET must contain at least 32 bytes');
  }

  // FONNTE_API_TOKEN is the earlier name, still read so existing .env files keep working.
  const fonnteToken = process.env.FONNTE_TOKEN?.trim() || process.env.FONNTE_API_TOKEN?.trim() || null;
  if (fonnteToken && (fonnteToken.length > 1024 || /[\r\n\u0000]/.test(fonnteToken))) {
    throw new Error('FONNTE_TOKEN is invalid');
  }
  const fonnteWebhookSecret = process.env.FONNTE_WEBHOOK_SECRET?.trim() || null;
  if (fonnteWebhookSecret && (Buffer.byteLength(fonnteWebhookSecret, 'utf8') < 32
    || fonnteWebhookSecret.length > 256 || /[\r\n\u0000]/.test(fonnteWebhookSecret))) {
    throw new Error('FONNTE_WEBHOOK_SECRET must contain 32-256 safe characters');
  }

  return Object.freeze({
    nodeEnv,
    port: boundedInteger('PORT', 3000, 1, 65535),
    corsOrigins: corsOrigins(nodeEnv),
    jwt: Object.freeze({
      secret: jwtSecret,
      expiresInSeconds: boundedInteger('JWT_EXPIRES_IN_SECONDS', 3600, 60, 86400),
    }),
    appPublicUrl: appPublicUrl(nodeEnv),
    mail: mailSettings(nodeEnv),
    fonnte: Object.freeze({ apiToken: fonnteToken, webhookSecret: fonnteWebhookSecret }),
    database: Object.freeze({
      host: requiredString('DB_HOST'),
      port: boundedInteger('DB_PORT', 3306, 1, 65535),
      user: requiredString('DB_USER'),
      password: databasePassword(),
      database: requiredString('DB_NAME'),
      connectionLimit: boundedInteger('DB_POOL_LIMIT', 10, 1, 50),
    }),
  });
}

module.exports = { loadConfig };
