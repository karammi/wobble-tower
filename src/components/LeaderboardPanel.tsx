import React from 'react';
import { Trophy } from 'lucide-react';
import { DIFFICULTIES, type DifficultyId, type LeaderboardEntry } from '../game/types';

interface LeaderboardPanelProps {
  entries: LeaderboardEntry[];
  loading: boolean;
  error: string | null;
  filter: DifficultyId | 'all';
  onFilterChange: (filter: DifficultyId | 'all') => void;
  highlightId?: string | null;
  compact?: boolean;
}

const FILTER_OPTIONS: Array<{ id: DifficultyId | 'all'; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'easy', label: 'Lv 1' },
  { id: 'normal', label: 'Lv 2' },
  { id: 'hard', label: 'Lv 3' },
  { id: 'extreme', label: 'Lv 4' },
];

export const LeaderboardPanel: React.FC<LeaderboardPanelProps> = ({
  entries,
  loading,
  error,
  filter,
  onFilterChange,
  highlightId,
  compact = false,
}) => {
  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-2">
          <Trophy className="w-4 h-4 text-[#FF5A36]" />
          <h2 className="font-display text-base font-bold text-slate-900">
            Leaderboard
          </h2>
        </div>

        <div
          className="flex items-center gap-0.5 p-1 bg-slate-100 rounded-lg"
          role="tablist"
          aria-label="Filter leaderboard by level"
        >
          {FILTER_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              role="tab"
              aria-selected={filter === opt.id}
              onClick={() => onFilterChange(opt.id)}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filter === opt.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="py-10 text-center text-sm text-slate-500">
          Loading standings...
        </div>
      ) : error ? (
        <div className="py-8 text-center text-sm text-red-600">{error}</div>
      ) : entries.length === 0 ? (
        <div className="py-10 px-4 text-center border border-dashed border-slate-200 rounded-xl bg-slate-50/70">
          <p className="text-sm font-semibold text-slate-700">
            No towers recorded yet
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Finish a 60-second run or survive a wobble to claim rank #1.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                <th className="py-2 pr-2">#</th>
                <th className="py-2 pr-2">Builder</th>
                <th className="py-2 pr-2 text-right">Height</th>
                {!compact && <th className="py-2 pr-2 text-right">Level</th>}
                <th className="py-2 text-right">Score</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {entries.slice(0, compact ? 8 : 25).map((entry, idx) => {
                const isMine = highlightId && entry.id === highlightId;
                const diff = DIFFICULTIES[entry.difficulty] ?? DIFFICULTIES.normal;
                return (
                  <tr
                    key={entry.id}
                    className={
                      isMine
                        ? 'bg-orange-50/90 font-semibold text-slate-900'
                        : 'hover:bg-slate-50 text-slate-700'
                    }
                  >
                    <td className="py-2.5 pr-2 font-mono-num text-slate-500">
                      {idx + 1}
                    </td>
                    <td className="py-2.5 pr-2 max-w-[140px]">
                      <div className="truncate font-semibold text-slate-900">
                        {entry.playerName}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {diff.name} · {entry.blocksPlaced} blks
                      </div>
                    </td>
                    <td className="py-2.5 pr-2 text-right font-mono-num text-slate-700 whitespace-nowrap">
                      {entry.heightMeters.toFixed(1)}m
                    </td>
                    {!compact && (
                      <td className="py-2.5 pr-2 text-right font-mono-num text-slate-600 whitespace-nowrap">
                        Tier {entry.appLevel}
                      </td>
                    )}
                    <td className="py-2.5 text-right font-mono-num font-bold text-slate-900 whitespace-nowrap">
                      {entry.score.toLocaleString()}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
