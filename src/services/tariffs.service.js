const { HttpError } = require('../utils/http-error');
const { createId } = require('../utils/ids');

function mapTariff(row) {
  const amount = Number(row.amount);
  if (!Number.isSafeInteger(amount)) {
    throw new Error('Database returned an unsafe tariff amount');
  }
  return { id: row.id, schoolYear: row.schoolYear, amount, status: row.status };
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
      await repository.insert({ ...input, id, status: input.status ?? 'Aktif' });
      return this.get(id);
    },

    async update(id, input) {
      const current = await repository.findById(id);
      if (!current) throw new HttpError(404, 'Tarif tidak ditemukan');
      await repository.update(id, {
        ...input,
        status: input.status ?? current.status,
      });
      return this.get(id);
    },

    async delete(id) {
      if (!await repository.findById(id)) throw new HttpError(404, 'Tarif tidak ditemukan');
      await repository.delete(id);
    },
  };
}

module.exports = { createTariffsService };
