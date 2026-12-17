import React, { useMemo, useState } from 'react';
import { Play, Search, Trash2, Zap } from 'lucide-react';
import type { BotSnapshot } from '../types';

interface SimulatorViewProps {
  snapshot: BotSnapshot;
  busyScenario: string | null;
  onTriggerScenario: (scenario: string, streamer?: string) => void;
  onClearLogs: () => void;
  onToggleDebug: (enabled: boolean) => void;
}

const SCENARIOS = [
  {
    id: 'member_display_type',
    title: 'WebcastMemberMessage',
    subtitle: 'displayType: pm_mt_guidance_viewer_level_up · @fancyfrog99 Lv. 5',
  },
  {
    id: 'social_fans_club',
    title: 'WebcastSocialMessage',
    subtitle: 'displayText.key: pm_mt_fans_club_level_up · @pixelnova Lv. 8',
  },
  {
    id: 'gift_baseline',
    title: 'Gift Step 1 · Baseline Map',
    subtitle: 'Records @skylar_beats fansClub level 3 in Map<userId, level>',
  },
  {
    id: 'gift_level_delta',
    title: 'Gift Step 2 · Level Delta',
    subtitle: 'Increases @skylar_beats fansClub 3 → 4 to trigger delta alert',
  },
  {
    id: 'barrage_super_fan',
    title: 'WebcastBarrageMessage',
    subtitle: 'Fan club badge scene 8 + upgrade barrage · @luna_vibes Lv. 12',
  },
  {
    id: 'duplicate_burst',
    title: 'Fire 3× Duplicate Burst',
    subtitle: 'Sends member + social + raw for same milestone to test 30s TTL',
  },
];

const LOG_LEVEL_STYLE: Record<string, string> = {
  alert: 'text-rose-400',
  success: 'text-emerald-400',
  warn: 'text-amber-400',
  error: 'text-red-400',
  debug: 'text-sky-400',
  info: 'text-slate-400',
};

