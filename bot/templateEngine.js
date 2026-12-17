import { EmbedBuilder } from 'discord.js';
import { normalizeHexColor, normalizeHttpUrl, normalizeTikTokUsername } from './config.js';

/**
 * Escapes characters that could break Markdown link text inside Discord embeds.
 */
function escapeMarkdownLinkLabel(text) {
  return String(text || '').replace(/[\[\]()]/g, '\\$&');
}

/**
 * Resolves the viewer's display name according to NAME_DISPLAY_MODE.
 *
 * Modes:
 * - nickname: Shows only the TikTok display nickname (falls back to @username if empty)
 * - username: Shows only @username
 * - both:     Shows "Nickname (@username)" (or just "Nickname" if both are identical)
 * - linked:   Clickable Markdown link "[Nickname (@username)](https://www.tiktok.com/@username)"
 */
export function resolveDisplayName({ nickname = '', username = '' }, mode = 'both') {
  const cleanUsername = normalizeTikTokUsername(username) || 'unknown_viewer';
  const cleanNickname = String(nickname || '').trim();
  const handle = `@${cleanUsername}`;
  const profileUrl = `https://www.tiktok.com/@${encodeURIComponent(cleanUsername)}`;

  const normalizedMode = String(mode || 'both').trim().toLowerCase();

  if (normalizedMode === 'username') {
    return handle;
  }

  if (normalizedMode === 'nickname') {
    return cleanNickname || handle;
  }

  const isIdentical =
    cleanNickname &&
    cleanNickname.replace(/^@+/, '').toLowerCase() === cleanUsername.toLowerCase();

  const bothLabel = !cleanNickname
    ? handle
    : isIdentical
      ? cleanNickname
      : `${cleanNickname} (${handle})`;

  if (normalizedMode === 'linked') {
    return `[${escapeMarkdownLinkLabel(bothLabel)}](${profileUrl})`;
  }

  // Default: 'both'
  return bothLabel;
}

/**
 * Builds the full placeholder context object for a Team Level-Up event.
 */
export function buildTemplateContext(eventData, config) {
  const username = normalizeTikTokUsername(eventData.username || eventData.uniqueId || 'viewer');
  const nickname = String(eventData.nickname || '').trim() || username;
  const handle = `@${username}`;
  const streamer = normalizeTikTokUsername(eventData.streamer || config.tiktokUsername || 'creator');
  const level = Math.max(1, Number(eventData.level) || 1);
  const oldLevel =
    eventData.oldLevel !== undefined && eventData.oldLevel !== null
      ? Math.max(0, Number(eventData.oldLevel))
      : Math.max(0, level - 1);

  const profileUrl = `https://www.tiktok.com/@${encodeURIComponent(username)}`;
  const streamUrl = `https://www.tiktok.com/@${encodeURIComponent(streamer)}/live`;
  const displayName = resolveDisplayName({ nickname, username }, config.nameDisplayMode);

  // Plain display name variant for fields where Discord does not render Markdown links (e.g. embed title, author, footer)
  const plainDisplayName =
    config.nameDisplayMode === 'linked'
      ? resolveDisplayName({ nickname, username }, 'both')
      : displayName;

  return {
    displayName,
    plainDisplayName,
    nickname,
    username,
    handle,
    level: String(level),
    oldLevel: String(oldLevel),
    streamer,
    streamUrl,
    profileUrl,
  };
}

/**
 * Replaces all supported dynamic placeholders in a template string.
 * Placeholders: {displayName}, {nickname}, {username}, {handle}, {level}, {oldLevel}, {streamer}, {streamUrl}, {profileUrl}
 */
export function formatTemplate(template, data, { plainDisplayName = false } = {}) {
  if (!template || typeof template !== 'string') return '';

  const lookup = {
    displayName: plainDisplayName && data.plainDisplayName ? data.plainDisplayName : data.displayName,
    nickname: data.nickname,
    username: data.username,
    handle: data.handle,
    level: data.level,
    oldLevel: data.oldLevel,
    streamer: data.streamer,
    streamUrl: data.streamUrl,
    profileUrl: data.profileUrl,
  };

  return template.replace(/\{(displayName|nickname|username|handle|level|oldLevel|streamer|streamUrl|profileUrl)\}/g, (match, key) => {
    return lookup[key] !== undefined ? String(lookup[key]) : match;
  });
}

function clamp(str, maxLen) {
  if (!str) return '';
  return str.length > maxLen ? `${str.slice(0, maxLen - 1)}…` : str;
}

/**
 * Builds a structured Discord message payload (plain content + embed descriptor)
 * used by both discord.js EmbedBuilder and the live Studio preview.
 */
