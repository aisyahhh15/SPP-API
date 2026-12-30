const { createHash, randomBytes } = require('node:crypto');
const { hashPassword } = require('../utils/passwords');
const { HttpError } = require('../utils/http-error');
const { TOKEN_TTL_MINUTES } = require('../repositories/password-reset.repository');

const hashToken = (token) => createHash('sha256').update(token).digest('hex');

function createPasswordResetService(repository, { mailer = null, appUrl = null } = {}) {
  const configured = Boolean(mailer && appUrl);

  async function deliver(email) {
    const token = randomBytes(32).toString('base64url');
    const user = await repository.issueToken(email, hashToken(token));
    if (!user) return;
    // The token sits in the URL fragment so it never reaches server logs or Referer headers.
    const link = `${appUrl}/reset-password#token=${token}`;
    await mailer.send({
      to: user.email,
      subject: 'Reset kata sandi - SPP MA Darul Ihya',
      text: `Assalamu'alaikum ${user.displayName},\n\n`
        + 'Kami menerima permintaan reset kata sandi akun Anda. Buka tautan berikut untuk membuat kata sandi baru:\n\n'
        + `${link}\n\n`
        + `Tautan berlaku ${TOKEN_TTL_MINUTES} menit dan hanya dapat dipakai satu kali. `
        + 'Abaikan email ini jika Anda tidak memintanya; kata sandi Anda tidak berubah.\n',
    });
  }

  return {
    // Does not wait for the lookup or the email, so response time and content are the
    // same whether or not the address is registered.
    requestReset(email) {
      if (!configured) throw new HttpError(503, 'Reset kata sandi lewat email belum dikonfigurasi. Hubungi pengelola sistem.', {}, true);
      deliver(email).catch((error) => {
        console.error(JSON.stringify({ event: 'password_reset_delivery_failed', reason: error.code || error.message }));
      });
    },

    async resetPassword(token, password) {
      const passwordHash = await hashPassword(password);
      if (!await repository.consumeToken(hashToken(token), passwordHash)) {
        throw new HttpError(400, 'Tautan reset tidak valid, sudah dipakai, atau sudah kedaluwarsa. Minta tautan baru.');
      }
    },
  };
}

module.exports = { createPasswordResetService };
