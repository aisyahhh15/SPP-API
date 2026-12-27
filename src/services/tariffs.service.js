const { HttpError } = require('../utils/http-error');
const { createId } = require('../utils/ids');

function mapTariff(row) {
  const amount = Number(row.amount);
  if (!Number.isSafeInteger(amount)) {
    throw new Error('Database returned an unsafe tariff amount');
  }
  return { id: row.id, schoolYear: row.schoolYear, amount, status: row.status, scheme: row.scheme || 'Reguler' };
}

function createTariffsService(repository) {
  return {
    async list({ page, pageSize }) {
      const [total, rows] = await Promise.all([
        repository.count(),
        repository.list(pageSize, (page - 1) * pageSize),
      ]);
      return { items: rows.map(mapTariff), meta: { page, pageSize, total: Number(total) } };
    },

    async get(id) {
      const row = await repository.findById(id);
      if (!row) throw new HttpError(404, 'Tarif tidak ditemukan');
      return mapTariff(row);
    },

    async create(input) {
      const id = createId('tariff');
      try {
        await repository.insert({ ...input, id, status: input.status ?? 'Aktif' });
      } catch (error) {
        if (error?.code === 'ER_DUP_ENTRY') {
          throw new HttpError(409, `Tarif skema ${input.scheme || 'Reguler'} untuk tahun ajaran ${input.schoolYear} sudah tersedia`, {
            fieldErrors: { schoolYear: 'Kombinasi tahun ajaran dan skema sudah digunakan' },
          });
        }
        throw error;
      }
      return this.get(id);
    },

    async update(id, input) {
      const current = await repository.findById(id);
      if (!current) throw new HttpError(404, 'Tarif tidak ditemukan');
      try {
        await repository.update(id, {
          ...input,
          status: input.status ?? current.status,
        });
      } catch (error) {
        if (error?.code === 'ER_DUP_ENTRY') {
          throw new HttpError(409, `Tarif skema ${input.scheme || 'Reguler'} untuk tahun ajaran ${input.schoolYear} sudah tersedia`, {
            fieldErrors: { schoolYear: 'Kombinasi tahun ajaran dan skema sudah digunakan' },
          });
        }
        throw error;
      }
      return this.get(id);
    },

    async delete(id) {
      if (!await repository.findById(id)) throw new HttpError(404, 'Tarif tidak ditemukan');
      await repository.delete(id);
    },
  };
}

module.exports = { createTariffsService };
