const { HttpError } = require('../utils/http-error');
const { createId } = require('../utils/ids');

function mapStudent(row) {
  return {
    id: row.id,
    nis: row.nis,
    name: row.name,
    classId: row.classId,
    className: row.className,
    parentWhatsapp: row.parentWhatsapp,
    status: row.status,
    paymentScheme: row.paymentScheme || 'Reguler',
  };
}

function createStudentsService(repository) {
  return {
    async list(filters, { page, pageSize }) {
      const [total, rows] = await Promise.all([
        repository.count(filters),
        repository.list(filters, pageSize, (page - 1) * pageSize),
      ]);
      return { items: rows.map(mapStudent), meta: { page, pageSize, total: Number(total) } };
    },

    async get(id) {
      const row = await repository.findById(id);
      if (!row) throw new HttpError(404, 'Siswa tidak ditemukan');
      return mapStudent(row);
    },

    async ensureClass(classId) {
      if (!await repository.classExists(classId)) {
        throw new HttpError(400, 'Validasi gagal', {
          fieldErrors: { classId: 'Kelas tidak ditemukan' },
        });
      }
    },

    async create(input) {
      await this.ensureClass(input.classId);
      const id = createId('student');
      try {
        await repository.insert({ id, ...input });
      } catch (error) {
        if (error?.code === 'ER_DUP_ENTRY') {
          throw new HttpError(409, 'NIS tersebut sudah digunakan oleh siswa lain', {
            fieldErrors: { nis: 'NIS sudah digunakan' },
          });
        }
        throw error;
      }
      return this.get(id);
    },

    async update(id, input) {
      if (!await repository.findById(id)) throw new HttpError(404, 'Siswa tidak ditemukan');
      await this.ensureClass(input.classId);
      try {
        await repository.update(id, input);
      } catch (error) {
        if (error?.code === 'ER_DUP_ENTRY') {
          throw new HttpError(409, 'NIS tersebut sudah digunakan oleh siswa lain', {
            fieldErrors: { nis: 'NIS sudah digunakan' },
          });
        }
        throw error;
      }
      return this.get(id);
    },

    async delete(id) {
      if (!await repository.findById(id)) throw new HttpError(404, 'Siswa tidak ditemukan');
      if (await repository.hasReferences(id)) {
        throw new HttpError(409, 'Siswa memiliki tagihan atau catatan terkait dan tidak dapat dihapus');
      }
      await repository.delete(id);
    },
  };
}

module.exports = { createStudentsService };
