import dotenv from 'dotenv';

dotenv.config();

export const VALID_NAME_DISPLAY_MODES = ['nickname', 'username', 'both', 'linked'];

export const DEFAULT_CONFIG = {
  tiktokUsernames: ['creator_live'],
  tiktokUsername: 'creator_live',
  discordChannelId: '',
  creatorChannels: {}, // Map<lowercaseUsername, numericDiscordChannelId>
  nameDisplayMode: 'both',
  discordPingContent: '🎉 {displayName} just leveled up the team!',
  embedTitle: 'Team Level Up! {displayName} reached Level {level}',
  embedDescription:
    "{displayName} upgraded their Team Membership from **Level {oldLevel}** to **Level {level}** on **{streamer}**'s live stream!\n\nWatch live: {streamUrl}",
  embedColor: '#FE2C55',
  embedAuthorName: 'TikTok Live · @{streamer}',
  embedFooterText: 'Team Membership Alert · {streamer}',
  embedShowThumbnail: true,
  embedShowTimestamp: true,
  embedShowFields: true,
  embedFieldLevelLabel: 'Team Level',
  embedFieldLevelValue: 'Level {oldLevel} → **Level {level}**',
  embedFieldViewerLabel: 'Member',
  embedFieldViewerValue: '{displayName}',
  embedFieldStreamLabel: 'Live Stream',
  embedFieldStreamValue: '[Watch @{streamer} Live]({streamUrl})',
  embedBannerUrl: '',
  minNotifyLevel: 1,
  dedupTtlSeconds: 30,
  reconnectIntervalMs: 15000,
  debugEvents: false,
};

function parseBool(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (['true', '1', 'yes', 'on'].includes(normalized)) return true;
  if (['false', '0', 'no', 'off'].includes(normalized)) return false;
  return fallback;
}