export function SimulatorView({
  snapshot,
  busyScenario,
  onTriggerScenario,
  onClearLogs,
  onToggleDebug,
}: SimulatorViewProps) {
  const [logFilter, setLogFilter] = useState<'all' | 'alert' | 'warn' | 'debug'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const creators =
    snapshot.config.tiktokUsernames && snapshot.config.tiktokUsernames.length > 0
      ? snapshot.config.tiktokUsernames
      : [snapshot.config.tiktokUsername || 'creator_live'];
  const [targetCreator, setTargetCreator] = useState<string>(creators[0]);
  const activeTargetCreator = creators.includes(targetCreator) ? targetCreator : creators[0];

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return snapshot.logs.filter((entry) => {
      if (logFilter !== 'all' && entry.level !== logFilter) return false;
      if (!q) return true;
      return (
        entry.message.toLowerCase().includes(q) ||
        entry.source.toLowerCase().includes(q) ||
        entry.level.toLowerCase().includes(q)
      );
    });
  }, [snapshot.logs, logFilter, searchQuery]);

  return (
    <div className="flex flex-col gap-6">
      {/* 4-Column Quantitative Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 rounded-xl border border-slate-800/80 bg-[#111827] divide-y lg:divide-y-0 lg:divide-x divide-slate-800/80">
        {[
          { label: 'Events Scanned', value: snapshot.stats.eventsScanned, unit: 'payloads' },
          { label: 'Level-Ups Detected', value: snapshot.stats.levelUpsDetected, unit: 'confirmed' },
          { label: 'Duplicates Blocked', value: snapshot.stats.duplicatesBlocked, unit: `${snapshot.config.dedupTtlSeconds}s TTL` },
          { label: 'Alerts Delivered', value: snapshot.stats.alertsSent, unit: snapshot.discord.connected ? 'live Discord' : 'preview / live' },
        ].map((metric) => (
          <div key={metric.label} className="p-5">
            <div className="text-xs font-medium text-slate-400">{metric.label}</div>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="font-display text-2xl font-bold text-slate-100 tabular-nums">
                {metric.value}
              </span>
              <span className="text-xs text-slate-500">{metric.unit}</span>
            </div>
          </div>
        ))}
      </div>

      {/* Interactive Multi-Layer Protocol Triggers */}
      <section className="rounded-xl border border-slate-800/80 bg-[#111827] p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Multi-Layer Detection Simulator
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Feed realistic TikTok Webcast payloads directly through the server&apos;s{' '}
              <code className="text-slate-300">TeamLevelUpDetector</code> to verify displayType rules,{' '}
              <code className="text-slate-300">fansClub</code> delta tracking, and 30s deduplication.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 shrink-0">
            {creators.length > 1 && (
              <label className="flex items-center gap-2 text-xs text-slate-300">
                <span className="text-slate-400">Target Creator</span>
                <select
                  value={activeTargetCreator}
                  onChange={(e) => setTargetCreator(e.target.value)}
                  className="rounded-lg border border-slate-700/80 bg-[#0B0F17] px-2.5 py-1.5 text-xs font-mono text-slate-100 focus:border-rose-500/80 focus:outline-none"
                >
                  {creators.map((c) => (
                    <option key={c} value={c}>
                      @{c}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer shrink-0">
              <span className="font-mono text-slate-400">DEBUG_EVENTS</span>
              <input
                type="checkbox"
                checked={snapshot.config.debugEvents}
                onChange={(e) => onToggleDebug(e.target.checked)}
                className="h-4 w-4 accent-rose-500 rounded cursor-pointer"
              />
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {SCENARIOS.map((sc) => {
            const isRunning = busyScenario === sc.id;
            const isBurst = sc.id === 'duplicate_burst';
            return (
              <button
                key={sc.id}
                type="button"
                disabled={busyScenario !== null}
                onClick={() => onTriggerScenario(sc.id, activeTargetCreator)}
                className="group flex flex-col justify-between p-4 rounded-lg border border-slate-800 bg-[#0B0F17] hover:border-slate-600 text-left transition-colors disabled:opacity-60"
              >
                <div className="flex items-center justify-between gap-2 w-full">
                  <span className="text-sm font-medium text-slate-100 group-hover:text-white truncate">
                    {sc.title}
                  </span>
                  {isBurst ? (
                    <Zap className="w-4 h-4 text-amber-400 shrink-0" />
                  ) : (
                    <Play className="w-3.5 h-3.5 text-slate-400 group-hover:text-rose-400 shrink-0 transition-colors" />
                  )}
                </div>
                <p className="mt-1.5 text-xs text-slate-400 leading-relaxed">
                  {isRunning ? 'Dispatching payload...' : sc.subtitle}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Two-Column State Tables: Viewer Level Map + Active Dedup TTL Cache */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-xl border border-slate-800/80 bg-[#111827] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-800/80 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-100">
              Tracked Viewer Levels
            </h3>
            <span className="font-mono text-xs text-slate-500 tabular-nums">
              Map&lt;userId, level&gt; · {snapshot.trackedUsers.length} entries
            </span>
          </div>

          {snapshot.trackedUsers.length === 0 ? (
            <div className="px-5 py-8 text-center">
              <p className="text-xs text-slate-400">
                No viewers tracked yet. Trigger a simulated payload above or connect to a live stream.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800/70 text-slate-400">
                    <th className="py-2.5 px-5 font-medium">Viewer</th>
                    <th className="py-2.5 px-3 font-medium">Creator</th>
                    <th className="py-2.5 px-5 font-medium text-right">Known Level</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {snapshot.trackedUsers.map((u) => (
                    <tr key={`${u.streamer}:${u.userId}`} className="hover:bg-slate-800/30 transition-colors">
                      <td className="py-2.5 px-5 text-slate-200 font-medium">
                        {u.nickname} <span className="text-slate-500 font-mono">@{u.username}</span>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-400">
                        @{u.streamer}
                      </td>
                      <td className="py-2.5 px-5 font-mono text-right text-emerald-400 font-semibold tabular-nums">
                        Lv. {u.level}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="rounded-xl border border-slate-800/80 bg-[#111827] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-800/80 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-100">
              Anti-Spam Deduplication Cache
            </h3>
            <span className="font-mono text-xs text-slate-500 tabular-nums">
              {snapshot.config.dedupTtlSeconds}s TTL · {snapshot.activeDedup.length} active
            </span>
          </div>

          {snapshot.activeDedup.length === 0 ? (
            <div className="px-5 py-8 text-center">
              <p className="text-xs text-slate-400">
                No active cooldown keys. Run &ldquo;Fire 3× Duplicate Burst&rdquo; to see duplicate events suppressed in real time.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800/70 text-slate-400">
                    <th className="py-2.5 px-5 font-medium">Creator</th>
                    <th className="py-2.5 px-3 font-medium">Viewer · Level</th>
                    <th className="py-2.5 px-5 font-medium text-right">Expires In</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {snapshot.activeDedup.map((d) => (
                    <tr key={d.key} className="hover:bg-slate-800/30 transition-colors">
                      <td className="py-2.5 px-5 font-mono text-slate-200">@{d.streamer}</td>
                      <td className="py-2.5 px-3 font-mono text-slate-400 tabular-nums">
                        @{d.username} · Lv. {d.level}
                      </td>
                      <td className="py-2.5 px-5 font-mono text-right text-amber-400 tabular-nums">
                        {d.remainingSeconds}s
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Event & Debug Log Stream */}
      <section className="rounded-xl border border-slate-800/80 bg-[#111827] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4">
            <h3 className="text-sm font-semibold text-slate-100">
              Event & Debug Stream
            </h3>
            <div className="flex items-center gap-1 rounded-lg bg-[#0B0F17] p-0.5 border border-slate-800">
              {(['all', 'alert', 'warn', 'debug'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setLogFilter(f)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap shrink-0 ${
                    logFilter === f
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter events..."
                className="w-44 sm:w-56 rounded-lg border border-slate-800 bg-[#0B0F17] pl-8 pr-3 py-1.5 text-xs text-slate-200 placeholder:text-slate-500 focus:border-rose-500/80 focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={onClearLogs}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-400 hover:text-slate-100 border border-slate-800 rounded-lg hover:bg-slate-800/60 transition-colors whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear
            </button>
          </div>
        </div>

        <div className="max-h-96 overflow-y-auto divide-y divide-slate-800/60 font-mono text-xs">
          {filteredLogs.length === 0 ? (
            <div className="px-5 py-10 text-center font-sans text-slate-400">
              No events match the current filter. Trigger a scenario or send a test alert to inspect output.
            </div>
          ) : (
            filteredLogs.map((entry) => (
              <div
                key={entry.id}
                className="px-5 py-2.5 flex items-baseline gap-3 hover:bg-slate-800/25 transition-colors"
              >
                <span className="text-slate-500 tabular-nums shrink-0">
                  {entry.timestamp.slice(11, 19)}
                </span>
                <span
                  className={`w-16 shrink-0 font-semibold uppercase text-[11px] ${
                    LOG_LEVEL_STYLE[entry.level] || 'text-slate-400'
                  }`}
                >
                  {entry.level}
                </span>
                <span className="text-slate-500 shrink-0 w-20 truncate">{entry.source}</span>
                <span className="text-slate-200 break-words min-w-0 flex-1 leading-relaxed">
                  {entry.message}
                </span>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
