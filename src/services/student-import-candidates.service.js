const { HttpError } = require('../utils/http-error');
const { createId } = require('../utils/ids');
const { inTransaction } = require('../utils/db-transaction');

function createStudentImportCandidatesService(repository, pool) {
  return {
    async list(filters, { page, pageSize }) {
      const [total, items] = await Promise.all([
        repository.count(filters),
        repository.list(filters, pageSize, (page - 1) * pageSize),
      ]);
      return { items, meta: { page, pageSize, total } };
    },

    async update(id, input) {
      return inTransaction(pool, async (connection) => {
        const candidate = await repository.findById(connection, id, { lock: true });
        if (!candidate) throw new HttpError(404, 'Calon siswa tidak ditemukan');
        if (candidate.studentId) throw new HttpError(409, 'Calon siswa sudah menjadi siswa resmi; edit data melalui halaman Data Siswa');

        if (input.nis && (await repository.studentNisExists(input.nis)
          || await repository.candidateNisExists(input.nis, id))) {
          throw new HttpError(409, 'NIS tersebut sudah digunakan', {
            fieldErrors: { nis: 'Gunakan NIS yang belum dipakai siswa atau calon siswa lain' },
          });
        }

        const nameReviewRequired = candidate.nameReviewRequired && !input.nameReviewed;
        const hasAnyIdentity = Boolean(input.nis || input.parentWhatsapp);
        const complete = Boolean(input.nis && input.parentWhatsapp);
        if (input.verified && !complete) {
          throw new HttpError(400, 'Data belum lengkap untuk diverifikasi', {
            fieldErrors: {
              ...(!input.nis ? { nis: 'Isi NIS resmi terlebih dahulu' } : {}),
              ...(!input.parentWhatsapp ? { parentWhatsapp: 'Isi nomor WhatsApp wali terlebih dahulu' } : {}),
            },
          });
        }
        if (input.verified && nameReviewRequired) {
          throw new HttpError(400, 'Nama harus ditinjau sebelum calon siswa dapat diverifikasi', {
            fieldErrors: { nameReviewed: 'Konfirmasi bahwa nama sudah diperiksa' },
          });
        }
        const reviewStatus = nameReviewRequired ? 'Perlu tinjauan nama'
          : complete ? 'Data lengkap'
            : hasAnyIdentity || input.nameReviewed ? 'Belum lengkap' : 'Data sementara';
        try {
          await repository.updateIdentity(connection, {
            id, nis: input.nis, parentWhatsapp: input.parentWhatsapp,
            reviewStatus, nameReviewRequired, verified: input.verified,
          });
        } catch (error) {
          if (error?.code === 'ER_DUP_ENTRY') {
            throw new HttpError(409, 'NIS tersebut sudah digunakan', {
              fieldErrors: { nis: 'Gunakan NIS yang belum dipakai siswa atau calon siswa lain' },
            });
          }
          throw error;
        }
        return repository.findById(connection, id);
      });
    },

    async convert(id, { classId }) {
      return inTransaction(pool, async (connection) => {
        const candidate = await repository.findById(connection, id, { lock: true });
        if (!candidate) throw new HttpError(404, 'Calon siswa tidak ditemukan');
        if (candidate.studentId) return { studentId: candidate.studentId, alreadyConverted: true };
        if (!candidate.nis || !candidate.parentWhatsapp) {
          throw new HttpError(409, 'NIS dan nomor WhatsApp wali wajib diisi sebelum konversi');
        }
        if (candidate.nameReviewRequired) throw new HttpError(409, 'Nama calon siswa harus ditinjau terlebih dahulu');
        if (!candidate.verifiedAt) throw new HttpError(409, 'Data calon siswa harus diverifikasi sebelum konversi');
        if (!await repository.classExists(connection, classId)) {
          throw new HttpError(400, 'Kelas tidak ditemukan', { fieldErrors: { classId: 'Pilih kelas yang masih tersedia' } });
        }
        if (await repository.studentNisExists(candidate.nis)) {
          throw new HttpError(409, 'NIS tersebut sudah digunakan oleh siswa lain', {
            fieldErrors: { nis: 'NIS sudah digunakan' },
          });
        }
        const studentId = createId('student');
        try {
          await repository.insertOfficialStudent(connection, {
            id: studentId, nis: candidate.nis, name: candidate.name,
            classId, parentWhatsapp: candidate.parentWhatsapp,
          });
        } catch (error) {
          if (error?.code === 'ER_DUP_ENTRY') {
            throw new HttpError(409, 'NIS tersebut sudah digunakan oleh siswa lain', {
              fieldErrors: { nis: 'NIS sudah digunakan' },
            });
          }
          throw error;
        }
        await repository.markConverted(connection, id, studentId);
        return { studentId, alreadyConverted: false };
      });
    },
  };
}

module.exports = { createStudentImportCandidatesService };
