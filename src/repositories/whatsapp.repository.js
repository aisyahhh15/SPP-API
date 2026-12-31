function createWhatsAppRepository(pool) {
  return {
    async countTemplates() {
      const [rows] = await pool.execute('SELECT COUNT(*) AS total FROM wa_templates');
      return rows[0].total;
    },

    async listTemplates(limit, offset) {
      const [rows] = await pool.execute(
        `SELECT id, name, body, status FROM wa_templates
         ORDER BY name ASC, id ASC LIMIT ? OFFSET ?`,
        [limit, offset],
      );
      return rows;
    },

    async findTemplate(id) {
      const [rows] = await pool.execute(
        'SELECT id, name, body, status FROM wa_templates WHERE id = ? LIMIT 1',
        [id],
      );
      return rows[0] ?? null;
    },

    async insertTemplate(template) {
      const [result] = await pool.execute(
        'INSERT INTO wa_templates (id, name, body, status) VALUES (?, ?, ?, ?)',
        [template.id, template.name, template.body, template.status],
      );
      return result.affectedRows;
    },

    async updateTemplate(id, template) {
      const [result] = await pool.execute(
        'UPDATE wa_templates SET name = ?, body = ?, status = ? WHERE id = ?',
        [template.name, template.body, template.status, id],
      );
      return result.affectedRows;
    },

    async deleteTemplate(id) {
      const [result] = await pool.execute('DELETE FROM wa_templates WHERE id = ?', [id]);
      return result.affectedRows;
    },

    async countMessages() {
      const [rows] = await pool.execute('SELECT COUNT(*) AS total FROM wa_messages');
      return rows[0].total;
    },

    async listMessages(limit, offset) {
      const [rows] = await pool.execute(
        `SELECT m.id, m.template_id AS templateId, wt.name AS templateName,
                m.student_id AS studentId, s.name AS studentName,
                m.recipient, m.body, m.status, m.simulated_at AS simulatedAt,
                m.created_at AS createdAt
         FROM wa_messages AS m
         LEFT JOIN wa_templates AS wt ON wt.id = m.template_id
         LEFT JOIN students AS s ON s.id = m.student_id
         ORDER BY m.created_at DESC, m.id DESC
         LIMIT ? OFFSET ?`,
        [limit, offset],
      );
      return rows;
    },

    async findStudent(id) {
      const [rows] = await pool.execute(
        `SELECT id, name, nis, parent_whatsapp AS parentWhatsapp, status
         FROM students WHERE id = ? LIMIT 1`,
        [id],
      );
      return rows[0] ?? null;
    },

    async findTransaction(id) {
      const [rows] = await pool.execute(
        `SELECT id, invoice_id AS invoiceId, student_id AS studentId,
                amount, transaction_date AS date, status
         FROM transactions WHERE id = ? LIMIT 1`,
        [id],
      );
      return rows[0] ?? null;
    },

    async findInvoice(id) {
      const [rows] = await pool.execute(
        `SELECT i.id, i.student_id AS studentId, i.month, i.year,
                i.school_year AS schoolYear, i.amount,
                COALESCE(p.paid_amount, 0) AS paidAmount,
                CASE WHEN COALESCE(p.paid_amount, 0) >= i.amount
                     THEN 0 ELSE i.amount - COALESCE(p.paid_amount, 0) END AS balance
         FROM invoices AS i
         LEFT JOIN (
           SELECT invoice_id, SUM(amount) AS paid_amount
           FROM transactions WHERE status = ? GROUP BY invoice_id
         ) AS p ON p.invoice_id = i.id
         WHERE i.id = ? LIMIT 1`,
        ['Berhasil', id],
      );
      return rows[0] ?? null;
    },

    async insertSimulationMessage(message) {
      const [result] = await pool.execute(
        `INSERT INTO wa_messages
           (template_id, student_id, recipient, body, status, simulated_at)
         VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`,
        [message.templateId, message.studentId, message.recipient,
          message.body, 'Terkirim (Simulasi)'],
      );
      return result.insertId;
    },

    async insertProviderAttempt(message) {
      const [result] = await pool.execute(
        `INSERT INTO wa_messages
           (template_id, student_id, recipient, body, status, simulated_at)
         VALUES (?, ?, ?, ?, ?, NULL)`,
        [message.templateId, message.studentId, message.recipient,
          message.body, 'Mengirim (Fonnte)'],
      );
      return result.insertId;
    },

    async updateMessageStatus(id, status) {
      await pool.execute('UPDATE wa_messages SET status = ? WHERE id = ?', [status, id]);
    },
  };
}

module.exports = { createWhatsAppRepository };
