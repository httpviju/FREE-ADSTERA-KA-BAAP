import React from 'react';
import { TestSummary } from '../types';

interface SummaryBarProps {
  summary: TestSummary;
}

export const SummaryBar: React.FC<SummaryBarProps> = ({ summary }) => {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mb-6">
      {/* Total Sessions */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 flex flex-col items-center justify-center text-center">
        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Total Configured</span>
        <span className="text-2xl font-black text-slate-100 mt-1 font-mono">{summary.total}</span>
      </div>

      {/* Running Sessions */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 flex flex-col items-center justify-center text-center">
        <span className="text-[11px] font-bold uppercase tracking-wider text-blue-400 flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-blue-500 animate-ping" />
          Running
        </span>
        <span className="text-2xl font-black text-blue-400 mt-1 font-mono">{summary.running}</span>
      </div>

      {/* Loaded (200 OK) */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 flex flex-col items-center justify-center text-center">
        <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">Loaded</span>
        <span className="text-2xl font-black text-emerald-400 mt-1 font-mono">{summary.loaded}</span>
      </div>

      {/* Failed */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 flex flex-col items-center justify-center text-center">
        <span className="text-[11px] font-bold uppercase tracking-wider text-rose-400">Failed</span>
        <span className="text-2xl font-black text-rose-400 mt-1 font-mono">{summary.failed}</span>
      </div>

      {/* Stopped */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 flex flex-col items-center justify-center text-center">
        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Stopped</span>
        <span className="text-2xl font-black text-slate-400 mt-1 font-mono">{summary.stopped}</span>
      </div>

      {/* Avg Load Time */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 flex flex-col items-center justify-center text-center">
        <span className="text-[11px] font-bold uppercase tracking-wider text-amber-400">Avg Page Load</span>
        <span className="text-2xl font-black text-amber-400 mt-1 font-mono">
          {summary.avgLoadTime !== null ? `${summary.avgLoadTime}s` : '--'}
        </span>
      </div>
    </div>
  );
};
