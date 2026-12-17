import React, { useState } from 'react';
import { Plus, RotateCcw, Save, X } from 'lucide-react';
import type {
  DiscordChannelSummary,
  NameDisplayMode,
  PublicBotConfig,
  SampleViewer,
  TikTokStreamStatus,
} from '../types';
import { PLACEHOLDER_DOCS, SAMPLE_VIEWERS } from '../utils/templatePreview';
import { DiscordPreview } from './DiscordPreview';

interface StudioViewProps {
  config: PublicBotConfig;
  streams?: TikTokStreamStatus[];
  discordChannels?: DiscordChannelSummary[];
  channelName?: string | null;
  saving: boolean;
  dirty: boolean;
  onChange: (patch: Partial<PublicBotConfig>) => void;
  onSave: () => void;
  onResetDefaults: () => void;
}

const COLOR_SWATCHES = [
  { hex: '#FE2C55', label: 'TikTok Rose' },
  { hex: '#5865F2', label: 'Discord Blurple' },
  { hex: '#10B981', label: 'Emerald' },
  { hex: '#F59E0B', label: 'Amber Gold' },
  { hex: '#0EA5E9', label: 'Sky Blue' },
  { hex: '#8B5CF6', label: 'Violet' },
];

const DISPLAY_MODES: Array<{ value: NameDisplayMode; label: string; example: string }> = [
  { value: 'nickname', label: 'nickname', example: 'Fancy Frog' },
  { value: 'username', label: 'username', example: '@fancyfrog99' },
  { value: 'both', label: 'both', example: 'Fancy Frog (@fancyfrog99)' },
  { value: 'linked', label: 'linked', example: 'Clickable Markdown Link' },
];

type EditableTemplateField =
  | 'discordPingContent'
  | 'embedTitle'
  | 'embedDescription'
  | 'embedAuthorName'
  | 'embedFooterText'
  | 'embedFieldLevelValue'
  | 'embedFieldViewerValue'
  | 'embedFieldStreamValue';

