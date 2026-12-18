function createHealthService(repository) {
  return {
    async getReadiness() {
      await repository.checkDatabase();
      return { service: 'spp-api', database: 'ok' };
    },
  };
}

module.exports = { createHealthService };
