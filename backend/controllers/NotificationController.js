import User from '../models/User.js';
import NotificationPreference from '../models/NotificationPreference.js';
import EmailNotificationLog from '../models/EmailNotificationLog.js';
import { sendEmailNotification, isVerifiedAddressRequired } from '../services/notificationService.js';
import { isConfigured as isEmailConfigured } from '../services/emailService.js';
import { getFirebaseUid } from '../lib/requestUser.js';
import { TYPES, toPreferenceTree, parsePreferencePatch } from '../lib/notifications.js';

// Resolves the caller's users row from the verified Firebase token. Returns null
// and answers the request when the caller cannot be identified.
async function requireUser(req, res) {
  const firebaseUid = getFirebaseUid(req);
  if (!firebaseUid) {
    res.status(401).json({ error: 'You must be signed in.' });
    return null;
  }

  const user = await User.findByFirebaseUid(firebaseUid);
  if (!user) {
    res.status(404).json({ error: 'We could not find your account.' });
    return null;
  }
  return user;
}

const NotificationController = {
  getPreferences: async (req, res) => {
    try {
      const user = await requireUser(req, res);
      if (!user) return;

      const rows = await NotificationPreference.findByUserId(user.id);
      res.json({
        preferences: toPreferenceTree(rows),
        email: {
          address: user.email ?? null,
          verified: user.email_verified === true,
          // Paired with `verified` so the client can tell the difference between
          // an unverified address that still gets mail and one that does not.
          verificationRequired: isVerifiedAddressRequired(),
          // Lets the settings tab explain why nothing arrives on a dev machine.
          deliveryConfigured: isEmailConfigured(),
        },
      });
    } catch (err) {
      console.error('Unable to load notification preferences', err);
      res.status(500).json({ error: 'We could not load your notification settings.' });
    }
  },

  updatePreferences: async (req, res) => {
    const { entries, error } = parsePreferencePatch(req.body?.preferences ?? req.body);
    if (error) {
      return res.status(400).json({ error });
    }

    try {
      const user = await requireUser(req, res);
      if (!user) return;

      await NotificationPreference.upsertMany(user.id, entries);
      const rows = await NotificationPreference.findByUserId(user.id);
      res.json({ preferences: toPreferenceTree(rows) });
    } catch (err) {
      console.error('Unable to save notification preferences', err);
      res.status(500).json({ error: 'We could not save your notification settings.' });
    }
  },

  // Sends a real email through the real dispatcher so the whole path, including
  // the preference check, can be exercised before any of the triggering
  // features exist. Deliberately has no dedupe key so it can be repeated.
  sendTestEmail: async (req, res) => {
    const typeKey = req.body?.type ?? 'newMessage';
    const type = TYPES[typeKey];
    if (!type) {
      return res.status(400).json({ error: `Unknown notification type "${typeKey}".` });
    }

    try {
      const user = await requireUser(req, res);
      if (!user) return;

      const displayName = user.user_display_name ?? user.user_name;
      const result = await sendEmailNotification({
        user,
        type,
        data: {
          senderName: 'UWUVIBE',
          messagePreview: 'This is a test of your email notification settings.',
          clientName: displayName,
          counterpartName: displayName,
          serviceName: 'Test session',
          bookingDate: new Date().toISOString().slice(0, 10),
          bookingTime: '3:00 PM',
        },
      });

      res.json(result);
    } catch (err) {
      console.error('Unable to send the test email', err);
      res.status(500).json({ error: 'We could not send the test email.' });
    }
  },

  getEmailLog: async (req, res) => {
    try {
      const user = await requireUser(req, res);
      if (!user) return;

      res.json({ entries: await EmailNotificationLog.recentForUser(user.id) });
    } catch (err) {
      console.error('Unable to load the email notification log', err);
      res.status(500).json({ error: 'We could not load your email history.' });
    }
  },
};

export default NotificationController;
