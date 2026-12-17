import { EventEmitter } from 'events';
import {
  getAllTargetChannelIds,
  loadConfigFromEnv,
  mergeConfigPatch,
  resolveChannelIdForStreamer,
  sanitizePublicConfig,
  validateRuntimeConfig,
} from './config.js';
import { TeamLevelUpDetector } from './detector.js';
import { DiscordService } from './discordService.js';
import { TikTokPoolService } from './tiktokService.js';
import { buildDiscordMessagePayload } from './templateEngine.js';

const MAX_LOG_ENTRIES = 120;

export function createMockLevelUpEvent(config, overrides = {}) {
  const level = Math.max(1, Number(overrides.level) || 5);
  const oldLevel =
    overrides.oldLevel !== undefined ? Number(overrides.oldLevel) : Math.max(0, level - 1);
  const defaultStreamer =
    (Array.isArray(config.tiktokUsernames) && config.tiktokUsernames[0]) ||
    config.tiktokUsername ||
    'creator_live';

  return {
    userId: overrides.userId || '9001884210',
    username: overrides.username || 'fancyfrog99',
    nickname: overrides.nickname !== undefined ? overrides.nickname : 'Fancy Frog',
    avatarUrl: overrides.avatarUrl || '',
    level,
    oldLevel,
    streamer: overrides.streamer || defaultStreamer,
    sourceEvent: overrides.sourceEvent || 'test-alert',
    sourceLayer: overrides.sourceLayer || 'CLI / Studio Test Mode',
    displayType: overrides.displayType || 'pm_mt_guidance_viewer_level_up',
    detectedAt: new Date().toISOString(),
  };
}

/**
 * Central orchestrator coordinating Config, TeamLevelUpDetector, DiscordService,
 * and multi-creator TikTokPoolService.
 */
export class BotController extends EventEmitter {
  constructor(initialConfig = loadConfigFromEnv(), { logToConsole = true } = {}) {
    super();
    this.config = initialConfig;
    this.logToConsole = logToConsole;
    this.logs = [];
    this.alertsSent = 0;
    this.lastAlert = null;

    this.detector = new TeamLevelUpDetector({
      dedupTtlSeconds: this.config.dedupTtlSeconds,
      minNotifyLevel: this.config.minNotifyLevel,
      streamer: this.config.tiktokUsername,
      debugEvents: this.config.debugEvents,
    });

    this.discord = new DiscordService({
      onLog: (level, message, meta) => this.recordLog(level, 'discord', message, meta),
    });

    this.tiktok = new TikTokPoolService({
      onEvent: (eventType, payload, streamer) =>
        this.handleIncomingTikTokEvent(eventType, payload, { streamer }),
      onStatusChange: () => this.emit('state'),
      onLog: (level, message, meta) => this.recordLog(level, 'tiktok', message, meta),
    });
  }

  recordLog(level, source, message, meta = null) {
    const entry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      timestamp: new Date().toISOString(),
      level,
      source,
      message,
      meta,
    };

    this.logs.unshift(entry);
    if (this.logs.length > MAX_LOG_ENTRIES) {
      this.logs.length = MAX_LOG_ENTRIES;
    }

    if (this.logToConsole) {
      const ts = entry.timestamp.slice(11, 19);
      const tag = `[${ts}] [${source.toUpperCase()}]`;
      if (level === 'error') {
        console.error(`${tag} ${message}`);
      } else if (level === 'warn') {
        console.warn(`${tag} ${message}`);
      } else {
        console.log(`${tag} ${message}`);
      }
    }

