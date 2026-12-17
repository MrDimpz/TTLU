import { ControlEvent, TikTokLiveConnection, WebcastEvent } from 'tiktok-live-connector';
import { normalizeTikTokUsername, parseTikTokUsernames } from './config.js';

/**
 * Wraps a single tiktok-live-connector v2 (`TikTokLiveConnection`) instance with
 * multi-event listeners, rawData/decodedData inspection, and automatic reconnect handling.
 */
export class TikTokService {
  constructor({ onEvent, onStatusChange, onLog } = {}) {
    this.connection = null;
    this.username = null;
    this.running = false;
    this.state = 'disconnected'; // disconnected | connecting | connected | waiting_live | error
    this.roomId = null;
    this.lastError = null;
    this.reconnectTimer = null;
    this.reconnectIntervalMs = 15000;
    this.signApiKey = '';

    this.onEvent = onEvent || (() => {});
    this.onStatusChange = onStatusChange || (() => {});
    this.onLog = onLog || (() => {});
  }

  setState(nextState, detail = null) {
    this.state = nextState;
    if (detail) {
      this.lastError = nextState === 'error' ? detail : null;
    }
    this.onStatusChange(this.getStatus());
  }

  async start(username, { reconnectIntervalMs = 15000, signApiKey = '' } = {}) {
    const cleanUsername = normalizeTikTokUsername(username);
    if (!cleanUsername) {
      throw new Error('A TikTok username is required to monitor a live stream.');
    }

    await this.stop();

    this.username = cleanUsername;
    this.reconnectIntervalMs = Math.max(3000, Number(reconnectIntervalMs) || 15000);
    this.signApiKey = signApiKey || '';
    this.running = true;
    this.lastError = null;

    await this.connectOnce();
  }

  async connectOnce() {
    if (!this.running) return;
    this.clearReconnectTimer();
    this.setState('connecting');

    const options = {
      processInitialData: true,
      enableExtendedGiftInfo: false,
      fetchRoomInfoOnConnect: true,
    };
    if (this.signApiKey) {
      options.signApiKey = this.signApiKey;
    }

    const conn = new TikTokLiveConnection(this.username, options);
    this.connection = conn;

    conn.on(ControlEvent.WEBSOCKET_CONNECTED, () => {
      this.onLog('info', `TikTok WebSocket established for @${this.username}`);
    });

    conn.on(ControlEvent.CONNECTED, (state) => {
      this.roomId = state?.roomId ? String(state.roomId) : null;
      this.lastError = null;
      this.setState('connected');
      this.onLog(
        'success',
        `Connected to @${this.username}'s TikTok Live stream${this.roomId ? ` (Room ${this.roomId})` : ''}`
      );
    });

    conn.on(ControlEvent.DISCONNECTED, (info) => {
      if (!this.running) return;
      this.roomId = null;
      this.setState('waiting_live');
      this.onLog(
        'warn',
        `@${this.username} disconnected (${info?.reason || info?.code || 'connection closed'}). Retrying in ${Math.round(this.reconnectIntervalMs / 1000)}s...`
      );
      this.scheduleReconnect();
    });

    conn.on(WebcastEvent.STREAM_END, () => {
      if (!this.running) return;
      this.roomId = null;
      this.setState('waiting_live');
      this.onLog(
        'warn',
        `@${this.username}'s live stream ended. Watching for next broadcast every ${Math.round(this.reconnectIntervalMs / 1000)}s...`
      );
      this.scheduleReconnect();
    });

    conn.on(ControlEvent.ERROR, (err) => {
      const msg = err?.info || err?.message || String(err);
      this.onLog('error', `@${this.username} connection error: ${msg}`);
    });

    // Multi-layered Webcast listeners for Team Membership Level-Up detection
    conn.on(WebcastEvent.MEMBER, (data) => this.onEvent('member', data, this.username));
    conn.on(WebcastEvent.SOCIAL, (data) => this.onEvent('social', data, this.username));
    conn.on(WebcastEvent.GIFT, (data) => this.onEvent('gift', data, this.username));
    conn.on(WebcastEvent.BARRAGE, (data) => this.onEvent('barrage', data, this.username));
    conn.on(WebcastEvent.CHAT, (data) => this.onEvent('chat', data, this.username));
    conn.on(WebcastEvent.ROOM_USER, (data) => this.onEvent('roomUser', data, this.username));
    conn.on(WebcastEvent.SUPER_FAN, (data) => this.onEvent('superFan', data, this.username));
    conn.on(WebcastEvent.SUPER_FAN_JOIN, (data) => this.onEvent('superFanJoin', data, this.username));

    conn.on(ControlEvent.DECODED_DATA, (schemaType, decodedPayload) => {
      if (
        schemaType === 'WebcastMemberMessage' ||
        schemaType === 'WebcastSocialMessage' ||
        schemaType === 'WebcastBarrageMessage' ||
        schemaType === 'WebcastRoomMessage'
      ) {
        this.onEvent(`decoded:${schemaType}`, decodedPayload, this.username);
      }
    });

    conn.on(ControlEvent.RAW_DATA, (messageTypeName, binary) => {
      if (/Member|Social|Barrage|Fan|Team/i.test(String(messageTypeName))) {
        this.onEvent(
          'rawData',
          {
            displayType: String(messageTypeName),
            byteLength: binary?.byteLength || 0,
          },
          this.username
        );
      }
    });

    try {
      const state = await conn.connect();
      this.roomId = state?.roomId ? String(state.roomId) : this.roomId;
      this.setState('connected');
    } catch (err) {
      const message = err?.message || String(err);
      this.lastError = message;
      if (/offline|not live|LIVE has ended|Room ID/i.test(message)) {
        this.setState('waiting_live', message);
        this.onLog(
          'warn',
          `@${this.username} appears offline (${message}). Re-checking in ${Math.round(this.reconnectIntervalMs / 1000)}s...`
        );
      } else {
        this.setState('error', message);
        this.onLog('error', `Failed to connect to @${this.username}: ${message}`);
      }
      this.scheduleReconnect();
    }
  }

