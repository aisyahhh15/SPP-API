async function inTransaction(pool, work) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await work(connection);
    await connection.commit();
    return result;
  } catch (error) {
    try {
      await connection.rollback();
    } catch (_rollbackError) {
      // Preserve the original operation error without exposing connection details.
    }
    throw error;
  } finally {
    connection.release();
  }
}

async function inReadTransaction(pool, work) {
  const connection = await pool.getConnection();
  try {
    await connection.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
    await connection.beginTransaction();
    const result = await work(connection);
    await connection.commit();
    return result;
  } catch (error) {
    try {
      await connection.rollback();
    } catch (_rollbackError) {
      // Preserve the original read error without exposing connection details.
    }
    throw error;
  } finally {
    connection.release();
  }
}

module.exports = { inTransaction, inReadTransaction };
