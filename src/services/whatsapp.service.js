const { HttpError } = require('../utils/http-error');
const { createId } = require('../utils/ids');
const { normalizeWhatsappNumber } = require('../utils/validation');
const { validateAttachment } = require('../utils/whatsapp-attachment');
const { FonnteProviderError } = require('./fonnte-provider');
const { createHash, timingSafeEqual } = require('node:crypto');

const MONTH_NAMES = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

function safeInteger(value, field) {
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed)) throw new Error(`Database returned an unsafe integer for ${field}`);
  return parsed;
}

function rupiah(value) {
  return `Rp${value.toLocaleString('id-ID')}`;
}

function formatIndonesianDate(value) {
  if (!value) return '-';
  const parsed = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(parsed.getTime())) return String(value);
  return parsed.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

function renderPaymentConfirmation(context) {
  const periode = `${MONTH_NAMES[Number(context.invoice.month) - 1]} ${Number(context.invoice.year)}`;
  const nominal = rupiah(safeInteger(context.transaction.amount, 'transaction amount'));
  const sisaTagihan = rupiah(safeInteger(context.invoice.balance, 'invoice balance'));
  const tanggal = formatIndonesianDate(context.transaction.date);

  return [
    "Assalamu'alaikum warahmatullahi wabarakatuh.",
    '',
    'Yth. Bapak/Ibu Wali Murid,',
    '',
    'Kami informasikan bahwa pembayaran SPP telah berhasil dicatat.',
    '',
    `Nama Siswa: ${context.student.name}`,
    `NIS: ${context.student.nis || '-'}`,
    `Periode Pembayaran: ${periode}`,
    `Nominal Pembayaran: ${nominal}`,
    `Sisa Tagihan: ${sisaTagihan}`,
    `Tanggal Pembayaran: ${tanggal}`,
    '',
    'Terima kasih atas pembayaran yang telah dilakukan.',
    '',
    "Wassalamu'alaikum warahmatullahi wabarakatuh.",
    '',
    'MA Darul Ihya',
  ].join('\n');
}

function renderMessage(template, context, { simulated }) {
  const periode = `${MONTH_NAMES[Number(context.invoice.month) - 1]} ${Number(context.invoice.year)}`;
  const nominalValue = context.transaction
    ? safeInteger(context.transaction.amount, 'transaction amount')
    : safeInteger(context.invoice.amount, 'invoice amount');
  const sisaValue = safeInteger(context.invoice.balance, 'invoice balance');
  const tanggal = context.transaction ? formatIndonesianDate(context.transaction.date) : '-';
  const values = {
    nama: context.student.name,
    nama_siswa: context.student.name,
    nis: context.student.nis || '-',
    periode,
    nominal: rupiah(nominalValue),
    sisa: rupiah(sisaValue),
    sisa_tagihan: rupiah(sisaValue),
    tanggal,
  };
  let body = template.body;
  for (const [key, value] of Object.entries(values)) {
    body = body.split(`{${key}}`).join(value);
  }

  if (simulated) {
    if (!/simulasi/i.test(body)) body = `${body.trim()}\n\nPesan ini adalah simulasi.`;
  } else {
    body = body
      .replace(/\s*pesan ini adalah simulasi\.?/gi, '')
      .replace(/\bpengingat simulasi\b/gi, 'pengingat')
      .replace(/\bsimulasi\b/gi, '')
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/\s+([,.!?])/g, '$1')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }
  if (body.length === 0 || body.length > 60000) {
    throw new HttpError(400, 'Isi pesan hasil template tidak valid', {
      fieldErrors: { body: 'Pesan harus berisi 1–60000 karakter setelah penggantian variabel' },
    });
  }
  return body;
}

function mapMessage(row) {
  let providerMessageIds = [];
  try {
    const parsed = typeof row.providerMessageIds === 'string'
      ? JSON.parse(row.providerMessageIds)
      : row.providerMessageIds;
    if (Array.isArray(parsed)) providerMessageIds = parsed;
  } catch (_error) {
    providerMessageIds = [];
  }
  return {
    id: String(row.id),
    templateId: row.templateId,
    templateName: row.templateName,
    studentId: row.studentId,
    studentName: row.studentName,
    recipient: row.recipient,
    body: row.body,
    status: row.status,
    providerRequestId: row.providerRequestId || null,
    providerMessageId: row.providerMessageId || null,
    providerMessageIds,
    providerApiStatus: row.providerApiStatus || null,
    providerProcess: row.providerProcess || null,
    providerDetail: row.providerDetail || null,
    providerReason: row.providerReason || null,
    providerDeliveryStatus: row.providerDeliveryStatus || null,
    providerDeliveryState: row.providerDeliveryState || null,
    providerStateId: row.providerStateId || null,
    statusUpdatedAt: row.statusUpdatedAt || null,
    simulatedAt: row.simulatedAt,
    createdAt: row.createdAt,
  };
}

