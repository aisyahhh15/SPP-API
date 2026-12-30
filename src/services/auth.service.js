const { dummyPasswordHash, verifyPassword } = require('../utils/passwords');
const { signAccessToken, verifyAccessToken } = require('../utils/tokens');
const { HttpError } = require('../utils/http-error');

function publicUser(user) {
  return {
    id: Number(user.id),
    username: user.username,
    displayName: user.display_name,
    role: user.role,
  };
}

function createAuthService(usersRepository, jwtConfig) {
  return {
    async login(username, password) {
      const user = await usersRepository.findByUsername(username);
      const hash = user?.password_hash ?? dummyPasswordHash;
      const passwordMatches = await verifyPassword(password, hash);
      if (!user || user.status !== 'Aktif' || !passwordMatches) {
        throw new HttpError(401, 'Username atau password tidak valid');
      }

      return {
        accessToken: signAccessToken(user.id, jwtConfig),
        tokenType: 'Bearer',
        expiresIn: jwtConfig.expiresInSeconds,
        user: publicUser(user),
      };
    },

    async authenticate(token) {
      const { userId } = verifyAccessToken(token, jwtConfig.secret);
      const user = await usersRepository.findActiveById(userId);
      if (!user) throw new HttpError(401, 'Token tidak valid atau sudah kedaluwarsa');
      return publicUser(user);
    },
  };
}

module.exports = { createAuthService };
