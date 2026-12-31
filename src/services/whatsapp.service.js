const { HttpError } = require('../utils/http-error');
const { createId } = require('../utils/ids');
const { FonnteProviderError } = require('./fonnte-provider');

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

function renderMessage(template, context, { simulated }) {
  const values = {
    nama: context.student.name,
    periode: `${MONTH_NAMES[Number(context.invoice.month) - 1]} ${Number(context.invoice.year)}`,
    nominal: rupiah(safeInteger(context.transaction?.amount ?? context.invoice.amount, 'payment amount')),
    sisa: rupiah(safeInteger(context.invoice.balance, 'invoice balance')),
    nama_siswa: context.student.name,
    nis: context.student.nis || '-',
    sisa_tagihan: rupiah(safeInteger(context.invoice.balance, 'invoice balance')),
    tanggal: context.transaction?.date
      ? new Date(context.transaction.date).toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' })
      : '-',
  };
  let body = template.body;
  for (const [key, value] of Object.entries(values)) {
    body = body.split(`{${key}}`).join(value);
  }

  if (simulated) {
    if (!/simulasi/i.test(body)) body = `${body.trim()}\n\nPesan ini adalah simulasi.`;
  } else {
    body = body
      .replace(/pesan ini adalah simulasi\.?/gi, '')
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
  return {
    id: String(row.id),
    templateId: row.templateId,
    templateName: row.templateName,
    studentId: row.studentId,
    studentName: row.studentName,
    recipient: row.recipient,
    body: row.body,
    status: row.status,
    simulatedAt: row.simulatedAt,
    createdAt: row.createdAt,
  };
}

function createWhatsAppService(repository, provider, providerConfig = {}) {
  async function loadContext({ templateId, studentId, invoiceId, transactionId }, { realSend = false } = {}) {
    const [template, student, invoice, transaction] = await Promise.all([
      repository.findTemplate(templateId),
      repository.findStudent(studentId),
      repository.findInvoice(invoiceId),
      transactionId ? repository.findTransaction(transactionId) : Promise.resolve(null),
    ]);
    if (!template) throw new HttpError(404, 'Template WhatsApp tidak ditemukan');
    if (!student) throw new HttpError(404, 'Siswa tidak ditemukan');
    if (!invoice) throw new HttpError(404, 'Tagihan tidak ditemukan');
    if (transactionId && !transaction) throw new HttpError(404, 'Transaksi pembayaran tidak ditemukan');
    if (transaction && (transaction.invoiceId !== invoice.id || transaction.studentId !== student.id || transaction.status !== 'Berhasil')) {
      throw new HttpError(400, 'Transaksi tidak sesuai dengan siswa atau tagihan yang dipilih');
    }
    if (invoice.studentId !== student.id) {
      throw new HttpError(400, 'Tagihan tidak sesuai dengan siswa yang dipilih', {
        fieldErrors: { invoiceId: 'Tagihan bukan milik siswa ini' },
      });
    }
    if (template.status === 'Nonaktif') {
      throw new HttpError(409, 'Template tidak aktif');
    }
    if (realSend && student.status !== 'Aktif') {
      throw new HttpError(400, 'Pesan hanya dapat dikirim ke siswa aktif');
    }
    const target = String(student.parentWhatsapp ?? '').replace(/^\+/, '');
    if (!/^\d{8,19}$/.test(target)) {
      throw new HttpError(400, 'Nomor tujuan tidak valid', {
        fieldErrors: { parentWhatsapp: 'Nomor harus menggunakan format internasional' },
      });
    }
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
      const context = await loadContext(input, { realSend: true });
      const body = renderMessage(context.template, context, { simulated: false });
      const messageId = await repository.insertProviderAttempt({
        templateId: input.templateId,
        studentId: input.studentId,
        recipient: context.target,
        body,
      });

      try {
        const result = await provider.sendMessage({ target: context.target, message: body });
        await repository.updateMessageStatus(messageId, 'Antrean (Fonnte)');
        return {
          id: String(messageId),
          status: 'Antrean (Fonnte)',
          providerRequestId: result.requestId,
        };
      } catch (error) {
        if (error instanceof FonnteProviderError && error.outcome === 'rejected') {
          await repository.updateMessageStatus(messageId, 'Ditolak (Fonnte)');
          throw new HttpError(502, 'Fonnte menolak permintaan pesan', {}, true);
        }
        await repository.updateMessageStatus(messageId, 'Status tidak diketahui (Fonnte)');
        throw new HttpError(
          503,
          'Status pengiriman belum dapat dipastikan; periksa log Fonnte sebelum mencoba lagi',
          { messageId: String(messageId) },
          true,
        );
      }
    },

    async providerStatus() {
      if (!providerConfig.apiToken) {
        throw new HttpError(503, 'Fonnte belum dikonfigurasi pada server', {}, true);
      }
      try {
        return { provider: 'Fonnte', ...await provider.getDeviceStatus() };
      } catch (error) {
        if (error instanceof FonnteProviderError && error.outcome === 'rejected') {
          throw new HttpError(502, 'Fonnte menolak pemeriksaan token', {}, true);
        }
        throw new HttpError(503, 'Status koneksi Fonnte tidak dapat diperiksa', {}, true);
      }
    },
  };
}

module.exports = { createWhatsAppService };
