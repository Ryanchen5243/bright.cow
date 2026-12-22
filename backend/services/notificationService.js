import User from '../models/User.js';
import NotificationPreference from '../models/NotificationPreference.js';
import EmailNotificationLog from '../models/EmailNotificationLog.js';
import { renderEmail } from './emailTemplates.js';
import { sendEmail, isValidAddress } from './emailService.js';
import { CHANNELS, TYPES } from '../lib/notifications.js';

// The one place that decides whether a given user should receive a given email.
//
// Every caller goes through sendEmailNotification, so the preference check, the
// missing-address check, and the duplicate guard cannot be forgotten at a call
// site. Nothing here throws: notifications are a side effect of some other
// action, and a bounced email must never fail the request that triggered it.

const SKIP = (reason) => ({ status: 'skipped', reason });

// Whether an unverified address blocks delivery. Exported so the settings API
// can warn about an unverified address only when it would actually stop the
// email, instead of crying wolf on a server that does not enforce it.
export function isVerifiedAddressRequired() {
  return process.env.EMAIL_REQUIRE_VERIFIED_ADDRESS === 'true';
}

async function resolveUser({ user, userId, firebaseUid }) {
  if (user) return user;
  if (userId) return User.findById(userId);
  if (firebaseUid) return User.findByFirebaseUid(firebaseUid);
  return null;
}

export async function sendEmailNotification({ user, userId, firebaseUid, type, data = {}, dedupeKey = null }) {
  if (!Object.values(TYPES).includes(type)) {
    return SKIP(`unknown-notification-type:${type}`);
  }

  let recipient;
  let logId = null;

  try {
    const target = await resolveUser({ user, userId, firebaseUid });
    if (!target) return SKIP('user-not-found');

    recipient = target.email;
    if (!isValidAddress(recipient)) return SKIP('no-email-address');

    // Opt-in guard against mailing an address the user has not proven they own.
    // Off by default so local development works; turn it on in production.
    if (isVerifiedAddressRequired() && target.email_verified !== true) {
      return SKIP('email-not-verified');
    }

    const enabled = await NotificationPreference.isEnabled(target.id, CHANNELS.email, type);
    if (!enabled) return SKIP('disabled-by-user');

    const { subject, html, text } = renderEmail(type, data);

    // Claiming before sending means a crash mid-send leaves a PENDING row rather
    // than silently re-sending on the next attempt.
    const claim = await EmailNotificationLog.claim({
      userId: target.id,
      type,
      recipient,
      subject,
      dedupeKey,
    });
    if (!claim) return SKIP('duplicate');
    logId = claim.id;

    const { messageId } = await sendEmail({ to: recipient, subject, html, text });
    await EmailNotificationLog.markSent(logId, messageId);
    return { status: 'sent', messageId };
  } catch (error) {
    console.error(`[notifications] ${type} to ${recipient ?? 'unknown'} failed:`, error);
    if (logId) {
      await EmailNotificationLog.markFailed(logId, error.message).catch((logError) => {
        console.error('[notifications] could not record the failure:', logError);
      });
    }
    return { status: 'failed', reason: error.message };
  }
}

// Thin wrappers that name the event and pin down the dedupe key, so call sites
// stay readable and two callers cannot disagree about how a key is built.

export function notifyNewMessage({ recipientUserId, messageId, senderName, messagePreview }) {
  return sendEmailNotification({
    userId: recipientUserId,
    type: TYPES.newMessage,
    data: { senderName, messagePreview },
    dedupeKey: messageId ? `new-message:${messageId}` : null,
  });
}

export function notifyNewRequest({ creatorUserId, bookingId, clientName, serviceName, bookingDate, bookingTime }) {
  return sendEmailNotification({
    userId: creatorUserId,
    type: TYPES.newRequest,
    data: { clientName, serviceName, bookingDate, bookingTime },
    dedupeKey: bookingId ? `new-request:${bookingId}` : null,
  });
}

// reminderSlot distinguishes the 24-hour email from the 1-hour one for the same
// booking; without it the second reminder would look like a duplicate.
export function notifyBookingReminder({ userId, bookingId, reminderSlot, serviceName, counterpartName, bookingDate, bookingTime, minutesUntilStart }) {
  return sendEmailNotification({
    userId,
    type: TYPES.bookingReminder,
    data: { serviceName, counterpartName, bookingDate, bookingTime, minutesUntilStart },
    dedupeKey: bookingId ? `booking-reminder:${bookingId}:${reminderSlot ?? 'default'}:${userId}` : null,
  });
}