export function StudioView({
  config,
  streams = [],
  discordChannels = [],
  channelName,
  saving,
  dirty,
  onChange,
  onSave,
  onResetDefaults,
}: StudioViewProps) {
  const [selectedViewer, setSelectedViewer] = useState<SampleViewer>(SAMPLE_VIEWERS[0]);
  const [activeField, setActiveField] = useState<EditableTemplateField>('embedDescription');
  const [newCreatorInput, setNewCreatorInput] = useState('');
  const [previewStreamer, setPreviewStreamer] = useState<string>(
    config.tiktokUsernames?.[0] || config.tiktokUsername || 'creator_live'
  );

  const creators =
    Array.isArray(config.tiktokUsernames) && config.tiktokUsernames.length > 0
      ? config.tiktokUsernames
      : [config.tiktokUsername || 'creator_live'];

  const creatorChannels = config.creatorChannels || {};
  const activePreviewStreamer = creators.includes(previewStreamer) ? previewStreamer : creators[0];

  const handleAddCreators = () => {
    const rawParts = newCreatorInput.split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean);
    if (rawParts.length === 0) return;

    const existingLower = new Set(creators.map((c) => c.toLowerCase()));
    const merged = [...creators];
    const nextChannels = { ...creatorChannels };
    let lastAdded = '';

    for (const part of rawParts) {
      let handlePart = part;
      let channelPart = '';
      const inlineMatch = part.match(/^(.+?)\s*[:=]\s*(\d{16,22})$/);
      if (inlineMatch) {
        handlePart = inlineMatch[1];
        channelPart = inlineMatch[2];
      }

      const handle = handlePart
        .trim()
        .replace(/^@+/, '')
        .replace(/^https?:\/\/(www\.)?tiktok\.com\/@/i, '')
        .split(/[/?#]/)[0]
        .trim();

      if (!handle) continue;
      const key = handle.toLowerCase();
      if (channelPart) {
        nextChannels[key] = channelPart;
      }
      if (!existingLower.has(key) && merged.length < 25) {
        existingLower.add(key);
        merged.push(handle);
      }
      lastAdded = handle;
    }

    onChange({
      tiktokUsernames: merged,
      tiktokUsername: merged[0],
      creatorChannels: nextChannels,
    });
    if (lastAdded) setPreviewStreamer(lastAdded);
    setNewCreatorInput('');
  };

  const handleRemoveCreator = (handleToRemove: string) => {
    if (creators.length <= 1) return;
    const lowerToRemove = handleToRemove.toLowerCase();
    const filtered = creators.filter((c) => c.toLowerCase() !== lowerToRemove);
    if (filtered.length === 0) return;
    const nextChannels = { ...creatorChannels };
    delete nextChannels[lowerToRemove];
    onChange({
      tiktokUsernames: filtered,
      tiktokUsername: filtered[0],
      creatorChannels: nextChannels,
    });
    if (activePreviewStreamer.toLowerCase() === lowerToRemove) {
      setPreviewStreamer(filtered[0]);
    }
  };

  const handleCreatorChannelChange = (handle: string, rawValue: string) => {
    const key = handle.toLowerCase();
    const cleaned = rawValue.replace(/[^\d]/g, '').slice(0, 22);
    const nextChannels = { ...creatorChannels };
    if (cleaned) {
      nextChannels[key] = cleaned;
    } else {
      delete nextChannels[key];
    }
    onChange({ creatorChannels: nextChannels });
  };

  const insertPlaceholder = (token: string) => {
    const current = String(config[activeField] ?? '');
    const needsSpace = current.length > 0 && !current.endsWith(' ') && !current.endsWith('\n');
    onChange({ [activeField]: `${current}${needsSpace ? ' ' : ''}${token}` });
  };

  const streamStateByUser = new Map(
    streams
      .filter((s) => s.username)
      .map((s) => [String(s.username).toLowerCase(), s.state])
  );

  const channelNameById = new Map(discordChannels.map((c) => [c.id, c.name]));

  const previewChannelId =
    creatorChannels[activePreviewStreamer.toLowerCase()] || config.discordChannelId;
  const previewChannelLabel = previewChannelId
    ? channelNameById.get(previewChannelId) ||
      `${creatorChannels[activePreviewStreamer.toLowerCase()] ? 'dedicated' : 'default'}-${previewChannelId.slice(-4)}`
    : channelName || 'tiktok-team-alerts';

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-8 items-start">
      {/* Left Column: Customization Form (7 cols on xl) */}
      <div className="xl:col-span-7 flex flex-col gap-6">
        {/* Section 1: Stream & Channel Target */}
        <section className="rounded-xl border border-slate-800/80 bg-[#111827] p-6">
          <div className="flex items-center justify-between gap-4 mb-5">
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                Monitored TikTok Creators & Channel Routing
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Route each TikTok creator to the default Discord channel or assign a dedicated Channel ID per creator.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onResetDefaults}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white border border-slate-700/80 rounded-lg hover:bg-slate-800/60 transition-colors whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
              <button
                type="button"
                onClick={onSave}
                disabled={saving || !dirty}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  dirty
                    ? 'bg-rose-600 text-white hover:bg-rose-500'
                    : 'bg-slate-800 text-slate-400 cursor-default'
                }`}
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Saving...' : dirty ? 'Apply Changes' : 'Saved'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Add TikTok Creator Input */}
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-slate-300">
                Add TikTok Creator(s) <span className="font-mono text-slate-500">TIKTOK_USERNAMES</span>
              </span>
              <div className="flex items-center gap-2">
                <div className="flex-1 flex items-center rounded-lg border border-slate-700/80 bg-[#0B0F17] focus-within:border-rose-500/80 transition-colors">
                  <span className="pl-3 pr-1 text-sm font-mono text-slate-500 select-none">@</span>
                  <input
                    type="text"
                    value={newCreatorInput}
                    onChange={(e) => setNewCreatorInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddCreators();
                      }
                    }}
                    placeholder="creator_two or creator_two:CHANNEL_ID"
                    className="w-full bg-transparent py-2 pr-3 text-sm font-mono text-slate-100 placeholder:text-slate-600 focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleAddCreators}
                  disabled={!newCreatorInput.trim() || creators.length >= 25}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-700/80 bg-slate-800/80 hover:bg-slate-700 text-xs font-medium text-slate-100 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add
                </button>
              </div>
              <span className="text-[11px] text-slate-500">
                Comma-separated handles, URLs, or inline <code className="text-slate-400">handle:channelId</code>.
              </span>
            </div>

            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-slate-300">
                Default Discord Channel ID <span className="font-mono text-slate-500">DISCORD_CHANNEL_ID</span>
              </span>
              <input
                type="text"
                value={config.discordChannelId}
                onChange={(e) => onChange({ discordChannelId: e.target.value.replace(/[^\d]/g, '') })}
                placeholder="123456789012345678"
                className="w-full rounded-lg border border-slate-700/80 bg-[#0B0F17] px-3 py-2 text-sm font-mono text-slate-100 tabular-nums placeholder:text-slate-600 focus:border-rose-500/80 focus:outline-none transition-colors"
              />
              <span className="text-[11px] text-slate-500">
                Fallback channel for any creator without a dedicated Channel ID below.
              </span>
            </label>
          </div>

          {/* Monitored Creators & Per-Creator Channel Routing Table */}
          <div className="mt-4 pt-4 border-t border-slate-800/70">
            <div className="flex items-center justify-between text-xs mb-2">
              <span className="font-medium text-slate-300">
                Creator-to-Channel Routing ({creators.length})
              </span>
              <span className="text-slate-500">
                Leave channel blank to use default
              </span>
            </div>
            <div className="divide-y divide-slate-800/70 rounded-lg border border-slate-800 bg-[#0B0F17]">
              {creators.map((handle) => {
                const key = handle.toLowerCase();
                const isPreviewing = activePreviewStreamer.toLowerCase() === key;
                const liveState = streamStateByUser.get(key);
                const customChannelId = creatorChannels[key] || '';
                const resolvedName = customChannelId ? channelNameById.get(customChannelId) : null;

                return (
                  <div
                    key={handle}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-3.5 py-2.5 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => setPreviewStreamer(handle)}
                      className="flex items-center gap-2 min-w-0 text-left group shrink-0 sm:w-44"
                    >
                      <span
                        className={`font-mono font-medium truncate transition-colors ${
                          isPreviewing
                            ? 'text-rose-400'
                            : 'text-slate-200 group-hover:text-white'
                        }`}
                      >
                        @{handle}
                      </span>
                      {isPreviewing && (
                        <span className="text-[11px] text-slate-500 whitespace-nowrap shrink-0">
                          · Preview
                        </span>
                      )}
                      {liveState && (
                        <span
                          className={`text-[11px] font-mono whitespace-nowrap shrink-0 ${
                            liveState === 'connected'
                              ? 'text-emerald-400'
                              : liveState === 'waiting_live'
                                ? 'text-amber-400'
                                : liveState === 'error'
                                  ? 'text-red-400'
                                  : 'text-slate-500'
                          }`}
                        >
                          · {liveState === 'connected' ? 'Live' : liveState === 'waiting_live' ? 'Waiting' : liveState}
                        </span>
                      )}
                    </button>

                    <div className="flex items-center gap-2 flex-1 min-w-0">
                      <input
                        type="text"
                        value={customChannelId}
                        onFocus={() => setPreviewStreamer(handle)}
                        onChange={(e) => handleCreatorChannelChange(handle, e.target.value)}
                        placeholder={
                          config.discordChannelId
                            ? `Default (${config.discordChannelId})`
                            : 'Dedicated Channel ID (optional)'
                        }
                        aria-label={`Discord Channel ID for @${handle}`}
                        className="w-full rounded-md border border-slate-800 bg-[#111827] px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-200 placeholder:text-slate-500 focus:border-rose-500/80 focus:outline-none"
                      />
                      {resolvedName && (
                        <span className="font-mono text-[11px] text-emerald-400 whitespace-nowrap shrink-0">
                          #{resolvedName}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => handleRemoveCreator(handle)}
                        disabled={creators.length <= 1}
                        aria-label={`Remove @${handle}`}
                        title={
                          creators.length <= 1
                            ? 'At least one creator is required'
                            : `Remove @${handle}`
                        }
                        className="p-1 text-slate-500 hover:text-red-400 transition-colors disabled:opacity-30 disabled:hover:text-slate-500 shrink-0"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* NAME_DISPLAY_MODE Segmented Control */}
          <div className="mt-5 pt-5 border-t border-slate-800/80">
            <div className="flex items-baseline justify-between gap-4 mb-2.5">
              <span className="text-xs font-medium text-slate-300">
                Name Display Format <span className="font-mono text-slate-500">NAME_DISPLAY_MODE</span>
              </span>
              <span className="text-xs text-slate-500">
                Controls how <code className="text-slate-300">{'{displayName}'}</code> resolves
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {DISPLAY_MODES.map((m) => {
                const active = config.nameDisplayMode === m.value;
                return (
                  <button
                    key={m.value}
                    type="button"
                    onClick={() => onChange({ nameDisplayMode: m.value })}
                    className={`flex flex-col items-start px-3 py-2.5 rounded-lg border text-left transition-colors ${
                      active
                        ? 'border-rose-500/70 bg-rose-500/10 text-white'
                        : 'border-slate-800 bg-[#0B0F17] text-slate-400 hover:border-slate-700 hover:text-slate-200'
                    }`}
                  >
                    <span className="font-mono text-xs font-semibold">{m.label}</span>
                    <span className="text-[11px] text-slate-400 mt-0.5 truncate w-full">
                      {m.example}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Section 2: Message & Embed Template Engine */}
        <section className="rounded-xl border border-slate-800/80 bg-[#111827] p-6">
          <div className="mb-4">
            <h2 className="text-base font-semibold text-slate-100">
              Message & Embed Templates
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Click any placeholder below to insert it into the currently focused template field.
            </p>
          </div>

          {/* Interactive Placeholder Insert Bar */}
          <div className="mb-5 p-3 rounded-lg bg-[#0B0F17] border border-slate-800/80">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-medium text-slate-400">
                Insert into: <span className="font-mono text-rose-400">{activeField}</span>
              </span>
              <span className="text-[11px] text-slate-500">9 dynamic placeholders</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {PLACEHOLDER_DOCS.map((p) => (
                <button
                  key={p.token}
                  type="button"
                  onClick={() => insertPlaceholder(p.token)}
                  title={p.desc}
                  className="px-2 py-1 rounded-md bg-slate-800/80 hover:bg-slate-700 text-slate-200 font-mono text-[11px] transition-colors whitespace-nowrap shrink-0"
                >
                  {p.token}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-4">
            {/* DISCORD_PING_CONTENT */}
            <label className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-300">
                  Ping / Content Text Above Embed{' '}
                  <span className="font-mono text-slate-500">DISCORD_PING_CONTENT</span>
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onChange({
                        discordPingContent: `@here ${config.discordPingContent || '🎉 {displayName} leveled up!'}`,
                      })
                    }
                    className="text-[11px] font-mono text-slate-400 hover:text-rose-400 transition-colors whitespace-nowrap"
                  >
                    + @here
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onChange({
                        discordPingContent: `<@&123456789012345678> ${config.discordPingContent || '🎉 {displayName} leveled up!'}`,
                      })
                    }
                    className="text-[11px] font-mono text-slate-400 hover:text-rose-400 transition-colors whitespace-nowrap"
                  >
                    + Role Ping
                  </button>
                  {config.discordPingContent && (
                    <button
                      type="button"
                      onClick={() => onChange({ discordPingContent: '' })}
                      className="text-[11px] text-slate-500 hover:text-slate-300 transition-colors whitespace-nowrap"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
              <input
                type="text"
                value={config.discordPingContent}
                onFocus={() => setActiveField('discordPingContent')}
                onChange={(e) => onChange({ discordPingContent: e.target.value })}
                placeholder="Leave blank to send only the embed without a ping line"
                className="w-full rounded-lg border border-slate-700/80 bg-[#0B0F17] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600 focus:border-rose-500/80 focus:outline-none transition-colors"
              />
              <span className="text-[11px] text-slate-500">
                Mentions like <code className="text-slate-400">@here</code> or{' '}
                <code className="text-slate-400">&lt;@&amp;ROLE_ID&gt;</code> only trigger Discord push notifications here (outside the embed).
              </span>
            </label>

            {/* Embed Title & Author */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-slate-300">
                  Embed Title <span className="font-mono text-slate-500">EMBED_TITLE</span>
                </span>
                <input
                  type="text"
                  value={config.embedTitle}
                  onFocus={() => setActiveField('embedTitle')}
                  onChange={(e) => onChange({ embedTitle: e.target.value })}
                  className="w-full rounded-lg border border-slate-700/80 bg-[#0B0F17] px-3 py-2 text-sm text-slate-100 focus:border-rose-500/80 focus:outline-none transition-colors"
                />
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-slate-300">
                  Author Header <span className="font-mono text-slate-500">EMBED_AUTHOR_NAME</span>
                </span>
                <input
                  type="text"
                  value={config.embedAuthorName}
                  onFocus={() => setActiveField('embedAuthorName')}
                  onChange={(e) => onChange({ embedAuthorName: e.target.value })}
                  placeholder="TikTok Live · @{streamer}"
                  className="w-full rounded-lg border border-slate-700/80 bg-[#0B0F17] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600 focus:border-rose-500/80 focus:outline-none transition-colors"
                />
              </label>
            </div>

            {/* Embed Description */}
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-slate-300">
                Embed Description <span className="font-mono text-slate-500">EMBED_DESCRIPTION</span>
              </span>
              <textarea
                rows={3}
                value={config.embedDescription}
                onFocus={() => setActiveField('embedDescription')}
                onChange={(e) => onChange({ embedDescription: e.target.value })}
                className="w-full rounded-lg border border-slate-700/80 bg-[#0B0F17] px-3 py-2 text-sm text-slate-100 leading-relaxed focus:border-rose-500/80 focus:outline-none transition-colors resize-y"
              />
            </label>

            {/* Accent Color & Footer */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-slate-300">
                  Embed Accent Color <span className="font-mono text-slate-500">EMBED_COLOR</span>
                </span>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={config.embedColor}
                    onChange={(e) => onChange({ embedColor: e.target.value })}
                    className="w-28 rounded-lg border border-slate-700/80 bg-[#0B0F17] px-3 py-2 text-sm font-mono text-slate-100 uppercase focus:border-rose-500/80 focus:outline-none"
                  />
                  <div className="flex items-center gap-1.5">
                    {COLOR_SWATCHES.map((sw) => (
                      <button
                        key={sw.hex}
                        type="button"
                        title={`${sw.label} (${sw.hex})`}
                        aria-label={`Set embed color to ${sw.label}`}
                        onClick={() => onChange({ embedColor: sw.hex })}
                        className={`w-6 h-6 rounded-md transition-transform hover:scale-105 ${
                          config.embedColor.toUpperCase() === sw.hex
                            ? 'ring-2 ring-white ring-offset-2 ring-offset-[#111827]'
                            : ''
                        }`}
                        style={{ backgroundColor: sw.hex }}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-slate-300">
                  Footer Text <span className="font-mono text-slate-500">EMBED_FOOTER_TEXT</span>
                </span>
                <input
                  type="text"
                  value={config.embedFooterText}
                  onFocus={() => setActiveField('embedFooterText')}
                  onChange={(e) => onChange({ embedFooterText: e.target.value })}
                  className="w-full rounded-lg border border-slate-700/80 bg-[#0B0F17] px-3 py-2 text-sm text-slate-100 focus:border-rose-500/80 focus:outline-none transition-colors"
                />
              </label>
            </div>

            {/* Display Toggles */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
              {[
                {
                  key: 'embedShowThumbnail' as const,
                  label: 'Viewer Avatar Thumbnail',
                },
                {
                  key: 'embedShowFields' as const,
                  label: 'Structured Info Fields',
                },
                {
                  key: 'embedShowTimestamp' as const,
                  label: 'Embed Timestamp',
                },
              ].map((item) => (
                <label
                  key={item.key}
                  className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg border border-slate-800 bg-[#0B0F17] cursor-pointer hover:border-slate-700 transition-colors"
                >
                  <span className="text-xs font-medium text-slate-300 truncate">{item.label}</span>
                  <input
                    type="checkbox"
                    checked={config[item.key]}
                    onChange={(e) => onChange({ [item.key]: e.target.checked })}
                    className="h-4 w-4 accent-rose-500 rounded cursor-pointer shrink-0"
                  />
                </label>
              ))}
            </div>

            {/* Editable Structured Fields when enabled */}
            {config.embedShowFields && (
              <div className="pt-4 mt-1 border-t border-slate-800/80 grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="flex flex-col gap-1.5">
                  <input
                    type="text"
                    value={config.embedFieldLevelLabel}
                    onChange={(e) => onChange({ embedFieldLevelLabel: e.target.value })}
                    className="rounded-md border border-slate-800 bg-[#0B0F17] px-2.5 py-1.5 text-xs font-semibold text-slate-300 focus:border-rose-500/80 focus:outline-none"
                  />
                  <input
                    type="text"
                    value={config.embedFieldLevelValue}
                    onFocus={() => setActiveField('embedFieldLevelValue')}
                    onChange={(e) => onChange({ embedFieldLevelValue: e.target.value })}
                    className="rounded-md border border-slate-700/80 bg-[#0B0F17] px-2.5 py-1.5 text-xs font-mono text-slate-200 focus:border-rose-500/80 focus:outline-none"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <input
                    type="text"
                    value={config.embedFieldViewerLabel}
                    onChange={(e) => onChange({ embedFieldViewerLabel: e.target.value })}
                    className="rounded-md border border-slate-800 bg-[#0B0F17] px-2.5 py-1.5 text-xs font-semibold text-slate-300 focus:border-rose-500/80 focus:outline-none"
                  />
                  <input
                    type="text"
                    value={config.embedFieldViewerValue}
                    onFocus={() => setActiveField('embedFieldViewerValue')}
                    onChange={(e) => onChange({ embedFieldViewerValue: e.target.value })}
                    className="rounded-md border border-slate-700/80 bg-[#0B0F17] px-2.5 py-1.5 text-xs font-mono text-slate-200 focus:border-rose-500/80 focus:outline-none"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <input
                    type="text"
                    value={config.embedFieldStreamLabel}
                    onChange={(e) => onChange({ embedFieldStreamLabel: e.target.value })}
                    className="rounded-md border border-slate-800 bg-[#0B0F17] px-2.5 py-1.5 text-xs font-semibold text-slate-300 focus:border-rose-500/80 focus:outline-none"
                  />
                  <input
                    type="text"
                    value={config.embedFieldStreamValue}
                    onFocus={() => setActiveField('embedFieldStreamValue')}
                    onChange={(e) => onChange({ embedFieldStreamValue: e.target.value })}
                    className="rounded-md border border-slate-700/80 bg-[#0B0F17] px-2.5 py-1.5 text-xs font-mono text-slate-200 focus:border-rose-500/80 focus:outline-none"
                  />
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Section 3: Detection Thresholds & Anti-Spam */}
        <section className="rounded-xl border border-slate-800/80 bg-[#111827] p-6">
          <h2 className="text-base font-semibold text-slate-100 mb-1">
            Detection & Anti-Spam Controls
          </h2>
          <p className="text-xs text-slate-400 mb-4">
            Fine-tune minimum milestone alerts, deduplication TTL window, and raw event calibration logging.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-slate-300">Min Notify Level</span>
              <input
                type="number"
                min={1}
                max={100}
                value={config.minNotifyLevel}
                onChange={(e) =>
                  onChange({ minNotifyLevel: Math.max(1, Number(e.target.value) || 1) })
                }
                className="rounded-lg border border-slate-700/80 bg-[#0B0F17] px-3 py-2 text-sm font-mono tabular-nums text-slate-100 focus:border-rose-500/80 focus:outline-none"
              />
              <span className="text-[11px] text-slate-500">Ignore levels below this</span>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-slate-300">Dedup TTL (seconds)</span>
              <input
                type="number"
                min={5}
                max={600}
                value={config.dedupTtlSeconds}
                onChange={(e) =>
                  onChange({ dedupTtlSeconds: Math.max(5, Number(e.target.value) || 30) })
                }
                className="rounded-lg border border-slate-700/80 bg-[#0B0F17] px-3 py-2 text-sm font-mono tabular-nums text-slate-100 focus:border-rose-500/80 focus:outline-none"
              />
              <span className="text-[11px] text-slate-500">Keyed by userId + newLevel</span>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-slate-300">Debug Event Logging</span>
              <div className="flex items-center justify-between rounded-lg border border-slate-700/80 bg-[#0B0F17] px-3 py-2 h-[38px]">
                <span className="font-mono text-xs text-slate-300">
                  DEBUG_EVENTS={config.debugEvents ? 'true' : 'false'}
                </span>
                <input
                  type="checkbox"
                  checked={config.debugEvents}
                  onChange={(e) => onChange({ debugEvents: e.target.checked })}
                  className="h-4 w-4 accent-rose-500 rounded cursor-pointer"
                />
              </div>
              <span className="text-[11px] text-slate-500">Logs raw displayType strings</span>
            </label>
          </div>
        </section>
      </div>

      {/* Right Column: Sticky Live Discord Preview (5 cols on xl) */}
      <div className="xl:col-span-5 xl:sticky xl:top-6">
        <DiscordPreview
          config={config}
          viewer={selectedViewer}
          onSelectViewer={setSelectedViewer}
          sampleViewers={SAMPLE_VIEWERS}
          previewStreamer={activePreviewStreamer}
          channelName={previewChannelLabel}
        />
      </div>
    </div>
  );
}
