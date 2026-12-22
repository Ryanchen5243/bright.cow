// Pure render functions: given event data, return { subject, text, html }.
// No I/O here so templates stay cheap to unit test.

import { TYPES } from '../lib/notifications.js';

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function clientUrl() {
  return (process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/$/, '');
}

// Inline styles and a table shell, because email clients strip <style> blocks
// and have no flexbox support worth relying on.
function layout({ heading, bodyHtml, actionLabel, actionPath }) {
  const action = actionLabel && actionPath
    ? `<tr><td style="padding:8px 32px 32px;">
         <a href="${escapeHtml(clientUrl() + actionPath)}"
            style="display:inline-block;padding:12px 22px;border-radius:12px;background:#9557ed;color:#ffffff;font-weight:600;font-size:14px;text-decoration:none;">
           ${escapeHtml(actionLabel)}
         </a>
       </td></tr>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
  <body style="margin:0;padding:24px;background:#111827;font-family:Inter,Helvetica,Arial,sans-serif;">
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:560px;margin:0 auto;background:#0f172a;border:1px solid rgba(148,63,255,0.16);border-radius:16px;">
      <tr>
        <td style="padding:28px 32px 0;">
          <p style="margin:0;font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#a78bfa;">UWUVIBE</p>
          <h1 style="margin:10px 0 0;font-size:20px;font-weight:600;color:#f8fafc;">${escapeHtml(heading)}</h1>
        </td>
      </tr>
      <tr>
        <td style="padding:14px 32px 0;font-size:14px;line-height:1.6;color:#cbd5e1;">${bodyHtml}</td>
      </tr>
      ${action}
      <tr>
        <td style="padding:0 32px 28px;border-top:1px solid rgba(148,63,255,0.12);">
          <p style="margin:18px 0 0;font-size:12px;line-height:1.6;color:#94a3b8;">
            You are receiving this because email notifications are on for your account.
            <a href="${escapeHtml(clientUrl())}/app?view=settings" style="color:#a78bfa;">Manage your notification settings</a>.
          </p>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

const templates = {
  [TYPES.newMessage]: (data) => {
    const sender = data.senderName ?? 'Someone';
    const heading = `${sender} sent you a message`;
    const preview = data.messagePreview ? `"${data.messagePreview}"` : null;

    return {
      subject: `New message from ${sender}`,
      text: [
        `${sender} sent you a message on UWUVIBE.`,
        preview,
        `Read it here: ${clientUrl()}/app`,
      ].filter(Boolean).join('\n\n'),
      html: layout({
        heading,
        bodyHtml: preview
          ? `<p style="margin:0;">You have a new message waiting for you.</p>
             <p style="margin:14px 0 0;padding:14px 16px;border-radius:12px;background:rgba(124,93,191,0.12);color:#e2e8f0;">${escapeHtml(preview)}</p>`
          : '<p style="margin:0;">You have a new message waiting for you.</p>',
        actionLabel: 'Read message',
        actionPath: '/app',
      }),
    };
  },

  [TYPES.newRequest]: (data) => {
    const client = data.clientName ?? 'A client';
    const service = data.serviceName ?? 'a session';
    const when = data.bookingDate && data.bookingTime
      ? `${data.bookingDate} at ${data.bookingTime}`
      : null;

    return {
      subject: `New booking request from ${client}`,
      text: [
        `${client} requested ${service}.`,
        when ? `Requested time: ${when}` : null,
        `Review the request: ${clientUrl()}/app?view=settings`,
      ].filter(Boolean).join('\n\n'),
      html: layout({
        heading: `${client} sent a booking request`,
        bodyHtml: `<p style="margin:0;">${escapeHtml(client)} requested <strong style="color:#f8fafc;">${escapeHtml(service)}</strong>.</p>`
          + (when ? `<p style="margin:12px 0 0;">Requested time: <strong style="color:#f8fafc;">${escapeHtml(when)}</strong></p>` : ''),
        actionLabel: 'Review request',
        actionPath: '/app?view=settings',
      }),
    };
  },

  [TYPES.bookingReminder]: (data) => {
    const service = data.serviceName ?? 'your session';
    const other = data.counterpartName;
    const when = data.bookingDate && data.bookingTime
      ? `${data.bookingDate} at ${data.bookingTime}`
      : 'soon';
    const lead = data.minutesUntilStart
      ? `in ${data.minutesUntilStart} minutes`
      : null;

    return {
      subject: `Reminder: ${service} ${lead ?? `on ${when}`}`,
      text: [
        `This is a reminder about ${service}.`,
        `When: ${when}`,
        other ? `With: ${other}` : null,
        `Details: ${clientUrl()}/app`,
      ].filter(Boolean).join('\n\n'),
      html: layout({
        heading: `Your session starts ${lead ?? `on ${when}`}`,
        bodyHtml: `<p style="margin:0;">A quick reminder about <strong style="color:#f8fafc;">${escapeHtml(service)}</strong>.</p>`
          + `<p style="margin:12px 0 0;">When: <strong style="color:#f8fafc;">${escapeHtml(when)}</strong></p>`
          + (other ? `<p style="margin:6px 0 0;">With: <strong style="color:#f8fafc;">${escapeHtml(other)}</strong></p>` : ''),
        actionLabel: 'View booking',
        actionPath: '/app',
      }),
    };
  },
};

export function renderEmail(type, data = {}) {
  const template = templates[type];
  if (!template) {
    throw new Error(`No email template registered for notification type "${type}".`);
  }
  return template(data);
}

export const renderableTypes = Object.keys(templates);
