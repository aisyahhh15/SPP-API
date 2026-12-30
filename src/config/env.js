const path = require('node:path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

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

function loadConfig() {
  const nodeEnv = process.env.NODE_ENV || 'development';
  if (!['development', 'test', 'production'].includes(nodeEnv)) {
    throw new Error('NODE_ENV must be development, test, or production');
  }

  const jwtSecret = requiredString('JWT_SECRET');
  if (Buffer.byteLength(jwtSecret, 'utf8') < 32) {
    throw new Error('JWT_SECRET must contain at least 32 bytes');
  }

  const otpSecret = process.env.PASSWORD_RESET_OTP_SECRET?.trim() || null;
  if (otpSecret && Buffer.byteLength(otpSecret, 'utf8') < 32) {
    throw new Error('PASSWORD_RESET_OTP_SECRET must contain at least 32 bytes');
  }

  // Keep compatibility with the production Railway variable name.
  const rawFonnteToken = process.env.FONNTE_TOKEN || process.env.FONNTE_API_TOKEN;
  const fonnteToken = rawFonnteToken?.trim() || null;
  if (fonnteToken && (fonnteToken.length > 1024 || /[\r\n\u0000]/.test(fonnteToken))) {
    throw new Error('FONNTE_TOKEN is invalid');
  }

  return Object.freeze({
    nodeEnv,
    corsOrigins: Object.freeze((process.env.CORS_ORIGINS || '').split(',').map((origin) => origin.trim()).filter(Boolean)),
    port: boundedInteger('PORT', 3000, 1, 65535),
    jwt: Object.freeze({
      secret: jwtSecret,
      expiresInSeconds: boundedInteger('JWT_EXPIRES_IN_SECONDS', 3600, 60, 86400),
    }),
    fonnte: Object.freeze({ apiToken: fonnteToken }),
    passwordReset: Object.freeze({ otpSecret }),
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
