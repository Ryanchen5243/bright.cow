import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { query } = require('../db.cjs');

const EmailNotificationLog = {
  /**
   * Claims a dedupe key before any mail is sent.
   *
   * The unique index on dedupe_key is what actually prevents a duplicate, so two
   * workers racing on the same event will both insert and exactly one will win.
   * Returns the claimed row, or null when another attempt already holds the key.
   */
  async claim({ userId, type, recipient, subject, dedupeKey }) {
    const { rows } = await query(
      `INSERT INTO email_notification_log (user_id, type, recipient, subject, status, dedupe_key)
       VALUES ($1, $2, $3, $4, 'PENDING', $5)
       ON CONFLICT (dedupe_key) DO NOTHING
       RETURNING id`,
      [userId ?? null, type, recipient, subject, dedupeKey ?? null]
    );
    return rows[0] ?? null;
  },

  async markSent(id, providerMessageId) {
    await query(
      `UPDATE email_notification_log
          SET status = 'SENT', provider_message_id = $2
        WHERE id = $1`,
      [id, providerMessageId ?? null]
    );
  },

  // Clearing dedupe_key keeps the row for debugging while freeing the key, so a
  // transient provider error can be retried by a later run of the same job.
  async markFailed(id, error) {
    await query(
      `UPDATE email_notification_log
          SET status = 'FAILED', error = $2, dedupe_key = NULL
        WHERE id = $1`,
      [id, error ?? null]
    );
  },

  async recentForUser(userId, limit = 20) {
    const { rows } = await query(
      `SELECT id, type, recipient, subject, status, error, created_at
         FROM email_notification_log
        WHERE user_id = $1
        ORDER BY created_at DESC
        LIMIT $2`,
      [userId, limit]
    );
    return rows;
  },
};

export default EmailNotificationLog;
