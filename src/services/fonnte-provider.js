const { getAttachmentPolicy } = require('../utils/whatsapp-attachment');

const FONNTE_API_BASE = 'https://api.fonnte.com';
const REQUEST_TIMEOUT_MS = 15000;

class FonnteProviderError extends Error {
  constructor(outcome, { code, httpStatus, reasonCode, providerReason, providerDetail, requestId } = {}) {
    super('Fonnte request failed');
    this.name = 'FonnteProviderError';
    this.outcome = outcome;
    this.code = code || outcome;
    this.httpStatus = Number.isInteger(httpStatus) ? httpStatus : null;
    this.reasonCode = reasonCode || null;
    this.providerReason = providerReason || null;
    this.providerDetail = providerDetail || null;
    this.requestId = requestId || null;
  }
}

function safeText(value, maxLength = 80) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, maxLength) : null;
}

function maskDevice(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const raw = String(value).replace(/[^\d+]/g, '');
  if (!raw) return null;
  if (raw.length <= 6) return '***';
  return `${raw.slice(0, 4)}****${raw.slice(-4)}`;
}

function normalizeDeviceStatus(rawStatus) {
  const normalized = typeof rawStatus === 'string' ? rawStatus.trim().toLowerCase() : '';
  if (['connect', 'disconnect', 'connecting'].includes(normalized)) return normalized;
  return 'unknown';
}

function createFonnteProvider({ apiToken } = {}) {
  const token = typeof apiToken === 'string' ? apiToken.trim() : '';

  async function request(path, formData) {
    if (!token) {
      const error = new Error('Fonnte is not configured');
      error.code = 'PROVIDER_NOT_CONFIGURED';
      throw error;
    }

    let response;
    try {
      const options = {
        method: 'POST',
        headers: { Authorization: token },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      };
      if (formData) options.body = formData;
      response = await fetch(`${FONNTE_API_BASE}${path}`, options);
    } catch (error) {
      const isTimeout = error?.name === 'TimeoutError' || error?.name === 'AbortError';
      throw new FonnteProviderError('unknown', {
        code: isTimeout ? 'timeout' : 'network_error',
      });
    }

    if (response.status === 401 || response.status === 403) {
      throw new FonnteProviderError('rejected', {
        code: 'invalid_token',
        httpStatus: response.status,
      });
    }

    let payload;
    try {
      payload = await response.json();
    } catch (_error) {
      throw new FonnteProviderError(response.ok ? 'unknown' : 'rejected', {
        code: 'invalid_response',
        httpStatus: response.status,
      });
    }

    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      throw new FonnteProviderError(response.ok ? 'unknown' : 'rejected', {
        code: 'invalid_response',
        httpStatus: response.status,
      });
    }

    if (!response.ok || payload.status !== true) {
      const reason = typeof payload.reason === 'string' ? payload.reason.toLowerCase() : '';
      const isInvalidToken = response.status === 401
        || response.status === 403
        || /invalid token|unknown user|unauthorized|forbidden|\btoken\b/.test(reason);
      let reasonCode = null;
      if (/disconnected/.test(reason)) reasonCode = 'device_disconnected';
      else if (/target.*invalid|invalid.*target|no valid target/.test(reason)) reasonCode = 'invalid_target';
      else if (/quota|limit|expired/.test(reason)) reasonCode = 'quota_or_expired';
      else if (/message/.test(reason) && /empty|required|invalid/.test(reason)) reasonCode = 'invalid_message';
      throw new FonnteProviderError('rejected', {
        code: isInvalidToken ? 'invalid_token' : 'rejected',
        httpStatus: response.status,
        reasonCode,
        providerReason: safeText(payload.reason, 120),
        providerDetail: safeText(payload.detail, 120),
        requestId: payload.requestid === undefined || payload.requestid === null
          ? null
          : String(payload.requestid).slice(0, 64),
      });
    }
    return payload;
  }

  return {
    async sendMessage({ target, message, attachment = null }) {
      const formData = new FormData();
      formData.set('target', target);
      formData.set('message', message);
      formData.set('countryCode', '0');
      if (attachment && attachment.buffer && attachment.mimeType && attachment.fileName) {
        formData.set('file', new Blob([attachment.buffer], { type: attachment.mimeType }), attachment.fileName);
        formData.set('filename', attachment.fileName);
      }
      const payload = await request('/send', formData);
      const rawIds = Array.isArray(payload.id)
        ? payload.id
        : payload.id !== undefined && payload.id !== null ? [payload.id] : [];
      const messageIds = rawIds
        .filter((item) => typeof item === 'string' || typeof item === 'number')
        .map((item) => String(item).slice(0, 64));
      return {
        apiStatus: payload.status === true ? 'true' : payload.status === false ? 'false' : null,
        requestId: typeof payload.requestid === 'string' || typeof payload.requestid === 'number'
          ? String(payload.requestid).slice(0, 64)
          : null,
        process: safeText(payload.process, 40),
        messageIds,
        detail: safeText(payload.detail, 120),
        reason: safeText(payload.reason, 120),
      };
    },

    async getDeviceStatus() {
      const payload = await request('/device');
      const deviceStatus = normalizeDeviceStatus(payload.device_status);
      const parsedMessages = payload.messages === '' || payload.messages === null || payload.messages === undefined
        ? null
        : Number(payload.messages);
      const packageName = safeText(payload.package, 40);
      const attachmentPolicy = getAttachmentPolicy({
        packageName,
        attachmentFlag: payload.attachment === true,
      });
      return {
        connected: deviceStatus === 'connect',
        deviceStatus,
        deviceName: safeText(payload.name, 80),
        deviceMasked: maskDevice(payload.device),
        package: packageName,
        attachmentSupported: attachmentPolicy.supported,
        maxAttachmentBytes: attachmentPolicy.maxBytes,
        maxAttachmentLabel: attachmentPolicy.maxSizeLabel,
        attachmentPolicy,
        quota: payload.quota === undefined || payload.quota === null ? null : safeText(String(payload.quota), 40),
        expired: safeText(payload.expired, 60),
        messages: parsedMessages !== null && Number.isSafeInteger(parsedMessages) ? parsedMessages : null,
      };
    },
  };
}

module.exports = { createFonnteProvider, FonnteProviderError, safeText };
