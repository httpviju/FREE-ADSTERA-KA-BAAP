import React, { useState, useRef, useEffect } from 'react';
import { Terminal, Trash2, Filter } from 'lucide-react';
import { LogEntry } from '../types';

interface LogsPanelProps {
  logs: LogEntry[];
  onClearLogs: () => void;
}

export const LogsPanel: React.FC<LogsPanelProps> = ({ logs, onClearLogs }) => {
  const [filter, setFilter] = useState<'all' | 'error' | 'success'>('all');
  const [autoScroll, setAutoScroll] = useState(true);
  const logEndRef = useRef<HTMLDivElement>(null);

  const filteredLogs = logs.filter((l) => {
    if (filter === 'all') return true;
    if (filter === 'error') return l.level === 'error';
    if (filter === 'success') return l.level === 'success';
    return true;
  });

  useEffect(() => {
    if (autoScroll && logEndRef.current) {
      logEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [logs, autoScroll]);

  return (
    <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 font-mono text-xs shadow-xl">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 mb-3 border-b border-slate-800/80">
        <div className="flex items-center gap-2 text-slate-300">
          <Terminal className="w-4 h-4 text-blue-400" />
          <span className="font-bold tracking-wider uppercase text-[11px] font-sans">
            Real-Time Audit & Event Logs
          </span>
          <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-400">
            {logs.length} events
          </span>
        </div>

        <div className="flex items-center gap-2 font-sans">
          {/* Filter Pills */}
          <div className="flex items-center bg-slate-900 border border-slate-800 rounded-lg p-0.5">
            <button
              onClick={() => setFilter('all')}
              className={`px-2 py-0.5 rounded text-[10px] font-medium transition ${
                filter === 'all' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              All
            </button>
            <button
              onClick={() => setFilter('success')}
              className={`px-2 py-0.5 rounded text-[10px] font-medium transition ${
                filter === 'success' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Success
            </button>
            <button
              onClick={() => setFilter('error')}
              className={`px-2 py-0.5 rounded text-[10px] font-medium transition ${
                filter === 'error' ? 'bg-rose-600 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Errors
            </button>
          </div>

          <label className="text-[11px] text-slate-400 flex items-center gap-1 cursor-pointer">
            <input
              type="checkbox"
              checked={autoScroll}
              onChange={(e) => setAutoScroll(e.target.checked)}
              className="rounded bg-slate-900 border-slate-800 text-blue-600 focus:ring-0"
            />
            <span>Auto-scroll</span>
          </label>

          <button
            onClick={onClearLogs}
            className="p-1 rounded text-slate-400 hover:text-rose-400 hover:bg-slate-900 transition"
            title="Clear logs"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="h-44 overflow-y-auto space-y-1.5 pr-2 select-text">
        {filteredLogs.length === 0 ? (
          <div className="text-slate-500 italic py-4 text-center">
            No events recorded yet. Ready to launch browser testing sessions.
          </div>
        ) : (
          filteredLogs.map((log) => {
            let color = 'text-slate-300';
            if (log.level === 'success') color = 'text-emerald-400';
            if (log.level === 'warning') color = 'text-amber-400';
            if (log.level === 'error') color = 'text-rose-400 font-semibold';

            return (
              <div key={log.id} className="flex items-start gap-2 leading-relaxed">
                <span className="text-slate-500 shrink-0">[{log.time}]</span>
                {log.sessionId && (
                  <span className="text-blue-400 shrink-0">
                    [S{log.sessionId < 10 ? `0${log.sessionId}` : log.sessionId}]
                  </span>
                )}
                <span className={`${color} break-all`}>{log.message}</span>
              </div>
            );
          })
        )}
        <div ref={logEndRef} />
      </div>
    </div>
  );
};
