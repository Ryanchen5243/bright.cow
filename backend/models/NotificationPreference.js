import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { query } = require('../db.cjs');

const NotificationPreference = {
  async findByUserId(userId) {
    const { rows } = await query(
      `SELECT channel, type, enabled
         FROM notification_preferences
        WHERE user_id = $1`,
      [userId]
    );
    return rows;
  },

  // Writes every toggle in one statement. The arrays are passed as three
  // parallel columns through unnest so the payload size does not change the SQL.
  async upsertMany(userId, entries) {
    if (entries.length === 0) return [];

    const { rows } = await query(
      `INSERT INTO notification_preferences (user_id, channel, type, enabled)
       SELECT $1,
              patch.channel::notification_channel,
              patch.type::notification_type,
              patch.enabled
         FROM unnest($2::text[], $3::text[], $4::boolean[])
              AS patch(channel, type, enabled)
       ON CONFLICT (user_id, channel, type)
       DO UPDATE SET enabled = EXCLUDED.enabled,
                     updated_at = now()
       RETURNING channel, type, enabled`,
      [
        userId,
        entries.map((entry) => entry.channel),
        entries.map((entry) => entry.type),
        entries.map((entry) => entry.enabled),
      ]
    );
    return rows;
  },

  // Absence of a row means the user never changed the toggle, which is opt-in.
  async isEnabled(userId, channel, type) {
    const { rows } = await query(
      `SELECT enabled
         FROM notification_preferences
        WHERE user_id = $1 AND channel = $2 AND type = $3`,
      [userId, channel, type]
    );
    return rows[0]?.enabled ?? true;
  },
};

export default NotificationPreference;
