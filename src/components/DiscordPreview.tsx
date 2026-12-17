import React from 'react';
import { Hash } from 'lucide-react';
import type { PublicBotConfig, SampleViewer } from '../types';
import { buildDiscordPreview, isSafeHttpUrl } from '../utils/templatePreview';

interface DiscordPreviewProps {
  config: PublicBotConfig;
  viewer: SampleViewer;
  onSelectViewer: (viewer: SampleViewer) => void;
  sampleViewers: SampleViewer[];
  previewStreamer?: string;
  channelName?: string | null;
}

/**
 * Safely parses Discord inline formatting (**bold**, [text](url), bare https:// URLs,
 * and @here/@everyone/<@&ROLE_ID> mentions) into React nodes without dangerouslySetInnerHTML.
 */
function renderDiscordMarkdown(text: string, highlightMentions = false): React.ReactNode[] {
  const lines = text.split('\n');
  const output: React.ReactNode[] = [];

  lines.forEach((line, lineIdx) => {
    const tokenRegex =
      /(\*\*[^*]+\*\*|\[[^\]]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s]+|@here|@everyone|<@&\d+>|<@!?\d+>)/g;
    let lastIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = tokenRegex.exec(line)) !== null) {
      if (match.index > lastIndex) {
        output.push(
          <React.Fragment key={`t-${lineIdx}-${lastIndex}`}>
            {line.slice(lastIndex, match.index)}
          </React.Fragment>
        );
      }

      const token = match[0];
      const key = `m-${lineIdx}-${match.index}`;

      if (token.startsWith('**') && token.endsWith('**')) {
        output.push(
          <strong key={key} className="font-semibold text-[#F2F3F5]">
            {token.slice(2, -2)}
          </strong>
        );
      } else if (token.startsWith('[')) {
        const linkMatch = token.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
        if (linkMatch && isSafeHttpUrl(linkMatch[2])) {
          const cleanLabel = linkMatch[1].replace(/\\([[\]()])/g, '$1');
          output.push(
            <a
              key={key}
              href={linkMatch[2]}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#00A8FC] hover:underline"
            >
              {cleanLabel}
            </a>
          );
        } else {
          output.push(<React.Fragment key={key}>{token}</React.Fragment>);
        }
      } else if (token.startsWith('http://') || token.startsWith('https://')) {
        if (isSafeHttpUrl(token)) {
          output.push(
            <a
              key={key}
              href={token}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#00A8FC] hover:underline break-all"
            >
              {token}
            </a>
          );
        } else {
          output.push(<React.Fragment key={key}>{token}</React.Fragment>);
        }
      } else if (
        highlightMentions &&
        (token === '@here' ||
          token === '@everyone' ||
          token.startsWith('<@&') ||
          token.startsWith('<@'))
      ) {
        const displayMention = token.startsWith('<@&')
          ? '@Team-Alerts'
          : token.startsWith('<@')
            ? '@Member'
            : token;
        output.push(
          <span
            key={key}
            className="rounded bg-[#5865F2]/30 px-1 py-0.5 font-medium text-[#C9CDFB]"
          >
            {displayMention}
          </span>
        );
      } else {
        output.push(<React.Fragment key={key}>{token}</React.Fragment>);
      }

      lastIndex = tokenRegex.lastIndex;
    }

    if (lastIndex < line.length) {
      output.push(
        <React.Fragment key={`tail-${lineIdx}-${lastIndex}`}>
          {line.slice(lastIndex)}
        </React.Fragment>
      );
    }

    if (lineIdx < lines.length - 1) {
      output.push(<br key={`br-${lineIdx}`} />);
    }
  });

  return output;
}

