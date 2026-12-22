// Single source of truth for notification channels and types.
//
// The database stores SCREAMING_SNAKE enum values while the settings UI works in
// camelCase keys, so every translation between the two goes through this module.

export const CHANNELS = {
  email: 'EMAIL',
  phone: 'PHONE',
};

export const TYPES = {
  newMessage: 'NEW_MESSAGE',
  newRequest: 'NEW_REQUEST',
  bookingReminder: 'BOOKING_REMINDER',
};

export const CHANNEL_KEYS = Object.keys(CHANNELS);
export const TYPE_KEYS = Object.keys(TYPES);

const CHANNEL_KEY_BY_VALUE = Object.fromEntries(Object.entries(CHANNELS).map(([key, value]) => [value, key]));
const TYPE_KEY_BY_VALUE = Object.fromEntries(Object.entries(TYPES).map(([key, value]) => [value, key]));

export function channelKeyOf(value) {
  return CHANNEL_KEY_BY_VALUE[value] ?? null;
}

export function typeKeyOf(value) {
  return TYPE_KEY_BY_VALUE[value] ?? null;
}

// New accounts opt in to everything, which matches the toggles the settings tab
// renders before it has loaded anything from the server.
export function defaultPreferences() {
  const preferences = {};
  for (const channelKey of CHANNEL_KEYS) {
    preferences[channelKey] = {};
    for (const typeKey of TYPE_KEYS) {
      preferences[channelKey][typeKey] = true;
    }
  }
  return preferences;
}

// Turns stored rows into the nested shape the API and the UI both speak,
// leaving defaults in place for any toggle the user has never touched.
export function toPreferenceTree(rows) {
  const preferences = defaultPreferences();
  for (const row of rows) {
    const channelKey = channelKeyOf(row.channel);
    const typeKey = typeKeyOf(row.type);
    if (channelKey && typeKey) {
      preferences[channelKey][typeKey] = row.enabled;
    }
  }
  return preferences;
}

/**
 * Validates an incoming preference patch and flattens it for storage.
 * Returns { entries } on success or { error } describing the first problem.
 */
export function parsePreferencePatch(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'A preferences object is required.' };
  }

  const entries = [];
  for (const [channelKey, toggles] of Object.entries(body)) {
    if (!(channelKey in CHANNELS)) {
      return { error: `Unknown notification channel "${channelKey}".` };
    }
    if (!toggles || typeof toggles !== 'object' || Array.isArray(toggles)) {
      return { error: `Channel "${channelKey}" must map notification types to true or false.` };
    }

    for (const [typeKey, enabled] of Object.entries(toggles)) {
      if (!(typeKey in TYPES)) {
        return { error: `Unknown notification type "${typeKey}".` };
      }
      if (typeof enabled !== 'boolean') {
        return { error: `"${channelKey}.${typeKey}" must be true or false.` };
      }
      entries.push({ channel: CHANNELS[channelKey], type: TYPES[typeKey], enabled });
    }
  }

  if (entries.length === 0) {
    return { error: 'No preferences were provided.' };
  }
  return { entries };
}