  scheduleReconnect() {
    if (!this.running) return;
    this.clearReconnectTimer();
    this.reconnectTimer = setTimeout(() => {
      if (this.running) {
        this.connectOnce();
      }
    }, this.reconnectIntervalMs);
  }

  clearReconnectTimer() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  async stop() {
    this.running = false;
    this.clearReconnectTimer();
    if (this.connection) {
      try {
        await this.connection.disconnect();
      } catch {
        // Ignore disconnect errors
      }
      this.connection = null;
    }
    this.roomId = null;
    this.setState('disconnected');
  }

  getStatus() {
    return {
      running: this.running,
      state: this.state,
      username: this.username,
      roomId: this.roomId,
      lastError: this.lastError,
    };
  }
}

/**
 * Manages concurrent TikTokService monitors across multiple TikTok creators.
 */
export class TikTokPoolService {
  constructor({ onEvent, onStatusChange, onLog } = {}) {
    this.monitors = new Map(); // Map<lowercaseUsername, TikTokService>
    this.running = false;
    this.onEvent = onEvent || (() => {});
    this.onStatusChange = onStatusChange || (() => {});
    this.onLog = onLog || (() => {});
  }

  async startAll(usernamesInput, { reconnectIntervalMs = 15000, signApiKey = '' } = {}) {
    const usernames = parseTikTokUsernames(usernamesInput);
    if (usernames.length === 0) {
      throw new Error('At least one TikTok username is required to start monitoring.');
    }

    await this.stopAll();
    this.running = true;

    // Launch all creator monitors concurrently with a slight stagger to avoid burst rate limits
    await Promise.all(
      usernames.map(async (handle, idx) => {
        if (idx > 0) {
          await new Promise((r) => setTimeout(r, idx * 350));
        }
        if (!this.running) return;

        const service = new TikTokService({
          onEvent: (eventType, payload, streamer) => this.onEvent(eventType, payload, streamer),
          onStatusChange: () => this.onStatusChange(this.getStatus()),
          onLog: (level, message, meta) => this.onLog(level, message, meta),
        });
        this.monitors.set(handle.toLowerCase(), service);
        await service.start(handle, { reconnectIntervalMs, signApiKey });
      })
    );

    this.onStatusChange(this.getStatus());
  }

  async stopAll() {
    this.running = false;
    const stops = Array.from(this.monitors.values()).map((svc) => svc.stop());
    await Promise.allSettled(stops);
    this.monitors.clear();
    this.onStatusChange(this.getStatus());
  }

  getStatus() {
    const streams = Array.from(this.monitors.values()).map((svc) => svc.getStatus());
    const connectedCount = streams.filter((s) => s.state === 'connected').length;
    const waitingCount = streams.filter((s) => s.state === 'waiting_live').length;
    const connectingCount = streams.filter((s) => s.state === 'connecting').length;

    let state = 'disconnected';
    if (this.running) {
      if (connectedCount > 0) state = 'connected';
      else if (connectingCount > 0) state = 'connecting';
      else if (waitingCount > 0) state = 'waiting_live';
      else if (streams.some((s) => s.state === 'error')) state = 'error';
    }

    return {
      running: this.running,
      state,
      username: streams[0]?.username || null,
      usernames: streams.map((s) => s.username).filter(Boolean),
      connectedCount,
      totalCount: streams.length,
      roomId: streams[0]?.roomId || null,
      lastError: streams.find((s) => s.lastError)?.lastError || null,
      streams,
    };
  }
}