export function buildDiscordMessagePayload(eventData, config) {
  const ctx = buildTemplateContext(eventData, config);

  // Content outside the embed (triggers Discord push notifications for @here, <@&ROLE_ID>, etc.)
  // Note: Discord plain text content does not render masked links cleanly in all contexts,
  // unless users want it, so use plainDisplayName in content when mode is 'linked' to keep pings clean.
  const rawContent = (config.discordPingContent || '').trim();
  const content = rawContent
    ? clamp(formatTemplate(rawContent, ctx, { plainDisplayName: true }), 2000)
    : undefined;

  // Discord embed titles, author names, and footers do not render Markdown links, so use plainDisplayName there.
  const title = clamp(formatTemplate(config.embedTitle || '', ctx, { plainDisplayName: true }), 256);
  const description = clamp(formatTemplate(config.embedDescription || '', ctx), 4096);
  const authorName = clamp(
    formatTemplate(config.embedAuthorName || '', ctx, { plainDisplayName: true }),
    256
  );
  const footerText = clamp(
    formatTemplate(config.embedFooterText || '', ctx, { plainDisplayName: true }),
    2048
  );
  const colorHex = normalizeHexColor(config.embedColor, '#FE2C55');
  const colorInt = Number.parseInt(colorHex.slice(1), 16);

  const fields = [];
  if (config.embedShowFields) {
    const levelLabel = clamp(formatTemplate(config.embedFieldLevelLabel || 'Team Level', ctx, { plainDisplayName: true }), 256);
    const levelValue = clamp(formatTemplate(config.embedFieldLevelValue || 'Level {oldLevel} → **Level {level}**', ctx), 1024);
    if (levelLabel && levelValue) {
      fields.push({ name: levelLabel, value: levelValue, inline: true });
    }

    const viewerLabel = clamp(formatTemplate(config.embedFieldViewerLabel || 'Member', ctx, { plainDisplayName: true }), 256);
    const viewerValue = clamp(formatTemplate(config.embedFieldViewerValue || '{displayName}', ctx), 1024);
    if (viewerLabel && viewerValue) {
      fields.push({ name: viewerLabel, value: viewerValue, inline: true });
    }

    const streamLabel = clamp(formatTemplate(config.embedFieldStreamLabel || 'Live Stream', ctx, { plainDisplayName: true }), 256);
    const streamValue = clamp(formatTemplate(config.embedFieldStreamValue || '[Watch @{streamer} Live]({streamUrl})', ctx), 1024);
    if (streamLabel && streamValue) {
      fields.push({ name: streamLabel, value: streamValue, inline: true });
    }
  }

  const thumbnailUrl =
    config.embedShowThumbnail && eventData.avatarUrl
      ? normalizeHttpUrl(eventData.avatarUrl)
      : '';
  const bannerUrl = config.embedBannerUrl ? normalizeHttpUrl(config.embedBannerUrl) : '';
  const timestamp = config.embedShowTimestamp ? new Date().toISOString() : null;

  return {
    content,
    context: ctx,
    embed: {
      title,
      url: ctx.streamUrl,
      description,
      colorHex,
      colorInt,
      author: authorName ? { name: authorName, url: ctx.streamUrl } : null,
      fields,
      thumbnailUrl,
      bannerUrl,
      footerText,
      timestamp,
    },
  };
}

/**
 * Converts our structured payload into a discord.js v14 message options object with EmbedBuilder.
 */
export function createDiscordJsMessage(eventData, config) {
  const payload = buildDiscordMessagePayload(eventData, config);
  const { embed: e } = payload;

  const builder = new EmbedBuilder().setColor(e.colorInt);

  if (e.author?.name) {
    builder.setAuthor({ name: e.author.name, url: e.author.url });
  }
  if (e.title) {
    builder.setTitle(e.title);
    if (e.url) {
      builder.setURL(e.url);
    }
  }
  if (e.description) {
    builder.setDescription(e.description);
  }
  if (e.fields.length > 0) {
    builder.addFields(e.fields);
  }
  if (e.thumbnailUrl) {
    builder.setThumbnail(e.thumbnailUrl);
  }
  if (e.bannerUrl) {
    builder.setImage(e.bannerUrl);
  }
  if (e.footerText) {
    builder.setFooter({ text: e.footerText });
  }
  if (e.timestamp) {
    builder.setTimestamp(new Date(e.timestamp));
  }

  return {
    payload,
    messageOptions: {
      ...(payload.content ? { content: payload.content } : {}),
      embeds: [builder],
    },
  };
}
