import User from '../models/User.js';
import { getFirebaseEmail, isFirebaseEmailVerified } from '../lib/requestUser.js';

const AuthController = {
  syncUser: async (req, res) => {
    try {
      const { firebaseUid, userName, userDisplayName, profilePhotoUrl } = req.body;
      if (!firebaseUid || !userName) {
        return res.status(400).json({ error: 'firebaseUid and userName are required' });
      }

      // The verified token is authoritative for the address we send mail to.
      // The request body is only a fallback for callers that reach this route
      // without verifyFirebaseToken having populated req.user, and a
      // client-supplied address is never treated as verified.
      const tokenEmail = getFirebaseEmail(req);
      const email = tokenEmail ?? (typeof req.body.email === 'string' ? req.body.email : null);
      const emailVerified = tokenEmail ? isFirebaseEmailVerified(req) : false;

      const user = await User.upsertByFirebaseUid({
        firebaseUid,
        userName,
        userDisplayName: userDisplayName ?? null,
        profilePhotoUrl: profilePhotoUrl ?? null,
        email,
        emailVerified,
      });
      res.json(user);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  },
};

export default AuthController;
