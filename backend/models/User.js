import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { query } = require('../db.cjs');

const User = {
  async findAll() {
    const { rows } = await query('SELECT * FROM "users" limit 100');
    return rows;
  },
  async vincentTestWrite() {
    const { rows } = await query('INSERT INTO foo(foobar) VALUES (321) RETURNING *');
    return rows[0];
  },

  async findByFirebaseUid(firebaseUid) {
    const { rows } = await query('SELECT * FROM users WHERE firebase_uid = $1', [firebaseUid]);
    return rows[0] ?? null;
  },

  async findById(id) {
    const { rows } = await query('SELECT * FROM users WHERE id = $1', [id]);
    return rows[0] ?? null;
  },

  // Creates a row for first-time Google sign-ins; updates last_login_at on subsequent logins.
  // Email is refreshed on every login so a change in the identity provider propagates here,
  // but COALESCE keeps the stored address when the caller cannot supply one.
  async upsertByFirebaseUid({ firebaseUid, userName, userDisplayName, profilePhotoUrl, email, emailVerified }) {
    const { rows } = await query(
      `INSERT INTO users (firebase_uid, user_name, user_display_name, profile_photo_url, email, email_verified)
       VALUES ($1, $2, $3, $4, $5, COALESCE($6::boolean, FALSE))
       ON CONFLICT (firebase_uid) DO UPDATE
         SET last_login_at = now(),
             email = COALESCE(EXCLUDED.email, users.email),
             email_verified = COALESCE($6::boolean, users.email_verified)
       RETURNING *`,
      [firebaseUid, userName, userDisplayName ?? null, profilePhotoUrl ?? null, email ?? null, emailVerified ?? null]
    );
    return rows[0];
  },

  // COALESCE leaves a column untouched when the caller omits that field
  async updateProfileByFirebaseUid({ firebaseUid, userName, userDisplayName, bio }) {
    const { rows } = await query(
      `UPDATE users
          SET user_name = COALESCE($2, user_name),
              user_display_name = COALESCE($3, user_display_name),
              bio = COALESCE($4, bio),
              updated_at = now()
        WHERE firebase_uid = $1
        RETURNING *`,
      [firebaseUid, userName ?? null, userDisplayName ?? null, bio ?? null]
    );
    return rows[0] ?? null;
  },
};

export default User; 
