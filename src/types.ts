export type NameDisplayMode = 'nickname' | 'username' | 'both' | 'linked';

export interface PublicBotConfig {
  tiktokUsernames: string[];
  tiktokUsername: string;
  hasConfiguredTiktokUsername: boolean;
  discordChannelId: string;
  creatorChannels: Record<string, string>;
  hasDiscordToken: boolean;
  hasSignApiKey: boolean;
  nameDisplayMode: NameDisplayMode;
  discordPingContent: string;
  embedTitle: string;
  embedDescription: string;
  embedColor: string;
  embedAuthorName: string;
  embedFooterText: string;
  embedShowThumbnail: boolean;
  embedShowTimestamp: boolean;
  embedShowFields: boolean;
  embedFieldLevelLabel: string;
  embedFieldLevelValue: string;
  embedFieldViewerLabel: string;
  embedFieldViewerValue: string;
  embedFieldStreamLabel: string;
  embedFieldStreamValue: string;
  embedBannerUrl: string;
  minNotifyLevel: number;
  dedupTtlSeconds: number;
  reconnectIntervalMs: number;
  debugEvents: boolean;
}

export interface DiscordChannelSummary {
  id: string;
  name: string;
  guildName: string | null;
}

export interface DiscordStatus {
  connected: boolean;
  botTag: string | null;
  channelName: string | null;
  guildName: string | null;
  channels?: DiscordChannelSummary[];
}

export interface TikTokStreamStatus {
  running: boolean;
  state: 'disconnected' | 'connecting' | 'connected' | 'waiting_live' | 'error';
  username: string | null;
  roomId: string | null;
  lastError: string | null;
}

export interface TikTokStatus {
  running: boolean;
  state: 'disconnected' | 'connecting' | 'connected' | 'waiting_live' | 'error';
  username: string | null;
  usernames: string[];
  connectedCount: number;
  totalCount: number;
  roomId: string | null;
  lastError: string | null;
  streams: TikTokStreamStatus[];
}

export interface BotStats {
  eventsScanned: number;
  levelUpsDetected: number;
  duplicatesBlocked: number;
  suppressedByMinLevel: number;
  alertsSent: number;
  trackedUsersCount: number;
  activeDedupCount: number;
}

export interface TrackedUser {
  userId: string;
  streamer: string;
  level: number;
  username: string;
  nickname: string;
  updatedAt: number;
}

export interface DedupEntry {
  key: string;
  streamer: string;
  username: string;
  level: number;
  remainingSeconds: number;
  expiresAt: number;
}

export interface LogEntry {
  id: string;
  timestamp: string;
  level: 'info' | 'success' | 'warn' | 'error' | 'debug' | 'alert';
  source: 'system' | 'tiktok' | 'discord' | 'detector' | 'simulator';
  message: string;
  meta?: Record<string, unknown> | null;
}

export interface BotSnapshot {
  config: PublicBotConfig;
  discord: DiscordStatus;
  tiktok: TikTokStatus;
  stats: BotStats;
  trackedUsers: TrackedUser[];
  activeDedup: DedupEntry[];
  lastAlert: {
    event: SampleViewer & { streamer: string; sourceLayer?: string; detectedAt?: string };
    dispatchedToDiscord: boolean;
    simulated?: boolean;
    messageId?: string;
    channelName?: string;
  } | null;
  logs: LogEntry[];
}

export interface SampleViewer {
  id: string;
  label: string;
  nickname: string;
  username: string;
  level: number;
  oldLevel: number;
  avatarBg: string;
  initials: string;
}

export interface LocalFilesInfo {
  startBat: string;
  envExample: string;
  generatedEnv: string;
  cliCommands: {
    startBot: string;
    npmBot: string;
    testAlert: string;
    testAlertCli: string;
    testAlertDry: string;
  };
}
