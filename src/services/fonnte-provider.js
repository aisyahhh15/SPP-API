const FONNTE_API_BASE = 'https://api.fonnte.com';
const REQUEST_TIMEOUT_MS = 15000;

class FonnteProviderError extends Error {
  constructor(outcome) {
    super('Fonnte request failed');
    this.name = 'FonnteProviderError';
    this.outcome = outcome;
  }
}

function createFonnteProvider({ apiToken } = {}) {
  async function request(path, formData) {
    if (!apiToken) {
      const error = new Error('Fonnte is not configured');
      error.code = 'PROVIDER_NOT_CONFIGURED';
      throw error;
    }

    let response;
    try {
      const options = {
        method: 'POST',
        headers: { Authorization: apiToken },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      };
      if (formData) options.body = formData;
      response = await fetch(`${FONNTE_API_BASE}${path}`, options);
    } catch (_error) {
      throw new FonnteProviderError('unknown');
    }

    let payload;
    try {
      payload = await response.json();
    } catch (_error) {
      throw new FonnteProviderError(response.ok ? 'unknown' : 'rejected');
    }
    if (!response.ok || payload?.status !== true) {
      throw new FonnteProviderError('rejected');
    }
    return payload;
  }

  return {
    async sendMessage({ target, message }) {
      const formData = new FormData();
      formData.set('target', target);
      formData.set('message', message);
      formData.set('countryCode', '0');
      const payload = await request('/send', formData);
      return {
        requestId: typeof payload.requestid === 'string' || typeof payload.requestid === 'number'
          ? String(payload.requestid).slice(0, 64)
          : null,
      };
    },

    async getDeviceStatus() {
      const payload = await request('/device');
      return {
        connected: payload.device_status === 'connect',
        deviceStatus: ['connect', 'disconnect'].includes(payload.device_status)
          ? payload.device_status
          : 'unknown',
      };
    },
  };
}

module.exports = { createFonnteProvider, FonnteProviderError };
