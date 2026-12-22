import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const AWS = require('aws-sdk');

// Transport layer only. Callers decide *whether* to send; this decides *how*.
//
// Amazon SES is used rather than a new dependency because aws-sdk, credentials,
// and a region are already configured for Secrets Manager and S3. When
// SES_FROM_ADDRESS is unset the service falls back to logging the message, so a
// developer without AWS access still sees the full pipeline run.

let cachedClient = null;

export function isConfigured() {
  return Boolean(process.env.SES_FROM_ADDRESS);
}

function getClient() {
  if (!cachedClient) {
    cachedClient = new AWS.SES({
      apiVersion: '2010-12-01',
      region: process.env.SES_REGION || process.env.AWS_REGION,
    });
  }
  return cachedClient;
}

// SES rejects the whole send if any address is malformed, so screen them first.
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidAddress(address) {
  return typeof address === 'string' && address.length <= 320 && EMAIL_PATTERN.test(address);
}

/**
 * Sends one message.
 * Resolves to { messageId, transport } and throws when the provider rejects it,
 * leaving retry and logging decisions to the caller.
 */
export async function sendEmail({ to, subject, html, text }) {
  if (!isValidAddress(to)) {
    throw new Error(`Refusing to send to an invalid address: ${to}`);
  }

  if (!isConfigured()) {
    console.log(
      `[email] SES_FROM_ADDRESS is unset, logging instead of sending.\n`
      + `        to:      ${to}\n`
      + `        subject: ${subject}\n`
      + `        body:    ${text.replace(/\n/g, '\n                 ')}`
    );
    return { messageId: null, transport: 'console' };
  }

  const params = {
    Source: process.env.SES_FROM_ADDRESS,
    Destination: { ToAddresses: [to] },
    Message: {
      Subject: { Charset: 'UTF-8', Data: subject },
      Body: {
        Text: { Charset: 'UTF-8', Data: text },
        Html: { Charset: 'UTF-8', Data: html },
      },
    },
  };

  if (process.env.SES_CONFIGURATION_SET) {
    params.ConfigurationSetName = process.env.SES_CONFIGURATION_SET;
  }
  if (process.env.SES_REPLY_TO_ADDRESS) {
    params.ReplyToAddresses = [process.env.SES_REPLY_TO_ADDRESS];
  }

  const result = await getClient().sendEmail(params).promise();
  return { messageId: result.MessageId ?? null, transport: 'ses' };
}