    this.emit('log', entry);
    return entry;
  }

  updateConfig(patch) {
    this.config = mergeConfigPatch(this.config, patch);
    this.detector.updateOptions({
      dedupTtlSeconds: this.config.dedupTtlSeconds,
      minNotifyLevel: this.config.minNotifyLevel,
      streamer: this.config.tiktokUsername,
      debugEvents: this.config.debugEvents,
    });
    this.emit('state');
    return sanitizePublicConfig(this.config);
  }

  async start() {
    const validation = validateRuntimeConfig(this.config, {
      requireTikTok: true,
      requireDiscord: true,
    });

    if (!validation.valid) {
      for (const err of validation.errors) {
        this.recordLog('error', 'system', err);
      }
      const error = new Error(validation.errors.join(' '));
      error.validationErrors = validation.errors;
      throw error;
    }

    const targets = this.config.tiktokUsernames;
    const channelIds = getAllTargetChannelIds(this.config);
    this.recordLog(
      'info',
      'system',
      `Starting monitor for ${targets.length} TikTok creator${targets.length === 1 ? '' : 's'} across ${channelIds.length} Discord channel${channelIds.length === 1 ? '' : 's'}: ${targets.map((u) => `@${u} -> ${resolveChannelIdForStreamer(this.config, u)}`).join(', ')}`
    );

    await this.discord.connect(this.config.discordBotToken, channelIds);
    await this.tiktok.startAll(targets, {
      reconnectIntervalMs: this.config.reconnectIntervalMs,
      signApiKey: this.config.tiktokSignApiKey,
    });
    this.emit('state');
    return this.getSnapshot();
  }

  async stop() {
    await this.tiktok.stopAll();
    await this.discord.disconnect();
    this.recordLog('info', 'system', 'All monitors stopped cleanly.');
    this.emit('state');
    return this.getSnapshot();
  }

  async handleIncomingTikTokEvent(eventType, payload, { isSimulated = false, streamer = '' } = {}) {
    const targetStreamer = streamer || this.config.tiktokUsername;

    if (eventType === 'rawData') {
      if (this.config.debugEvents) {
        this.recordLog(
          'debug',
          isSimulated ? 'simulator' : 'tiktok',
          `[DEBUG rawData @${targetStreamer}] type=${payload?.displayType} bytes=${payload?.byteLength || 0}`,
          payload
        );
      }
      return { detected: false, deduplicated: false, eventType };
    }

    const result = this.detector.processEvent(eventType, payload, targetStreamer);

    if (
      this.config.debugEvents &&
      (eventType === 'member' ||
        eventType === 'social' ||
        eventType === 'barrage' ||
        eventType.startsWith('decoded:'))
    ) {
      this.recordLog(
        'debug',
        isSimulated ? 'simulator' : 'detector',
        `[DEBUG ${eventType} @${targetStreamer}] displayType="${result.debugInfo?.displayType}" label="${result.debugInfo?.label}" fansClubLevel=${result.debugInfo?.fansClubLevel ?? 'none'} user=@${result.debugInfo?.username}`,
        result.debugInfo
      );
    }

    if (result.deduplicated) {
      this.recordLog('warn', isSimulated ? 'simulator' : 'detector', result.reason, {
        sourceLayer: result.sourceLayer,
        event: result.event,
      });
      this.emit('state');
      return result;
    }

    if (result.suppressedByMinLevel) {
      this.recordLog('info', isSimulated ? 'simulator' : 'detector', result.reason, {
        sourceLayer: result.sourceLayer,
        event: result.event,
      });
      this.emit('state');
      return result;
    }

    if (!result.detected || !result.event) {
      if (isSimulated) {
        this.recordLog('info', 'simulator', result.reason, result.debugInfo);
      }
      this.emit('state');
      return result;
    }

    // Team Level-Up confirmed!
    const renderedPayload = buildDiscordMessagePayload(result.event, this.config);
    const routedChannelId = resolveChannelIdForStreamer(this.config, result.event.streamer);
    this.lastAlert = {
      event: result.event,
      payload: renderedPayload,
      targetChannelId: routedChannelId,
      dispatchedToDiscord: false,
      simulated: isSimulated,
    };

    this.recordLog(
      'alert',
      isSimulated ? 'simulator' : 'detector',
      `Team Level-Up on @${result.event.streamer} (channel ${routedChannelId || 'unset'}): @${result.event.username} reached Level ${result.event.level} (was ${result.event.oldLevel}) via ${result.sourceLayer}`,
      {
        event: result.event,
        targetChannelId: routedChannelId,
        payload: renderedPayload,
      }
    );

    if (this.discord.ready) {
      try {
        const sent = await this.discord.sendLevelUpAlert(result.event, this.config);
        this.alertsSent += 1;
        this.lastAlert.dispatchedToDiscord = true;
        this.lastAlert.channelName = sent.channelName;
        this.lastAlert.messageId = sent.messageId;
      } catch (err) {
        this.recordLog('error', 'discord', `Failed to send Discord alert: ${err.message}`);
      }
    } else if (isSimulated) {
      this.alertsSent += 1;
    }

    this.emit('state');
    return {
      ...result,
      targetChannelId: routedChannelId,
      payload: renderedPayload,
      dispatchedToDiscord: this.lastAlert.dispatchedToDiscord,
    };
  }

  async dispatchTestAlert(overrides = {}, { dryRun = false } = {}) {
    const mockEvent = createMockLevelUpEvent(this.config, overrides);
    const renderedPayload = buildDiscordMessagePayload(mockEvent, this.config);
    const targetChannelId = resolveChannelIdForStreamer(this.config, mockEvent.streamer);

    const validation = validateRuntimeConfig(this.config, {
      requireTikTok: false,
      requireDiscord: true,
      targetStreamer: mockEvent.streamer,
    });

    if (dryRun || !validation.valid) {
      this.lastAlert = {
        event: mockEvent,
        payload: renderedPayload,
        targetChannelId,
        dispatchedToDiscord: false,
        simulated: true,
      };
      this.recordLog(
        'alert',
        'system',
        dryRun
          ? `Dry-run test alert formatted for @${mockEvent.username} (Level ${mockEvent.level} on @${mockEvent.streamer} -> channel ${targetChannelId || 'unset'})`
          : `Offline preview test alert formatted for @${mockEvent.username} (Level ${mockEvent.level} on @${mockEvent.streamer} -> channel ${targetChannelId || 'unset'}). Configure DISCORD_BOT_TOKEN & Channel ID to deliver live to Discord.`,
        { event: mockEvent, targetChannelId, payload: renderedPayload }
      );
      this.emit('state');
      return {
        dispatchedToDiscord: false,
        targetChannelId,
        reason: dryRun ? 'Dry-run mode' : validation.errors.join(' '),
        event: mockEvent,
        payload: renderedPayload,
      };
    }

    const wasConnected = this.discord.ready;
    try {
      if (!wasConnected) {
        await this.discord.connect(this.config.discordBotToken, [targetChannelId]);
      }
      const delivery = await this.discord.sendLevelUpAlert(mockEvent, this.config);
      this.alertsSent += 1;
      this.lastAlert = {
        event: mockEvent,
        payload: delivery.payload,
        targetChannelId: delivery.channelId,
        dispatchedToDiscord: true,
        messageId: delivery.messageId,
        channelName: delivery.channelName,
        simulated: false,
      };
      this.emit('state');
      return {
        dispatchedToDiscord: true,
        targetChannelId: delivery.channelId,
        messageId: delivery.messageId,
        channelName: delivery.channelName,
        event: mockEvent,
        payload: delivery.payload,
      };
    } finally {
      if (!wasConnected && !this.tiktok.running) {
        await this.discord.disconnect();
      }
    }
  }

  clearLogsAndCaches() {
    this.logs = [];
    this.detector.clearState();
    this.alertsSent = 0;
    this.lastAlert = null;
    this.emit('state');
  }

  getSnapshot() {
    return {
      config: sanitizePublicConfig(this.config),
      discord: this.discord.getStatus(),
      tiktok: this.tiktok.getStatus(),
      stats: {
        ...this.detector.stats,
        alertsSent: this.alertsSent,
        trackedUsersCount: this.detector.userLevelMap.size,
        activeDedupCount: this.detector.getActiveDedupSnapshot().length,
      },
      trackedUsers: this.detector.getTrackedUsersSnapshot(),
      activeDedup: this.detector.getActiveDedupSnapshot(),
      lastAlert: this.lastAlert,
      logs: this.logs,
    };
  }
}
