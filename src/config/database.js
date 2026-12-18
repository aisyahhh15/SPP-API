const mysql = require('mysql2/promise');

function createDatabasePool(config) {
  return mysql.createPool({
    host: config.host,
    port: config.port,
    user: config.user,
    password: config.password,
    database: config.database,
    waitForConnections: true,
    connectionLimit: config.connectionLimit,
    queueLimit: config.connectionLimit * 2,
    enableKeepAlive: true,
    charset: 'utf8mb4',
    dateStrings: true,
  });
}

module.exports = { createDatabasePool };