export function DiscordPreview({
  config,
  viewer,
  onSelectViewer,
  sampleViewers,
  previewStreamer,
  channelName,
}: DiscordPreviewProps) {
  const preview = buildDiscordPreview(viewer, config, previewStreamer);
  const nowStr = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const hasPingMention =
    Boolean(preview.content) &&
    /(@here|@everyone|<@&\d+>|<@!?\d+>)/.test(preview.content);

  return (
    <div className="flex flex-col gap-5">
      {/* Sample Viewer Selector */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-slate-400">Preview Sample Viewer</span>
          <span className="font-mono text-xs text-slate-500 tabular-nums">
            Mode: {config.nameDisplayMode}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-[#111827] p-1 border border-slate-800/80">
          {sampleViewers.map((sv) => {
            const active = sv.id === viewer.id;
            return (
              <button
                key={sv.id}
                type="button"
                onClick={() => onSelectViewer(sv)}
                className={`px-2.5 py-1.5 text-left text-xs font-medium rounded-md transition-colors truncate ${
                  active
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/40'
                }`}
              >
                {sv.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Authentic Discord Channel Preview Surface */}
      <div className="rounded-xl border border-slate-800/90 bg-[#313338] overflow-hidden">
        {/* Discord Channel Header */}
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-[#26282C] bg-[#2B2D31]">
          <div className="flex items-center gap-2 min-w-0">
            <Hash className="w-4 h-4 text-[#80848E] shrink-0" />
            <span className="text-sm font-semibold text-[#F2F3F5] truncate">
              {channelName || 'tiktok-team-alerts'}
            </span>
          </div>
          <span className="text-xs text-[#949BA4] whitespace-nowrap shrink-0">
            Live Discord Preview
          </span>
        </div>

        {/* Message Canvas */}
        <div
          className={`px-4 py-4 transition-colors ${
            hasPingMention ? 'bg-[#F0B232]/[0.08]' : ''
          }`}
        >
          <div className="flex items-start gap-3.5">
            {/* Bot Avatar */}
            <div className="w-10 h-10 rounded-full bg-[#5865F2] flex items-center justify-center text-white font-display font-bold text-sm shrink-0 select-none">
              TL
            </div>

            <div className="min-w-0 flex-1">
              {/* Bot Name + APP Tag + Timestamp */}
              <div className="flex items-baseline gap-2 mb-1">
                <span className="text-[15px] font-medium text-[#F2F3F5]">
                  Team Level Bot
                </span>
                <span className="rounded bg-[#5865F2] px-1.5 py-[1px] text-[10px] font-semibold uppercase tracking-wide text-white leading-tight">
                  APP
                </span>
                <span className="text-[11px] text-[#949BA4] tabular-nums">
                  Today at {nowStr}
                </span>
              </div>

              {/* Optional Ping / Plain Text Content Above Embed */}
              {preview.content && (
                <div className="text-[14px] leading-[1.375rem] text-[#DBDEE1] mb-2 break-words">
                  {renderDiscordMarkdown(preview.content, true)}
                </div>
              )}

              {/* Discord Embed Box (authentic Discord 4px colored left border) */}
              <div
                className="rounded bg-[#2B2D31] border-l-4 px-4 py-3.5 max-w-[520px]"
                style={{ borderLeftColor: preview.colorHex }}
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0 flex-1 space-y-2">
                    {preview.authorName && (
                      <div className="text-xs font-semibold text-[#F2F3F5]">
                        {preview.authorName}
                      </div>
                    )}

                    {preview.title && (
                      <a
                        href={preview.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block text-[15px] font-semibold text-[#00A8FC] hover:underline leading-snug break-words"
                      >
                        {preview.title}
                      </a>
                    )}

                    {preview.description && (
                      <div className="text-[13.5px] leading-[1.45] text-[#DBDEE1] break-words">
                        {renderDiscordMarkdown(preview.description, false)}
                      </div>
                    )}

                    {preview.fields.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1.5">
                        {preview.fields.map((field, idx) => (
                          <div key={`${field.name}-${idx}`} className="min-w-0">
                            <div className="text-xs font-semibold text-[#F2F3F5] mb-0.5 truncate">
                              {field.name}
                            </div>
                            <div className="text-[13px] text-[#DBDEE1] leading-snug break-words">
                              {renderDiscordMarkdown(field.value, false)}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Viewer Thumbnail Avatar */}
                  {preview.showThumbnail && (
                    <div
                      className="w-16 h-16 rounded-lg shrink-0 flex flex-col items-center justify-center text-white font-display font-bold text-lg select-none"
                      style={{ backgroundColor: viewer.avatarBg }}
                      aria-label={`${viewer.nickname || viewer.username} avatar preview`}
                    >
                      <span>{viewer.initials}</span>
                      <span className="text-[10px] font-mono font-medium opacity-85 tabular-nums">
                        Lv.{viewer.level}
                      </span>
                    </div>
                  )}
                </div>

                {/* Optional Banner Image */}
                {preview.bannerUrl && (
                  <div className="mt-3 rounded overflow-hidden bg-[#1E1F22]">
                    <img
                      src={preview.bannerUrl}
                      alt="Custom embed banner preview"
                      referrerPolicy="no-referrer"
                      className="w-full max-h-44 object-cover"
                    />
                  </div>
                )}

                {/* Footer & Timestamp */}
                {(preview.footerText || preview.showTimestamp) && (
                  <div className="mt-3 flex items-center gap-1.5 text-[11px] text-[#949BA4]">
                    {preview.footerText && <span>{preview.footerText}</span>}
                    {preview.footerText && preview.showTimestamp && (
                      <span aria-hidden="true">•</span>
                    )}
                    {preview.showTimestamp && (
                      <span className="tabular-nums">Today at {nowStr}</span>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Ping Notification Behavior Note */}
        <div className="px-4 py-2.5 border-t border-[#26282C] bg-[#2B2D31]/70 flex items-center justify-between text-xs text-[#949BA4]">
          <span>
            {preview.content
              ? hasPingMention
                ? 'Push ping active — mentions outside the embed notify members.'
                : 'Plain-text content line enabled above embed.'
              : 'Embed-only mode — leave DISCORD_PING_CONTENT blank for silent embeds.'}
          </span>
        </div>
      </div>

      {/* Resolved Placeholder Values Inspector */}
      <div className="rounded-xl border border-slate-800/80 bg-[#111827] p-4">
        <h3 className="text-xs font-semibold text-slate-300 mb-3">
          Resolved Placeholder Output
        </h3>
        <div className="divide-y divide-slate-800/70 text-xs">
          {[
            ['{displayName}', preview.context.displayName],
            ['{nickname}', preview.context.nickname],
            ['{username}', preview.context.username],
            ['{handle}', preview.context.handle],
            ['{oldLevel} → {level}', `${preview.context.oldLevel} → ${preview.context.level}`],
            ['{streamUrl}', preview.context.streamUrl],
            ['{profileUrl}', preview.context.profileUrl],
          ].map(([key, val]) => (
            <div key={key} className="py-1.5 flex items-baseline justify-between gap-4">
              <span className="font-mono text-slate-400 shrink-0">{key}</span>
              <span className="font-mono text-slate-200 text-right truncate" title={val}>
                {val}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
