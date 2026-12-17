import React, { useEffect, useState } from 'react';
import { Check, Copy, Download, Terminal } from 'lucide-react';
import type { BotSnapshot, LocalFilesInfo } from '../types';

interface SetupViewProps {
  snapshot: BotSnapshot;
}

const ENV_VAR_REFERENCE = [
  {
    name: 'TIKTOK_USERNAMES',
    requirement: 'Required',
    whatYouNeed:
      'Comma-separated TikTok handles without @ (e.g. "creator_one,creator_two"). Also supports inline per-creator channels like "creator_one:111...,creator_two:222...".',
  },
  {
    name: 'DISCORD_BOT_TOKEN',
    requirement: 'Required',
    whatYouNeed:
      'Bot token from Discord Developer Portal → Applications → Your App → Bot → Reset Token. Keep private; never commit .env to Git.',
  },
  {
    name: 'DISCORD_CHANNEL_ID',
    requirement: 'Default',
    whatYouNeed:
      'Numeric 17–20 digit fallback Discord Channel ID used for any creator without a dedicated channel override. Required unless every creator has its own channel override.',
  },
  {
    name: 'DISCORD_CHANNEL_OVERRIDES',
    requirement: 'Optional',
    whatYouNeed:
      'Route separate creators to separate Discord channels using "creator_one=CHANNEL_ID,creator_two=CHANNEL_ID". Leave blank to send all creators to DISCORD_CHANNEL_ID.',
  },
  {
    name: 'TIKTOK_SIGN_API_KEY',
    requirement: 'Optional',
    whatYouNeed:
      'EulerStream Sign API key for higher rate limits when monitoring many concurrent or high-viewer TikTok Live streams. Leave blank for standard use.',
  },
  {
    name: 'NAME_DISPLAY_MODE',
    requirement: 'Optional',
    whatYouNeed:
      'How {displayName} formats viewer names: "nickname", "username", "both" (default: Fancy Frog (@fancyfrog99)), or "linked" (clickable Markdown profile link).',
  },
  {
    name: 'DISCORD_PING_CONTENT',
    requirement: 'Optional',
    whatYouNeed:
      'Plain text posted above the embed. Use @here or <@&ROLE_ID> here to trigger push notifications (mentions inside embeds do not ping). Leave "" for silent embeds.',
  },
  {
    name: 'EMBED_TITLE / EMBED_DESCRIPTION',
    requirement: 'Optional',
    whatYouNeed:
      'Custom embed heading and Markdown body supporting {displayName}, {nickname}, {username}, {handle}, {level}, {oldLevel}, {streamer}, {streamUrl}, {profileUrl}.',
  },
  {
    name: 'EMBED_COLOR / EMBED_AUTHOR_NAME / EMBED_FOOTER_TEXT',
    requirement: 'Optional',
    whatYouNeed:
      '6-digit hex color for the embed accent stripe (e.g. #FE2C55), plus optional author header and footer templates.',
  },
  {
    name: 'EMBED_SHOW_THUMBNAIL / EMBED_SHOW_FIELDS / EMBED_SHOW_TIMESTAMP',
    requirement: 'Optional',
    whatYouNeed:
      'Set each to "true" or "false" to toggle the viewer avatar thumbnail, 3-column inline fields, and footer timestamp.',
  },
  {
    name: 'EMBED_FIELD_* / EMBED_BANNER_URL',
    requirement: 'Optional',
    whatYouNeed:
      'Custom labels/values for the Level, Member, and Live Stream inline fields, plus an optional https:// banner image URL at the bottom of the embed.',
  },
  {
    name: 'MIN_NOTIFY_LEVEL',
    requirement: 'Optional',
    whatYouNeed:
      'Minimum Team Level number required before posting to Discord (default "1" posts all level-ups; set "5" to alert only Level 5+).',
  },
  {
    name: 'DEDUP_TTL_SECONDS',
    requirement: 'Optional',
    whatYouNeed:
      'Anti-spam cooldown in seconds per creator + viewer + level (default "30") so duplicate TikTok events for one milestone never double-post.',
  },
  {
    name: 'RECONNECT_INTERVAL_MS',
    requirement: 'Optional',
    whatYouNeed:
      'Milliseconds between automatic reconnect checks when a monitored creator is offline or ends their stream (default "15000" = 15s).',
  },
  {
    name: 'DEBUG_EVENTS',
    requirement: 'Optional',
    whatYouNeed:
      'Set to "true" to log raw member/social/barrage displayType strings to the console for live stream calibration (default "false").',
  },
];