function classifyProviderStatus(...values) {
  const normalized = values
    .filter((value) => typeof value === 'string')
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  if (normalized.includes('sent')) return 'Terkirim';
  if (normalized.some((value) => ['invalid', 'failed', 'expired', 'url unreachable'].includes(value))) {
    return 'Gagal';
  }
  return null;
}

function classifyApiAcceptance(apiStatus) {
  if (apiStatus === 'true' || apiStatus === true) return 'Terkirim';
  if (apiStatus === 'false' || apiStatus === false) return 'Gagal';
  return 'Status tidak diketahui';
}

function secureSecretMatch(expected, received) {
  if (typeof expected !== 'string' || typeof received !== 'string') return false;
  const expectedBytes = Buffer.from(expected, 'utf8');
  const receivedBytes = Buffer.from(received, 'utf8');
  return expectedBytes.length === receivedBytes.length && timingSafeEqual(expectedBytes, receivedBytes);
}

function createWhatsAppService(repository, provider, providerConfig = {}) {
  const inFlightSends = new Set();

  async function loadContext({ templateId, studentId, invoiceId, transactionId }, { realSend = false } = {}) {
    const [template, student, invoice, transaction] = await Promise.all([
      repository.findTemplate(templateId),
      repository.findStudent(studentId),
      repository.findInvoice(invoiceId),
      transactionId && typeof repository.findTransaction === 'function'
        ? repository.findTransaction(transactionId)
        : Promise.resolve(null),
    ]);
    if (!template) throw new HttpError(404, 'Template WhatsApp tidak ditemukan');
    if (!student) throw new HttpError(404, 'Siswa tidak ditemukan');
    if (!invoice) throw new HttpError(404, 'Tagihan tidak ditemukan');
    if (invoice.studentId !== student.id) {
      throw new HttpError(400, 'Tagihan tidak sesuai dengan siswa yang dipilih', {
        fieldErrors: { invoiceId: 'Tagihan bukan milik siswa ini' },
      });
    }
    if (transactionId) {
      if (!transaction) throw new HttpError(404, 'Transaksi pembayaran tidak ditemukan');
      if (transaction.studentId !== student.id || transaction.invoiceId !== invoice.id) {
        throw new HttpError(400, 'Transaksi pembayaran tidak sesuai dengan siswa atau tagihan yang dipilih', {
          fieldErrors: { transactionId: 'Transaksi bukan milik siswa/tagihan ini' },
        });
      }
      if (transaction.status !== 'Berhasil') {
        throw new HttpError(409, 'Hanya transaksi berstatus Berhasil yang dapat dikirim konfirmasinya');
      }
    }
    if (template.status === 'Nonaktif') {
      throw new HttpError(409, 'Template tidak aktif');
    }
    if (/konfirmasi/i.test(template.name) && !transaction) {
      throw new HttpError(400, 'Pilih transaksi pembayaran untuk konfirmasi', {
        fieldErrors: { transactionId: 'Wajib diisi untuk template konfirmasi pembayaran' },
      });
    }
    if (realSend && student.status !== 'Aktif') {
      throw new HttpError(400, 'Pesan hanya dapat dikirim ke siswa aktif');
    }
    const target = normalizeWhatsappNumber(String(student.parentWhatsapp ?? ''), 'parentWhatsapp');
    return { template, student, invoice, transaction, target };
  }

  return {
    async listTemplates({ page, pageSize }) {
      const [total, rows] = await Promise.all([
        repository.countTemplates(),
        repository.listTemplates(pageSize, (page - 1) * pageSize),
      ]);
      return { items: rows, meta: { page, pageSize, total: safeInteger(total, 'template count') } };
    },

    async getTemplate(id) {
      const template = await repository.findTemplate(id);
      if (!template) throw new HttpError(404, 'Template WhatsApp tidak ditemukan');
      return template;
    },

    async createTemplate(input) {
      const id = createId('wa');
      await repository.insertTemplate({ ...input, id, status: input.status ?? 'Aktif' });
      return this.getTemplate(id);
    },

    async updateTemplate(id, input) {
      const current = await this.getTemplate(id);
      await repository.updateTemplate(id, {
        ...input,
        status: input.status ?? current.status,
      });
      return this.getTemplate(id);
    },

    async deleteTemplate(id) {
      await this.getTemplate(id);
      await repository.deleteTemplate(id);
    },

    async listMessages({ page, pageSize }) {
      const [total, rows] = await Promise.all([
        repository.countMessages(),
        repository.listMessages(pageSize, (page - 1) * pageSize),
      ]);
      return { items: rows.map(mapMessage), meta: { page, pageSize, total: safeInteger(total, 'message count') } };
    },

    async simulate(input) {
      const context = await loadContext(input);
      const body = renderMessage(context.template, context, { simulated: true });
      await repository.insertSimulationMessage({
        templateId: input.templateId,
        studentId: input.studentId,
        recipient: context.target,
        body,
      });
      return { status: 'Terkirim (Simulasi)', recipient: context.target };
    },

    async send(input) {
      if (!providerConfig.apiToken) {
        throw new HttpError(503, 'Fonnte belum dikonfigurasi pada server', {}, true);
      }
      const sendKey = `${input.studentId}:${input.templateId}:${input.invoiceId}:${input.transactionId || ''}`;
      if (inFlightSends.has(sendKey)) {
        throw new HttpError(409, 'Permintaan pesan yang sama sedang diproses. Tunggu hingga selesai.', {}, true);
      }
      inFlightSends.add(sendKey);
      let messageId = null;
      try {
        const context = await loadContext(input, { realSend: true });
        if (/pengingat/i.test(context.template.name) && safeInteger(context.invoice.balance, 'invoice balance') === 0) {
          throw new HttpError(400, 'Tagihan yang dipilih sudah lunas sehingga tidak perlu pengingat pembayaran', {
            fieldErrors: { invoiceId: 'Tagihan sudah lunas (sisa Rp0)' },
          });
        }
        let validatedAttachment = null;
        if (input.attachment) {
          const device = await provider.getDeviceStatus();
          validatedAttachment = validateAttachment(input.attachment, device.attachmentPolicy);
        }
        const isPaymentConfirmation = Boolean(context.transaction)
          || /konfirmasi/i.test(context.template.name);
        const body = context.transaction && isPaymentConfirmation
          ? renderPaymentConfirmation(context)
          : renderMessage(context.template, context, { simulated: false });
        messageId = await repository.insertProviderAttempt({
          templateId: input.templateId,
          studentId: input.studentId,
          recipient: context.target,
          body,
        });

        const result = await provider.sendMessage({
          target: context.target,
          message: body,
          ...(validatedAttachment ? { attachment: validatedAttachment } : {}),
        });
        const status = classifyApiAcceptance(result.apiStatus);
        await repository.recordProviderResponse(messageId, {
          status,
          apiStatus: result.apiStatus,
          requestId: result.requestId,
          messageIds: result.messageIds,
          process: result.process,
          detail: result.detail,
          reason: result.reason,
        });
        if (result.messageIds?.[0]) {
          const pendingEvents = await repository.listProviderStatusEvents(result.messageIds[0]);
          for (const event of pendingEvents) {
            await repository.applyProviderStatusEvent(event, classifyProviderStatus(event.providerStatus, event.providerState));
          }
        }
        return {
          id: String(messageId),
          status,
          providerRequestId: result.requestId,
          providerProcess: result.process || null,
          providerMessageIds: result.messageIds || [],
          providerDetail: result.detail || null,
          providerReason: result.reason || null,
          recipient: context.target,
        };
      } catch (error) {
        if (error instanceof HttpError) throw error;
        if (error instanceof FonnteProviderError && error.outcome === 'rejected') {
          if (messageId !== null) {
            await repository.recordProviderFailure(messageId, {
              status: 'Gagal',
              reason: error.providerReason,
              detail: error.providerDetail,
              requestId: error.requestId,
            });
          }
          const rejectionMessage = error.code === 'invalid_token'
            ? 'Token perangkat Fonnte tidak valid atau ditolak'
            : error.reasonCode === 'device_disconnected'
              ? 'Perangkat WhatsApp pada Fonnte sedang terputus'
              : error.reasonCode === 'invalid_target'
                ? 'Nomor WhatsApp tujuan ditolak atau tidak valid menurut Fonnte'
                : error.reasonCode === 'quota_or_expired'
                  ? 'Kuota Fonnte habis atau masa aktif perangkat telah berakhir'
                  : 'Fonnte menolak permintaan pesan';
          throw new HttpError(502, rejectionMessage, { messageId: messageId !== null ? String(messageId) : null }, true);
        }
        if (messageId !== null) await repository.updateMessageStatus(messageId, 'Status tidak diketahui');
        const unknownMessage = 'Status tidak diketahui.';
        throw new HttpError(
          503,
          unknownMessage,
          { messageId: messageId !== null ? String(messageId) : null },
          true,
        );
      } finally {
        inFlightSends.delete(sendKey);
      }
    },

    async providerStatusWebhook(payload) {
      if (!providerConfig.webhookSecret) {
        throw new HttpError(503, 'FONNTE_WEBHOOK_SECRET belum dikonfigurasi pada server');
      }
      if (!secureSecretMatch(providerConfig.webhookSecret, payload?.secret)) {
        throw new HttpError(401, 'Secret webhook Fonnte tidak valid');
      }
      const scalarId = (value) => (typeof value === 'string' || typeof value === 'number')
        ? String(value).trim().slice(0, 64) || null
        : null;
      const scalarText = (value, maxLength) => typeof value === 'string'
        ? value.trim().slice(0, maxLength) || null
        : null;
      const event = {
        providerMessageId: scalarId(payload.id),
        providerStateId: scalarId(payload.stateid),
        providerStatus: scalarText(payload.status, 50),
        providerState: scalarText(payload.state, 100),
      };
      if (!event.providerMessageId && !event.providerStateId) {
        throw new HttpError(400, 'Callback Fonnte tidak memiliki id atau stateid');
      }
      const eventHash = createHash('sha256')
        .update(JSON.stringify([event.providerMessageId, event.providerStateId, event.providerStatus, event.providerState]))
        .digest('hex');
      const inserted = await repository.insertProviderStatusEvent({ ...event, eventHash });
      const matched = await repository.applyProviderStatusEvent(event, classifyProviderStatus(event.providerStatus, event.providerState));
      return { accepted: true, duplicate: !inserted, matched: matched > 0 };
    },

    async providerStatus() {
      if (!providerConfig.apiToken) {
        return {
          provider: 'Fonnte',
          status: 'not_configured',
          deviceStatus: 'not_configured',
          configured: false,
          connected: false,
          errorCode: null,
          message: 'Fonnte belum dikonfigurasi pada server',
        };
      }
      try {
        const device = await provider.getDeviceStatus();
        const connected = device.deviceStatus === 'connect' && device.connected === true;
        if (connected) {
          return {
            provider: 'Fonnte',
            status: 'connected',
            configured: true,
            ...device,
            connected: true,
            errorCode: null,
            message: 'Perangkat Fonnte terhubung',
          };
        }
        if (device.deviceStatus === 'disconnect') {
          return {
            provider: 'Fonnte',
            status: 'disconnected',
            configured: true,
            ...device,
            connected: false,
            errorCode: null,
            message: 'Perangkat Fonnte berstatus terputus (disconnect). Tautkan ulang melalui dashboard Fonnte.',
          };
        }
        if (device.deviceStatus === 'connecting') {
          return {
            provider: 'Fonnte',
            status: 'connecting',
            configured: true,
            ...device,
            connected: false,
            errorCode: null,
            message: 'Perangkat Fonnte sedang menghubungkan. Tunggu beberapa saat lalu periksa kembali.',
          };
        }
        return {
          provider: 'Fonnte',
          status: 'failed',
          configured: true,
          ...device,
          connected: false,
          errorCode: 'invalid_response',
          message: 'Respons status perangkat dari Fonnte tidak dikenali',
        };
      } catch (error) {
        if (error instanceof FonnteProviderError) {
          if (error.code === 'invalid_token') {
            return {
              provider: 'Fonnte',
              status: 'failed',
              deviceStatus: 'unknown',
              configured: true,
              connected: false,
              errorCode: 'invalid_token',
              message: 'Token perangkat Fonnte tidak valid atau ditolak',
            };
          }
          if (error.code === 'timeout') {
            return {
              provider: 'Fonnte',
              status: 'failed',
              deviceStatus: 'unknown',
              configured: true,
              connected: false,
              errorCode: 'timeout',
              message: 'Permintaan pemeriksaan status ke Fonnte melewati batas waktu',
            };
          }
          if (error.code === 'network_error') {
            return {
              provider: 'Fonnte',
              status: 'failed',
              deviceStatus: 'unknown',
              configured: true,
              connected: false,
              errorCode: 'network_error',
              message: 'Server Fonnte tidak dapat dijangkau',
            };
          }
          if (error.code === 'invalid_response') {
            return {
              provider: 'Fonnte',
              status: 'failed',
              deviceStatus: 'unknown',
              configured: true,
              connected: false,
              errorCode: 'invalid_response',
              message: 'Respons dari server Fonnte tidak valid',
            };
          }
          if (error.outcome === 'rejected') {
            return {
              provider: 'Fonnte',
              status: 'failed',
              deviceStatus: 'unknown',
              configured: true,
              connected: false,
              errorCode: 'rejected',
              message: 'Fonnte menolak pemeriksaan konfigurasi server',
            };
          }
        }
        return {
          provider: 'Fonnte',
          status: 'failed',
          deviceStatus: 'unknown',
          configured: true,
          connected: false,
          errorCode: 'unknown',
          message: 'Status koneksi Fonnte tidak dapat diperiksa',
        };
      }
    },
  };
}

module.exports = { createWhatsAppService, classifyProviderStatus, secureSecretMatch };