function parseIntSafe(value, fallback, min = 0, max = 3600000) {
  if (value === undefined || value === null || value === '') return fallback;
  const parsed = Number.parseInt(String(value), 10);
  if (Number.isNaN(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

export function normalizeHexColor(value, fallback = '#FE2C55') {
  if (!value || typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  const match = trimmed.match(/^#?([0-9a-fA-F]{6})$/);
  return match ? `#${match[1].toUpperCase()}` : fallback;
}

export function normalizeDiscordChannelId(raw) {
  if (!raw || typeof raw !== 'string') return '';
  return raw.replace(/[^\d]/g, '').slice(0, 22);
}

export function isValidDiscordChannelId(id) {
  return /^\d{16,22}$/.test(String(id || '').trim());
}

export function normalizeTikTokUsername(raw) {
  if (!raw || typeof raw !== 'string') return '';
  return raw
    .trim()
    .replace(/^@+/, '')
    .replace(/^https?:\/\/(www\.)?tiktok\.com\/@/i, '')
    .split(/[/?#]/)[0]
    .trim();
}

/**
 * Parses creator entries that may be plain handles ("creator_one") OR
 * inline channel mappings ("creator_one:123456789012345678" / "creator_one=123456789012345678").
 */
export function parseTikTokUserEntries(input) {
  const rawItems = Array.isArray(input)
    ? input
    : typeof input === 'string'
      ? input.split(/[\n,;]+/)
      : [];

  const seen = new Set();
  const usernames = [];
  const inlineChannels = {};

  for (const item of rawItems) {
    const trimmed = String(item || '').trim();
    if (!trimmed) continue;

    // Support optional inline `:channelId` or `=channelId` while avoiding breaking https:// URLs
    let handlePart = trimmed;
    let channelPart = '';
    const inlineMatch = trimmed.match(/^(.+?)\s*[:=]\s*(\d{16,22})$/);
    if (inlineMatch) {
      handlePart = inlineMatch[1];
      channelPart = inlineMatch[2];
    }

    const cleaned = normalizeTikTokUsername(handlePart);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();

    if (channelPart) {
      inlineChannels[key] = normalizeDiscordChannelId(channelPart);
    }

    if (seen.has(key)) continue;
    seen.add(key);
    usernames.push(cleaned);
    if (usernames.length >= 25) break;
  }

  return { usernames, inlineChannels };
}

export function parseTikTokUsernames(input) {
  return parseTikTokUserEntries(input).usernames;
}

/**
 * Parses DISCORD_CHANNEL_OVERRIDES (e.g., "creator_one=111...,creator_two=222..." or JSON object).
 */
export function parseCreatorChannelOverrides(input) {
  const map = {};
  if (!input) return map;

  if (typeof input === 'object' && !Array.isArray(input)) {
    for (const [rawUser, rawChannel] of Object.entries(input)) {
      const user = normalizeTikTokUsername(String(rawUser || '')).toLowerCase();
      const channel = normalizeDiscordChannelId(String(rawChannel || ''));
      if (user && channel) {
        map[user] = channel;
      }
    }
    return map;
  }

  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) return map;

    if (trimmed.startsWith('{')) {
      try {
        const parsed = JSON.parse(trimmed);
        return parseCreatorChannelOverrides(parsed);
      } catch {
        // Fall through to key=value parser
      }
    }

    for (const part of trimmed.split(/[\n,;]+/)) {
      const match = part.trim().match(/^(.+?)\s*[:=]\s*(\d{1,22})$/);
      if (!match) continue;
      const user = normalizeTikTokUsername(match[1]).toLowerCase();
      const channel = normalizeDiscordChannelId(match[2]);
      if (user && channel) {
        map[user] = channel;
      }
    }
  }

  return map;
}

/**
 * Resolves the target Discord Channel ID for a specific TikTok creator,
 * falling back to the global default DISCORD_CHANNEL_ID if no override is set.
 */
export function resolveChannelIdForStreamer(config, streamer) {
  const key = normalizeTikTokUsername(streamer || '').toLowerCase();
  const overrides = config?.creatorChannels || {};
  if (key && overrides[key]) {
    return normalizeDiscordChannelId(overrides[key]);
  }
  return normalizeDiscordChannelId(config?.discordChannelId || '');
}

/**
 * Returns all unique configured target Discord Channel IDs across all monitored creators.
 */
export function getAllTargetChannelIds(config) {
  const ids = new Set();
  const users =
    Array.isArray(config.tiktokUsernames) && config.tiktokUsernames.length > 0
      ? config.tiktokUsernames
      : [config.tiktokUsername].filter(Boolean);

  for (const user of users) {
    const resolved = resolveChannelIdForStreamer(config, user);
    if (resolved) ids.add(resolved);
  }
  if (ids.size === 0 && config.discordChannelId) {
    ids.add(normalizeDiscordChannelId(config.discordChannelId));
  }
  return Array.from(ids);
}

export function normalizeHttpUrl(raw) {
  if (!raw || typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

export function loadConfigFromEnv(env = process.env) {
  const mode = (env.NAME_DISPLAY_MODE || DEFAULT_CONFIG.nameDisplayMode).trim().toLowerCase();
  const nameDisplayMode = VALID_NAME_DISPLAY_MODES.includes(mode)
    ? mode
    : DEFAULT_CONFIG.nameDisplayMode;

  const rawList = env.TIKTOK_USERNAMES || env.TIKTOK_USERNAME || '';
  const { usernames: rawUsers, inlineChannels } = parseTikTokUserEntries(rawList);
  const parsedUsers = rawUsers.filter((u) => u.toLowerCase() !== 'your_tiktok_username_here');
  const tiktokUsernames =
    parsedUsers.length > 0 ? parsedUsers : [...DEFAULT_CONFIG.tiktokUsernames];

  const explicitOverrides = parseCreatorChannelOverrides(env.DISCORD_CHANNEL_OVERRIDES || '');
  const creatorChannels = {
    ...inlineChannels,
    ...explicitOverrides,
  };

  return {
    tiktokUsernames,
    tiktokUsername: tiktokUsernames[0],
    hasConfiguredTiktokUsername: parsedUsers.length > 0,
    discordBotToken: (env.DISCORD_BOT_TOKEN || '').trim(),
    discordChannelId: normalizeDiscordChannelId(env.DISCORD_CHANNEL_ID || ''),
    creatorChannels,
    tiktokSignApiKey: (env.TIKTOK_SIGN_API_KEY || '').trim(),
    nameDisplayMode,
    discordPingContent:
      env.DISCORD_PING_CONTENT !== undefined
        ? env.DISCORD_PING_CONTENT
        : DEFAULT_CONFIG.discordPingContent,
    embedTitle: env.EMBED_TITLE || DEFAULT_CONFIG.embedTitle,
    embedDescription: (env.EMBED_DESCRIPTION || DEFAULT_CONFIG.embedDescription).replace(/\\n/g, '\n'),
    embedColor: normalizeHexColor(env.EMBED_COLOR, DEFAULT_CONFIG.embedColor),
    embedAuthorName:
      env.EMBED_AUTHOR_NAME !== undefined ? env.EMBED_AUTHOR_NAME : DEFAULT_CONFIG.embedAuthorName,
    embedFooterText:
      env.EMBED_FOOTER_TEXT !== undefined ? env.EMBED_FOOTER_TEXT : DEFAULT_CONFIG.embedFooterText,
    embedShowThumbnail: parseBool(env.EMBED_SHOW_THUMBNAIL, DEFAULT_CONFIG.embedShowThumbnail),
    embedShowTimestamp: parseBool(env.EMBED_SHOW_TIMESTAMP, DEFAULT_CONFIG.embedShowTimestamp),
    embedShowFields: parseBool(env.EMBED_SHOW_FIELDS, DEFAULT_CONFIG.embedShowFields),
    embedFieldLevelLabel: env.EMBED_FIELD_LEVEL_LABEL || DEFAULT_CONFIG.embedFieldLevelLabel,
    embedFieldLevelValue: env.EMBED_FIELD_LEVEL_VALUE || DEFAULT_CONFIG.embedFieldLevelValue,
    embedFieldViewerLabel: env.EMBED_FIELD_VIEWER_LABEL || DEFAULT_CONFIG.embedFieldViewerLabel,
    embedFieldViewerValue: env.EMBED_FIELD_VIEWER_VALUE || DEFAULT_CONFIG.embedFieldViewerValue,
    embedFieldStreamLabel: env.EMBED_FIELD_STREAM_LABEL || DEFAULT_CONFIG.embedFieldStreamLabel,
    embedFieldStreamValue: env.EMBED_FIELD_STREAM_VALUE || DEFAULT_CONFIG.embedFieldStreamValue,
    embedBannerUrl: normalizeHttpUrl(env.EMBED_BANNER_URL || ''),
    minNotifyLevel: parseIntSafe(env.MIN_NOTIFY_LEVEL, DEFAULT_CONFIG.minNotifyLevel, 1, 100),
    dedupTtlSeconds: parseIntSafe(env.DEDUP_TTL_SECONDS, DEFAULT_CONFIG.dedupTtlSeconds, 5, 600),
    reconnectIntervalMs: parseIntSafe(
      env.RECONNECT_INTERVAL_MS,
      DEFAULT_CONFIG.reconnectIntervalMs,
      3000,
      300000
    ),
    debugEvents: parseBool(env.DEBUG_EVENTS, DEFAULT_CONFIG.debugEvents),
  };
}

/**
 * Validates runtime configuration and returns human-readable errors.
 * Every monitored creator must resolve to a valid Discord Channel ID (either via its dedicated
 * override or via the default DISCORD_CHANNEL_ID).
 */
export function validateRuntimeConfig(
  config,
  { requireTikTok = true, requireDiscord = true, targetStreamer = null } = {}
) {
  const errors = [];

  const users = parseTikTokUsernames(
    config.tiktokUsernames && config.tiktokUsernames.length > 0
      ? config.tiktokUsernames
      : config.tiktokUsername
  ).filter((u) => u.toLowerCase() !== 'your_tiktok_username_here');

  if (requireTikTok && users.length === 0) {
    errors.push(
      'Missing TIKTOK_USERNAMES: Provide one or more comma-separated TikTok creator handles (without the @ symbol).'
    );
  }

  if (requireDiscord) {
    if (!config.discordBotToken || config.discordBotToken.includes('YOUR_DISCORD_BOT_TOKEN')) {
      errors.push(
        'Missing DISCORD_BOT_TOKEN: Add your Discord Bot token in .env (or Secrets panel) from the Discord Developer Portal.'
      );
    }

    if (targetStreamer) {
      const resolvedId = resolveChannelIdForStreamer(config, targetStreamer);
      if (!isValidDiscordChannelId(resolvedId)) {
        errors.push(
          `Invalid or missing Discord Channel ID for @${targetStreamer}: Set a dedicated channel for @${targetStreamer} or a valid default DISCORD_CHANNEL_ID.`
        );
      }
    } else if (users.length > 0) {
      const missingCreators = users.filter(
        (u) => !isValidDiscordChannelId(resolveChannelIdForStreamer(config, u))
      );
      if (missingCreators.length > 0) {
        errors.push(
          `Missing or invalid Discord Channel ID for: ${missingCreators.map((u) => `@${u}`).join(', ')}. Set a default DISCORD_CHANNEL_ID or assign a valid 16–22 digit Channel ID per creator.`
        );
      }
    } else if (!isValidDiscordChannelId(config.discordChannelId)) {
      errors.push(
        'Invalid or missing DISCORD_CHANNEL_ID: Right-click your target Discord channel with Developer Mode enabled and copy its numeric Channel ID.'
      );
    }
  }

  if (!VALID_NAME_DISPLAY_MODES.includes(config.nameDisplayMode)) {
    errors.push(
      `Invalid NAME_DISPLAY_MODE "${config.nameDisplayMode}": Must be one of ${VALID_NAME_DISPLAY_MODES.join(', ')}.`
    );
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Produces a safe public view of the config (never exposing secret tokens).
 */
export function sanitizePublicConfig(config) {
  const { discordBotToken, tiktokSignApiKey, ...safe } = config;
  return {
    ...safe,
    hasDiscordToken: Boolean(
      discordBotToken && !discordBotToken.includes('YOUR_DISCORD_BOT_TOKEN')
    ),
    hasSignApiKey: Boolean(tiktokSignApiKey),
  };
}

/**
 * Merges incoming client config updates safely (never accepts/mutates secrets from browser).
 */
export function mergeConfigPatch(current, patch) {
  if (!patch || typeof patch !== 'object') return current;
  const next = {
    ...current,
    creatorChannels: { ...(current.creatorChannels || {}) },
  };

  if (Array.isArray(patch.tiktokUsernames) || typeof patch.tiktokUsernames === 'string') {
    const { usernames, inlineChannels } = parseTikTokUserEntries(patch.tiktokUsernames);
    if (usernames.length > 0) {
      next.tiktokUsernames = usernames;
      next.tiktokUsername = usernames[0];
      next.hasConfiguredTiktokUsername = true;
      Object.assign(next.creatorChannels, inlineChannels);
    }
  } else if (typeof patch.tiktokUsername === 'string') {
    const { usernames, inlineChannels } = parseTikTokUserEntries(patch.tiktokUsername);
    if (usernames.length > 0) {
      next.tiktokUsernames = usernames;
      next.tiktokUsername = usernames[0];
      next.hasConfiguredTiktokUsername = true;
      Object.assign(next.creatorChannels, inlineChannels);
    }
  }

  if (patch.creatorChannels && typeof patch.creatorChannels === 'object') {
    const cleanedOverrides = {};
    const activeKeys = new Set(next.tiktokUsernames.map((u) => u.toLowerCase()));
    for (const [rawUser, rawChannel] of Object.entries(patch.creatorChannels)) {
      const key = normalizeTikTokUsername(rawUser).toLowerCase();
      const channelId = normalizeDiscordChannelId(String(rawChannel || ''));
      if (key && channelId && (activeKeys.size === 0 || activeKeys.has(key))) {
        cleanedOverrides[key] = channelId;
      }
    }
    next.creatorChannels = cleanedOverrides;
  } else {
    // Prune orphaned channel overrides when creators are removed
    const activeKeys = new Set(next.tiktokUsernames.map((u) => u.toLowerCase()));
    for (const key of Object.keys(next.creatorChannels)) {
      if (!activeKeys.has(key)) {
        delete next.creatorChannels[key];
      }
    }
  }

  if (typeof patch.discordChannelId === 'string') {
    next.discordChannelId = normalizeDiscordChannelId(patch.discordChannelId);
  }
  if (typeof patch.nameDisplayMode === 'string' && VALID_NAME_DISPLAY_MODES.includes(patch.nameDisplayMode)) {
    next.nameDisplayMode = patch.nameDisplayMode;
  }
  if (typeof patch.discordPingContent === 'string') {
    next.discordPingContent = patch.discordPingContent.slice(0, 1000);
  }
  if (typeof patch.embedTitle === 'string') {
    next.embedTitle = patch.embedTitle.slice(0, 256);
  }
  if (typeof patch.embedDescription === 'string') {
    next.embedDescription = patch.embedDescription.slice(0, 2000);
  }
  if (typeof patch.embedColor === 'string') {
    next.embedColor = normalizeHexColor(patch.embedColor, next.embedColor);
  }
  if (typeof patch.embedAuthorName === 'string') {
    next.embedAuthorName = patch.embedAuthorName.slice(0, 256);
  }
  if (typeof patch.embedFooterText === 'string') {
    next.embedFooterText = patch.embedFooterText.slice(0, 512);
  }
  if (typeof patch.embedShowThumbnail === 'boolean') {
    next.embedShowThumbnail = patch.embedShowThumbnail;
  }
  if (typeof patch.embedShowTimestamp === 'boolean') {
    next.embedShowTimestamp = patch.embedShowTimestamp;
  }
  if (typeof patch.embedShowFields === 'boolean') {
    next.embedShowFields = patch.embedShowFields;
  }
  if (typeof patch.embedFieldLevelLabel === 'string') {
    next.embedFieldLevelLabel = patch.embedFieldLevelLabel.slice(0, 128);
  }
  if (typeof patch.embedFieldLevelValue === 'string') {
    next.embedFieldLevelValue = patch.embedFieldLevelValue.slice(0, 512);
  }
  if (typeof patch.embedFieldViewerLabel === 'string') {
    next.embedFieldViewerLabel = patch.embedFieldViewerLabel.slice(0, 128);
  }
  if (typeof patch.embedFieldViewerValue === 'string') {
    next.embedFieldViewerValue = patch.embedFieldViewerValue.slice(0, 512);
  }
  if (typeof patch.embedFieldStreamLabel === 'string') {
    next.embedFieldStreamLabel = patch.embedFieldStreamLabel.slice(0, 128);
  }
  if (typeof patch.embedFieldStreamValue === 'string') {
    next.embedFieldStreamValue = patch.embedFieldStreamValue.slice(0, 512);
  }
  if (typeof patch.embedBannerUrl === 'string') {
    next.embedBannerUrl = patch.embedBannerUrl.trim() ? normalizeHttpUrl(patch.embedBannerUrl) : '';
  }
  if (patch.minNotifyLevel !== undefined) {
    next.minNotifyLevel = parseIntSafe(patch.minNotifyLevel, next.minNotifyLevel, 1, 100);
  }
  if (patch.dedupTtlSeconds !== undefined) {
    next.dedupTtlSeconds = parseIntSafe(patch.dedupTtlSeconds, next.dedupTtlSeconds, 5, 600);
  }
  if (patch.reconnectIntervalMs !== undefined) {
    next.reconnectIntervalMs = parseIntSafe(patch.reconnectIntervalMs, next.reconnectIntervalMs, 3000, 300000);
  }
  if (typeof patch.debugEvents === 'boolean') {
    next.debugEvents = patch.debugEvents;
  }

  return next;
}

function escapeEnvValue(val) {
  const str = String(val ?? '').replace(/\r?\n/g, '\\n').replace(/"/g, '\\"');
  return `"${str}"`;
}

/**
 * Generates a ready-to-save .env file from the current sanitized settings.
 * Secret credentials always remain safe placeholder strings.
 */
export function generateEnvFileContent(config) {
  const usernames =
    Array.isArray(config.tiktokUsernames) && config.tiktokUsernames.length > 0
      ? config.tiktokUsernames
      : [config.tiktokUsername || 'creator_one'];

  const overridePairs = usernames
    .map((u) => {
      const ch = config.creatorChannels?.[u.toLowerCase()];
      return ch ? `${u}=${ch}` : null;
    })
    .filter(Boolean)
    .join(',');

  return `# ==============================================================================
# TikTok Live Team Level-Up Discord Bot — Configuration (.env)
# ==============================================================================

# --- Core Connection Settings ---
# Comma-separated list of TikTok creator handles to monitor simultaneously (without @)
# You can also attach channels inline as "creator_one:111...,creator_two:222..."
TIKTOK_USERNAMES=${escapeEnvValue(usernames.join(','))}

# Discord Bot Token from https://discord.com/developers/applications
# NEVER share this token or commit your .env file to Git!
DISCORD_BOT_TOKEN="YOUR_DISCORD_BOT_TOKEN_HERE"

# Default Discord Channel ID (used for any creator without a dedicated channel override)
DISCORD_CHANNEL_ID=${escapeEnvValue(config.discordChannelId || '123456789012345678')}

# Optional: Route specific creators to separate Discord channels (format: "creator1=CHANNEL_ID,creator2=CHANNEL_ID")
# Leave blank ("") to post all creators to DISCORD_CHANNEL_ID.
DISCORD_CHANNEL_OVERRIDES=${escapeEnvValue(overridePairs)}

# Optional: EulerStream Sign API Key for high-concurrency or multi-stream monitoring
TIKTOK_SIGN_API_KEY=""

# --- Viewer Name & Ping Customization ---
# Options: nickname | username | both | linked
#   nickname -> Fancy Frog (falls back to @username if empty)
#   username -> @fancyfrog99
#   both     -> Fancy Frog (@fancyfrog99) (or just Fancy Frog if identical)
#   linked   -> [Fancy Frog (@fancyfrog99)](https://www.tiktok.com/@fancyfrog99)
NAME_DISPLAY_MODE=${escapeEnvValue(config.nameDisplayMode)}

# Optional plain-text message sent ABOVE the embed (triggers Discord pings like @here or <@&ROLE_ID>).
# Leave blank ("") to post only the embed without a ping line.
DISCORD_PING_CONTENT=${escapeEnvValue(config.discordPingContent)}

# --- Discord Embed Customization ---
# Available placeholders:
# {displayName}, {nickname}, {username}, {handle}, {level}, {oldLevel}, {streamer}, {streamUrl}, {profileUrl}
EMBED_TITLE=${escapeEnvValue(config.embedTitle)}
EMBED_DESCRIPTION=${escapeEnvValue(config.embedDescription)}
EMBED_COLOR=${escapeEnvValue(config.embedColor)}
EMBED_AUTHOR_NAME=${escapeEnvValue(config.embedAuthorName)}
EMBED_FOOTER_TEXT=${escapeEnvValue(config.embedFooterText)}
EMBED_SHOW_THUMBNAIL=${config.embedShowThumbnail ? 'true' : 'false'}
EMBED_SHOW_TIMESTAMP=${config.embedShowTimestamp ? 'true' : 'false'}
EMBED_SHOW_FIELDS=${config.embedShowFields ? 'true' : 'false'}

# Custom Embed Fields (used when EMBED_SHOW_FIELDS=true)
EMBED_FIELD_LEVEL_LABEL=${escapeEnvValue(config.embedFieldLevelLabel)}
EMBED_FIELD_LEVEL_VALUE=${escapeEnvValue(config.embedFieldLevelValue)}
EMBED_FIELD_VIEWER_LABEL=${escapeEnvValue(config.embedFieldViewerLabel)}
EMBED_FIELD_VIEWER_VALUE=${escapeEnvValue(config.embedFieldViewerValue)}
EMBED_FIELD_STREAM_LABEL=${escapeEnvValue(config.embedFieldStreamLabel)}
EMBED_FIELD_STREAM_VALUE=${escapeEnvValue(config.embedFieldStreamValue)}

# Optional large banner image URL at the bottom of the embed (leave blank for none)
EMBED_BANNER_URL=${escapeEnvValue(config.embedBannerUrl || '')}

# --- Detection, Anti-Spam & Debugging ---
# Minimum Team Level required to post an alert (e.g., 1 = all level-ups, 5 = level 5+)
MIN_NOTIFY_LEVEL=${config.minNotifyLevel}

# Deduplication TTL window in seconds (prevents duplicate alerts per streamer + userId + newLevel)
DEDUP_TTL_SECONDS=${config.dedupTtlSeconds}

# Auto-reconnect delay in milliseconds when a stream is offline or disconnected
RECONNECT_INTERVAL_MS=${config.reconnectIntervalMs}

# Set to true to log raw member/social/barrage displayTypes to console for live calibration
DEBUG_EVENTS=${config.debugEvents ? 'true' : 'false'}
`;
}