export function SetupView({ snapshot }: SetupViewProps) {
  const [filesInfo, setFilesInfo] = useState<LocalFilesInfo | null>(null);
  const [activeFileTab, setActiveFileTab] = useState<'env' | 'bat' | 'cli'>('env');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/files/info')
      .then((res) => res.json())
      .then((data) => {
        if (!cancelled) setFilesInfo(data);
      })
      .catch(() => {
        // Ignore transient fetch errors
      });
    return () => {
      cancelled = true;
    };
  }, [snapshot.config]);

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Clipboard blocked in sandboxed iframe — ignore gracefully
    }
  };

  const creators =
    snapshot.config.tiktokUsernames && snapshot.config.tiktokUsernames.length > 0
      ? snapshot.config.tiktokUsernames
      : [snapshot.config.tiktokUsername].filter(Boolean);

  const overrides = snapshot.config.creatorChannels || {};
  const mappedCreatorsCount = creators.filter((c) => /^\d{16,22}$/.test(overrides[c.toLowerCase()] || '')).length;
  const allCreatorsRouted =
    creators.length > 0 &&
    creators.every((c) => {
      const target = overrides[c.toLowerCase()] || snapshot.config.discordChannelId || '';
      return /^\d{16,22}$/.test(target);
    });

  const envReadyItems = [
    {
      name: 'TIKTOK_USERNAMES',
      ready: creators.length > 0,
      detail:
        creators.length > 0
          ? `Monitoring ${creators.length} creator${creators.length === 1 ? '' : 's'}: ${creators.map((u) => `@${u}`).join(', ')}`
          : 'Add one or more TikTok creator handles in Message Studio or .env',
    },
    {
      name: 'DISCORD_BOT_TOKEN',
      ready: snapshot.config.hasDiscordToken,
      detail: snapshot.config.hasDiscordToken
        ? 'Configured securely in server environment'
        : 'Add DISCORD_BOT_TOKEN to your local .env file (or Secrets panel) — kept strictly server-side',
    },
    {
      name: 'DISCORD CHANNELS',
      ready: allCreatorsRouted,
      detail: allCreatorsRouted
        ? mappedCreatorsCount > 0
          ? `${mappedCreatorsCount} creator${mappedCreatorsCount === 1 ? '' : 's'} using dedicated channels${snapshot.config.discordChannelId ? ` · default ${snapshot.config.discordChannelId}` : ''}`
          : `All creators routed to default channel ${snapshot.config.discordChannelId}`
        : 'Set a default DISCORD_CHANNEL_ID or assign a 16–22 digit Channel ID to each creator in Message Studio',
    },
  ];

  const activeCode =
    activeFileTab === 'env'
      ? filesInfo?.generatedEnv || 'Loading .env preview...'
      : activeFileTab === 'bat'
        ? filesInfo?.startBat || 'Loading start.bat...'
        : `# 1. Install dependencies (Node.js v18+ / v20+ recommended)
npm install

# 2. Preview your formatted Discord message offline (no Discord token required)
node index.js --test --dry-run

# 3. Send a real test alert to your configured Discord channel
npm run test-alert
# or: node index.js --test

# 4. Run the standalone local-first TikTok Live -> Discord Bot (monitors all TIKTOK_USERNAMES)
node index.js
# or on Windows: double-click start.bat`;

  return (
    <div className="flex flex-col gap-6">
      {/* Server Readiness Grid */}
      <section className="rounded-xl border border-slate-800/80 bg-[#111827] p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Runtime Environment Readiness
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Secrets such as <code className="text-slate-300">DISCORD_BOT_TOKEN</code> are read exclusively on the server and never exposed to the browser.
            </p>
          </div>
          <a
            href="/api/export/env"
            download=".env"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Download Configured .env
          </a>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {envReadyItems.map((item) => (
            <div
              key={item.name}
              className="rounded-lg border border-slate-800 bg-[#0B0F17] p-4 flex flex-col justify-between gap-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-semibold text-slate-200">{item.name}</span>
                <span
                  className={`text-xs font-medium ${
                    item.ready ? 'text-emerald-400' : 'text-amber-400'
                  }`}
                >
                  {item.ready ? 'Ready' : 'Action needed'}
                </span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed break-words">{item.detail}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Complete Environment Variables Reference Table */}
      <section className="rounded-xl border border-slate-800/80 bg-[#111827] overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-800/80">
          <h2 className="text-base font-semibold text-slate-100">
            Environment Variables Guide (.env)
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            What you need for every setting in your <code className="text-slate-300">.env</code> file before running locally.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800/80 text-slate-400 bg-[#0E1420]">
                <th className="py-3 px-6 font-medium">Variable</th>
                <th className="py-3 px-3 font-medium">Status</th>
                <th className="py-3 px-6 font-medium">What You Need</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {ENV_VAR_REFERENCE.map((row) => (
                <tr key={row.name} className="hover:bg-slate-800/25 transition-colors align-top">
                  <td className="py-3 px-6 font-mono text-slate-200 font-medium whitespace-nowrap">
                    {row.name}
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    <span
                      className={
                        row.requirement === 'Required'
                          ? 'text-rose-400 font-medium'
                          : 'text-slate-500'
                      }
                    >
                      {row.requirement}
                    </span>
                  </td>
                  <td className="py-3 px-6 text-slate-300 leading-relaxed">{row.whatYouNeed}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Local Files & Launcher Viewer */}
      <section className="rounded-xl border border-slate-800/80 bg-[#111827] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 rounded-lg bg-[#0B0F17] p-1 border border-slate-800">
            {[
              { id: 'env' as const, label: 'Generated .env' },
              { id: 'bat' as const, label: 'start.bat (Windows)' },
              { id: 'cli' as const, label: 'CLI Commands' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveFileTab(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  activeFileTab === tab.id
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => copyText(activeFileTab, activeCode)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700/80 text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800/60 transition-colors whitespace-nowrap shrink-0"
          >
            {copiedKey === activeFileTab ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                Copied
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                Copy Contents
              </>
            )}
          </button>
        </div>

        <pre className="p-5 overflow-x-auto text-xs font-mono text-slate-300 leading-relaxed bg-[#0B0F17] max-h-[420px]">
          <code>{activeCode}</code>
        </pre>
      </section>

      {/* Discord Bot Permissions & Setup Guide */}
      <section className="rounded-xl border border-slate-800/80 bg-[#111827] p-6">
        <div className="flex items-center gap-2 mb-4">
          <Terminal className="w-4 h-4 text-slate-400" />
          <h2 className="text-base font-semibold text-slate-100">
            Discord Bot & Local Quick-Start Guide
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-xs text-slate-300 leading-relaxed">
          <div>
            <h3 className="text-sm font-semibold text-slate-100 mb-1.5">
              01. Create Your Discord Bot
            </h3>
            <p className="text-slate-400">
              In the Discord Developer Portal, create an Application, open the Bot tab, and generate a Bot Token. No privileged intents are required—this bot uses strictly{' '}
              <code className="text-slate-300">GatewayIntentBits.Guilds</code>.
            </p>
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-100 mb-1.5">
              02. Invite With Minimal Scopes
            </h3>
            <p className="text-slate-400">
              Under OAuth2 → URL Generator, select the <code className="text-slate-300">bot</code> scope and grant{' '}
              <strong className="text-slate-200">View Channels</strong>,{' '}
              <strong className="text-slate-200">Send Messages</strong>, and{' '}
              <strong className="text-slate-200">Embed Links</strong> (plus Mention Everyone if using{' '}
              <code className="text-slate-300">@here</code>).
            </p>
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-100 mb-1.5">
              03. Test & Run Locally
            </h3>
            <p className="text-slate-400">
              Download your configured <code className="text-slate-300">.env</code> file above, paste your Bot Token, run{' '}
              <code className="text-slate-300">npm run test-alert</code> to verify formatting in Discord, then launch{' '}
              <code className="text-slate-300">start.bat</code> or{' '}
              <code className="text-slate-300">node index.js</code>.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
