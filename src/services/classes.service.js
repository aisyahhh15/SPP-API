const { HttpError } = require('../utils/http-error');
const { createId } = require('../utils/ids');

function mapClass(row) {
  return {
    id: row.id,
    name: row.name,
    homeroomTeacher: row.homeroomTeacher,
    studentCount: Number(row.studentCount),
  };
}

function createClassesService(repository) {
  return {
    async list({ page, pageSize }) {
      const [total, rows] = await Promise.all([
        repository.count(),
        repository.list(pageSize, (page - 1) * pageSize),
      ]);
      return { items: rows.map(mapClass), meta: { page, pageSize, total: Number(total) } };
    },

    async get(id) {
      const row = await repository.findById(id);
      if (!row) throw new HttpError(404, 'Kelas tidak ditemukan');
      return mapClass(row);
    },

    async create(input) {
      const id = createId('class');
      await repository.insert({ id, ...input });
      return this.get(id);
    },

    async update(id, input) {
      if (!await repository.findById(id)) throw new HttpError(404, 'Kelas tidak ditemukan');
      await repository.update(id, input);
      return this.get(id);
    },

    async delete(id) {
      const current = await repository.findById(id);
      if (!current) throw new HttpError(404, 'Kelas tidak ditemukan');
      if (Number(current.studentCount) > 0) {
        throw new HttpError(409, 'Kelas masih memiliki siswa; pindahkan siswa terlebih dahulu');
      }
      await repository.delete(id);
    },
  };
}

module.exports = { createClassesService };
