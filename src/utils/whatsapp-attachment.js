const path = require('node:path');
const { HttpError } = require('./http-error');

const MB = 1024 * 1024;

// Official Fonnte attachment size limits by package tier.
const FONNTE_PACKAGE_LIMITS = Object.freeze({
  super: 10 * MB,
  advanced: 25 * MB,
  ultra: 100 * MB,
});

const ALLOWED_PROOF_TYPES = Object.freeze({
  'application/pdf': ['.pdf'],
  'image/png': ['.png'],
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/webp': ['.webp'],
});

const ALLOWED_EXTENSIONS = Object.freeze(['.pdf', '.png', '.jpg', '.jpeg', '.webp']);
const ALLOWED_MIME_TYPES = Object.freeze(Object.keys(ALLOWED_PROOF_TYPES));

// Private storage root intentionally kept outside any public/static frontend directory.
const PRIVATE_PROOF_STORAGE_DIR = path.resolve(
  process.env.PAYMENT_PROOF_STORAGE_DIR || path.resolve(__dirname, '../../storage/payment-proofs'),
);

function formatMaxSize(bytes) {
  if (!bytes || bytes <= 0) return '0 MB';
  return `${Math.round(bytes / MB)} MB`;
}

function getAttachmentPolicy({ packageName, attachmentFlag } = {}) {
  const normalizedPkg = typeof packageName === 'string' ? packageName.trim().toLowerCase() : '';
  const packageMaxBytes = FONNTE_PACKAGE_LIMITS[normalizedPkg] || 0;
  const supported = attachmentFlag === true && packageMaxBytes > 0;
  const displayPackage = typeof packageName === 'string' && packageName.trim()
    ? packageName.trim()
    : 'Tidak diketahui';

  if (!supported) {
    return {
      supported: false,
      packageName: displayPackage,
      maxBytes: 0,
      maxSizeLabel: '0 MB',
      allowedMimeTypes: [...ALLOWED_MIME_TYPES],
      allowedExtensions: [...ALLOWED_EXTENSIONS],
      reason: normalizedPkg === 'free'
        ? 'Paket Fonnte saat ini adalah Free dan tidak mendukung pengiriman lampiran melalui API. Upgrade ke paket Super (maks 10 MB), Advanced (maks 25 MB), atau Ultra (maks 100 MB) untuk mengaktifkan lampiran bukti pembayaran.'
        : 'Perangkat Fonnte saat ini belum mendukung pengiriman lampiran melalui API.',
    };
  }

  return {
    supported: true,
    packageName: displayPackage,
    maxBytes: packageMaxBytes,
    maxSizeLabel: formatMaxSize(packageMaxBytes),
    allowedMimeTypes: [...ALLOWED_MIME_TYPES],
    allowedExtensions: [...ALLOWED_EXTENSIONS],
    reason: null,
  };
}

function hasValidMagicBytes(buffer, mimeType) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return false;
  if (mimeType === 'application/pdf') {
    return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
  }
  if (mimeType === 'image/png') {
    return buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  }
  if (mimeType === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === 'image/webp') {
    return buffer.subarray(0, 4).toString('ascii') === 'RIFF'
      && buffer.subarray(8, 12).toString('ascii') === 'WEBP';
  }
  return false;
}

function sanitizeFileName(fileName) {
  if (typeof fileName !== 'string') return '';
  const trimmed = fileName.trim();
  if (!trimmed || /[\\/\0]|\.\./.test(trimmed)) return '';
  const base = path.basename(trimmed);
  if (!base || base.length > 120) return '';
  return base.replace(/[^\w.\-() ]+/g, '_');
}

function validateAttachment(file, policy) {
  if (!policy?.supported) {
    throw new HttpError(403, policy?.reason || 'Paket Fonnte saat ini tidak mendukung pengiriman lampiran', {
      fieldErrors: { attachment: 'Lampiran tidak didukung pada paket Fonnte saat ini' },
    }, true);
  }
  if (!file || typeof file !== 'object') {
    throw new HttpError(400, 'File lampiran tidak valid', {
      fieldErrors: { attachment: 'File lampiran wajib berupa objek valid' },
    });
  }

  const safeName = sanitizeFileName(file.fileName);
  if (!safeName) {
    throw new HttpError(400, 'Nama file lampiran tidak valid', {
      fieldErrors: { attachment: 'Nama file tidak aman atau kosong' },
    });
  }

  const ext = path.extname(safeName).toLowerCase();
  const mimeType = typeof file.mimeType === 'string' ? file.mimeType.trim().toLowerCase() : '';
  const validExtsForMime = ALLOWED_PROOF_TYPES[mimeType];
  if (!validExtsForMime || !validExtsForMime.includes(ext)) {
    throw new HttpError(400, 'Tipe file lampiran tidak didukung', {
      fieldErrors: { attachment: 'Hanya mendukung PDF, PNG, JPG, JPEG, atau WEBP yang sesuai dengan tipe MIME' },
    });
  }

  const buffer = Buffer.isBuffer(file.buffer) ? file.buffer : null;
  const sizeBytes = buffer ? buffer.length : Number(file.sizeBytes);
  if (!Number.isSafeInteger(sizeBytes) || sizeBytes <= 0) {
    throw new HttpError(400, 'File lampiran kosong atau ukurannya tidak valid', {
      fieldErrors: { attachment: 'Ukuran file harus lebih dari 0 byte' },
    });
  }
  if (sizeBytes > policy.maxBytes) {
    throw new HttpError(400, `Ukuran lampiran melebihi batas paket ${policy.packageName} (maks ${policy.maxSizeLabel})`, {
      fieldErrors: { attachment: `Maksimal ${policy.maxSizeLabel} untuk paket ${policy.packageName}` },
    });
  }

  if (buffer && !hasValidMagicBytes(buffer, mimeType)) {
    throw new HttpError(400, 'Isi file lampiran tidak sesuai dengan ekstensi/tipe MIME yang dinyatakan', {
      fieldErrors: { attachment: 'Signature file tidak cocok dengan tipe MIME' },
    });
  }

  return {
    fileName: safeName,
    extension: ext,
    mimeType,
    sizeBytes,
    ...(buffer ? { buffer } : {}),
  };
}

module.exports = {
  FONNTE_PACKAGE_LIMITS,
  ALLOWED_PROOF_TYPES,
  ALLOWED_EXTENSIONS,
  ALLOWED_MIME_TYPES,
  PRIVATE_PROOF_STORAGE_DIR,
  getAttachmentPolicy,
  sanitizeFileName,
  validateAttachment,
};
