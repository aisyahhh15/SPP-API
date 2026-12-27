const { HttpError } = require('../utils/http-error');
const { hashPassword } = require('../utils/passwords');

function createAccountsService(repository) {
  return {
    async list() { return repository.list(); },

    async create(input) {
      const passwordHash = await hashPassword(input.password);
      const id = await repository.insert({
        username: input.username,
        displayName: input.displayName,
        role: input.role,
        status: input.status || 'Aktif',
        passwordHash,
      });
      return repository.findById(id);
    },

    async update(id, input) {
      const current = await repository.findById(id);
      if (!current) throw new HttpError(404, 'Akun tidak ditemukan');
      const role = input.role ?? current.role;
      const status = input.status ?? current.status;
      if (current.role === 'admin' && current.status === 'Aktif' && (role !== 'admin' || status !== 'Aktif')
        && await repository.countActiveAdmins(id) === 0) {
        throw new HttpError(409, 'Tidak dapat menonaktifkan atau mengubah role admin aktif terakhir');
      }
      const passwordHash = input.password ? await hashPassword(input.password) : null;
      await repository.update(id, {
        username: input.username ?? current.username,
        displayName: input.displayName ?? current.displayName,
        role,
        status,
        passwordHash,
      });
      return repository.findById(id);
    },

    async delete(id, actingUserId) {
      const current = await repository.findById(id);
      if (!current) throw new HttpError(404, 'Akun tidak ditemukan');
      if (String(id) === String(actingUserId)) throw new HttpError(409, 'Akun yang sedang digunakan tidak dapat dihapus');
      if (current.role === 'admin' && current.status === 'Aktif' && await repository.countActiveAdmins(id) === 0) {
        throw new HttpError(409, 'Admin aktif terakhir tidak dapat dihapus');
      }
      await repository.delete(id);
    },
  };
}

module.exports = { createAccountsService };
