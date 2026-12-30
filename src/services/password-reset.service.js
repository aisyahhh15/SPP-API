const { createHmac, randomInt } = require('node:crypto');
const { hashPassword } = require('../utils/passwords');
const { HttpError } = require('../utils/http-error');

const OTP_TTL_MINUTES = 5;
const REQUEST_WINDOW_MINUTES = 15;
const MAX_REQUESTS_PER_WINDOW = 3;

function createPasswordResetService(repository, fonnteProvider, config = {}) {
  function digest(value) {
    if (!config.otpSecret) {
      throw new HttpError(503, 'Fitur pemulihan password belum dikonfigurasi');
    }
    return createHmac('sha256', config.otpSecret).update(value).digest('hex');
  }

  return {
    async requestOtp(username) {
      const account = await repository.findRecoveryAccount(username);
      if (!account?.recovery_whatsapp) return;

      const recentRequests = await repository.countRecentRequests(account.id, REQUEST_WINDOW_MINUTES);
      if (recentRequests >= MAX_REQUESTS_PER_WINDOW) return;

      const otp = String(randomInt(100000, 1000000));
      await repository.createOtp(account.id, digest(otp), OTP_TTL_MINUTES);
      try {
        await fonnteProvider.sendMessage({
          target: account.recovery_whatsapp,
          message: `Kode verifikasi pemulihan password SPP MA Darul Ihya: ${otp}. Berlaku 5 menit. Jangan berikan kode ini kepada siapa pun.`,
        });
      } catch (_error) {
        // Do not leave an OTP usable when Fonnte did not accept the message.
        await repository.invalidateLatestOtp(account.id);
        throw new HttpError(503, 'Pengiriman kode OTP belum berhasil. Silakan coba kembali.');
      }
    },

    async confirmOtp({ username, otp, newPassword }) {
      const account = await repository.findRecoveryAccount(username);
      if (!account) {
        throw new HttpError(400, 'Kode OTP tidak valid atau sudah kedaluwarsa');
      }

      const passwordHash = await hashPassword(newPassword);
      const valid = await repository.verifyAndConsume({
        userId: account.id,
        otpHash: digest(otp),
        newPasswordHash: passwordHash,
      });
      if (!valid) {
        throw new HttpError(400, 'Kode OTP tidak valid atau sudah kedaluwarsa');
      }
    },
  };
}

module.exports = { createPasswordResetService };
