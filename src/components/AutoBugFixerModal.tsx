import React, { useState, useEffect, useRef } from 'react';
import {
  Wrench,
  ShieldAlert,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  X,
  Zap,
  Sparkles,
  RefreshCw,
  ArrowRight,
  RotateCcw,
  Sliders,
  Check,
  Info,
} from 'lucide-react';
import {
  DiagnosticReport,
  runSystemDiagnostics,
  executeAutoFix,
  FixResult,
} from '../utils/autoBugFixer';
import { SessionData, ProxyConfig, RedirectConfig } from '../types';

interface AutoBugFixerModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetUrl: string;
  setTargetUrl: (url: string) => void;
  proxyConfig: ProxyConfig;
  setProxyConfig: React.Dispatch<React.SetStateAction<ProxyConfig>>;
  redirectConfig: RedirectConfig;
  setRedirectConfig: React.Dispatch<React.SetStateAction<RedirectConfig>>;
  sessions: SessionData[];
  setSessions: React.Dispatch<React.SetStateAction<SessionData[]>>;
  autoHealEnabled: boolean;
  setAutoHealEnabled: (enabled: boolean) => void;
  onAddLog: (msg: string, level?: 'info' | 'success' | 'warning' | 'error') => void;
}

export const AutoBugFixerModal: React.FC<AutoBugFixerModalProps> = ({
  isOpen,
  onClose,
  targetUrl,
  setTargetUrl,
  proxyConfig,
  setProxyConfig,
  redirectConfig,
  setRedirectConfig,
  sessions,
  setSessions,
  autoHealEnabled,
  setAutoHealEnabled,
  onAddLog,
}) => {
  const [isFixing, setIsFixing] = useState(false);
  const [fixResults, setFixResults] = useState<FixResult[] | null>(null);
  const fixTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setFixResults(null);
      setIsFixing(false);
      if (fixTimerRef.current) {
        clearTimeout(fixTimerRef.current);
        fixTimerRef.current = null;
      }
    }
  }, [isOpen]);

  useEffect(() => {
    return () => {
      if (fixTimerRef.current) clearTimeout(fixTimerRef.current);
    };
  }, []);

  if (!isOpen) return null;

  // Run real-time diagnostics
  const report: DiagnosticReport = runSystemDiagnostics(
    targetUrl,
    proxyConfig,
    redirectConfig,
    sessions
  );

  const handleRunAutoFix = () => {
    setIsFixing(true);
    if (fixTimerRef.current) clearTimeout(fixTimerRef.current);
    fixTimerRef.current = setTimeout(() => {
      const results = executeAutoFix(report, {
        targetUrl,
        setTargetUrl,
        proxyConfig,
        setProxyConfig,
        redirectConfig,
        setRedirectConfig,
        sessions,
        setSessions,
        onAddLog,
      });

      setFixResults(results);
      setIsFixing(false);
    }, 700);
  };

  const getScoreColor = (score: number) => {
    if (score >= 90) return 'text-emerald-400 border-emerald-500/40 bg-emerald-500/10';
    if (score >= 60) return 'text-amber-400 border-amber-500/40 bg-amber-500/10';
    return 'text-red-400 border-red-500/40 bg-red-500/10';
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-sm animate-fadeIn">
      <div className="bg-slate-900 border border-slate-800 rounded-xl shadow-2xl w-full max-w-4xl flex flex-col max-h-[92vh] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 bg-slate-900/90 shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-amber-500/10 border border-amber-500/30 rounded-lg text-amber-400">
              <Wrench className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-slate-100">Auto Bug Fixer & Self-Healing Guard</h3>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30 flex items-center gap-1">
                  <Sparkles className="w-3 h-3 text-amber-300" /> 1-CLICK REPAIR
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Detects URL syntax flaws, Cloudflare 403 bot blocks, dead proxies, and redirect bottlenecks automatically.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-100 hover:bg-slate-800 rounded-lg transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Health Score & Diagnostics Summary Bar */}
        <div className="px-5 py-3.5 bg-slate-950/70 border-b border-slate-800 flex flex-wrap items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-4">
            <div className={`px-3 py-1.5 rounded-lg border flex items-center gap-2 font-mono font-bold text-sm ${getScoreColor(report.healthScore)}`}>
              {report.healthScore >= 90 ? (
                <ShieldCheck className="w-4 h-4" />
              ) : report.healthScore >= 60 ? (
                <AlertTriangle className="w-4 h-4" />
              ) : (
                <ShieldAlert className="w-4 h-4" />
              )}
              <span>Health Score: {report.healthScore}/100</span>
            </div>

            <div className="text-xs text-slate-400">
              <span className="font-semibold text-slate-200">
                {report.issues.length === 0
                  ? 'All Systems Optimal • 0 Bugs Detected'
                  : `${report.issues.length} Issue${report.issues.length > 1 ? 's' : ''} Identified`}
              </span>
              <span className="text-slate-500 block text-[11px]">
                Diagnostics verified at {report.scannedAt}
              </span>
            </div>
          </div>

          {/* Continuous Auto-Heal Toggle */}
          <div className="flex items-center gap-2.5 bg-slate-900 px-3 py-1.5 rounded-lg border border-slate-800">
            <span className="text-xs text-slate-300 font-semibold flex items-center gap-1.5">
              <Zap className="w-3.5 h-3.5 text-yellow-400" />
              <span>Auto-Heal Guard:</span>
            </span>
            <button
              type="button"
              onClick={() => {
                const next = !autoHealEnabled;
                setAutoHealEnabled(next);
                onAddLog(
                  `🛡️ Auto-Heal Guard ${next ? 'ENABLED: Failed sessions will auto-swap dead proxies & retry' : 'DISABLED'}`,
                  next ? 'success' : 'info'
                );
              }}
              className={`px-2.5 py-0.5 rounded text-[11px] font-bold transition cursor-pointer border ${
                autoHealEnabled
                  ? 'bg-emerald-600/30 text-emerald-300 border-emerald-500/50'
                  : 'bg-slate-800 text-slate-400 border-slate-700'
              }`}
            >
              {autoHealEnabled ? 'ACTIVE (ON)' : 'OFF'}
            </button>
          </div>
        </div>

        {/* Content Body: Identified Issues or Success State */}
        <div className="p-5 overflow-y-auto flex-1 space-y-3.5">
          {fixResults && fixResults.length > 0 && (
            <div className="p-4 bg-emerald-950/30 border border-emerald-800/40 rounded-xl space-y-2 mb-4 animate-fadeIn">
              <div className="flex items-center gap-2 text-emerald-300 text-xs font-bold">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                <span>Auto-Repairs Successfully Executed ({fixResults.length})</span>
              </div>
              <ul className="text-xs text-slate-300 space-y-1.5 pl-6 list-disc">
                {fixResults.map((r, i) => (
                  <li key={i}>
                    <strong className="text-slate-100">{r.title}:</strong> {r.actionTaken}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {report.issues.length === 0 ? (
            <div className="text-center py-12 space-y-3">
              <div className="w-12 h-12 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 flex items-center justify-center mx-auto">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <h4 className="text-sm font-bold text-slate-100">Zero System Bugs Detected!</h4>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Target URL formatting is clean, proxy routing is operational, anti-bot user-agent emulation is verified, and all test sessions are ready for launch.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Action Items & Detected Vulnerabilities ({report.issues.length})
              </h4>

              {report.issues.map((issue) => {
                const isCritical = issue.severity === 'critical';
                const isWarning = issue.severity === 'warning';

                return (
                  <div
                    key={issue.id}
                    className={`p-3.5 rounded-lg border transition ${
                      isCritical
                        ? 'bg-red-950/20 border-red-900/40 hover:border-red-850'
                        : isWarning
                        ? 'bg-amber-950/20 border-amber-900/40 hover:border-amber-850'
                        : 'bg-slate-950/60 border-slate-800'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-2.5">
                        <div className="mt-0.5">
                          {isCritical ? (
                            <ShieldAlert className="w-4 h-4 text-red-400" />
                          ) : isWarning ? (
                            <AlertTriangle className="w-4 h-4 text-amber-400" />
                          ) : (
                            <Info className="w-4 h-4 text-cyan-400" />
                          )}
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-slate-100">{issue.title}</span>
                            <span
                              className={`text-[10px] uppercase font-bold px-1.5 py-0.2 rounded border ${
                                isCritical
                                  ? 'bg-red-500/20 text-red-300 border-red-500/30'
                                  : isWarning
                                  ? 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                                  : 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30'
                              }`}
                            >
                              {issue.category}
                            </span>
                          </div>
                          <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                            {issue.description}
                          </p>

                          <div className="mt-2 text-xs flex items-center gap-1.5 text-emerald-400">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              <strong>Auto-Fix Action:</strong> {issue.autoFixDescription}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-slate-800 bg-slate-900/90 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="text-xs text-slate-400 flex items-center gap-2">
            <Sliders className="w-3.5 h-3.5 text-blue-400" />
            <span>Continuous background monitoring active</span>
          </div>

          <div className="flex items-center gap-2">
            {report.issues.length > 0 && (
              <button
                id="btn-execute-auto-fix"
                type="button"
                onClick={handleRunAutoFix}
                disabled={isFixing}
                className="px-4 py-2 bg-gradient-to-r from-amber-600 to-emerald-600 hover:from-amber-500 hover:to-emerald-500 text-white text-xs font-bold rounded-lg transition flex items-center gap-1.5 cursor-pointer shadow-md shadow-amber-950/40 disabled:opacity-50"
              >
                <Zap className={`w-3.5 h-3.5 text-yellow-300 ${isFixing ? 'animate-bounce' : ''}`} />
                <span>{isFixing ? 'Resolving Issues Automatically...' : '⚡ FIX ALL BUGS AUTOMATICALLY'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 bg-slate-800 hover:bg-slate-750 text-slate-300 text-xs font-medium rounded-lg transition cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
