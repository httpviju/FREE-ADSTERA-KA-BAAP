import React, { useState } from 'react';
import {
  Play,
  Square,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  Network,
  AlertCircle,
  CheckCircle2,
  ArrowRightLeft,
  ExternalLink,
  Github,
  Loader2,
  Sparkles,
  ShieldCheck,
  Globe,
  Radio,
  Zap,
  Wrench,
  Sliders,
  RefreshCw,
  Fingerprint,
  Server,
  Clock,
  Layers,
} from 'lucide-react';
import { ProxyConfig, RedirectConfig } from '../types';
import { validateUrl } from '../utils/tester';
import { fetchProxiesFromGitHub, GITHUB_PROXY_SOURCES } from '../utils/githubProxy';
import { getAvailableVpnCountries, getActiveVpnServers } from '../utils/freeVpn';
import { autoPickBestNodes, formatNodesAsMultiProxyList } from '../utils/autoFinder';
import { StormsiaDataset } from '../utils/stormsiaProxy';

interface ControlPanelProps {
  url: string;
  setUrl: (url: string) => void;
  numSessions: number;
  setNumSessions: (n: number) => void;
  duration: string;
  setDuration: (d: string) => void;
  proxy: ProxyConfig;
  setProxy: React.Dispatch<React.SetStateAction<ProxyConfig>>;
  redirectConfig: RedirectConfig;
  setRedirectConfig: React.Dispatch<React.SetStateAction<RedirectConfig>>;
  isRunning: boolean;
  onStart: () => void;
  onStopAll: () => void;
  onClear: () => void;
  onOpenFreeVpn?: () => void;
  onOpenAutoFinder?: () => void;
  onOpenAutoBugFixer?: () => void;
  autoHealEnabled?: boolean;
  setAutoHealEnabled?: (enabled: boolean) => void;
  diagnosticIssuesCount?: number;
  autoChangeIpOnStart?: boolean;
  setAutoChangeIpOnStart?: (enabled: boolean) => void;
  ipChangeCycle?: number;
  onManualRotateIps?: () => void;
  onOpenFootprintChanger?: () => void;
  autoRandomizeFootprintsOnStart?: boolean;
  setAutoRandomizeFootprintsOnStart?: (enabled: boolean) => void;
  stormsiaDataset?: StormsiaDataset | null;
  stormsiaUpdating?: boolean;
  stormsiaDaemonEnabled?: boolean;
  setStormsiaDaemonEnabled?: (enabled: boolean) => void;
  stormsiaCountdown?: string;
  onStormsiaOneClickUpdate?: () => void;
  onOpenStormsiaHub?: () => void;
  onInjectStormsiaTop100?: () => void;
  liveVpnCount?: number;
  autoRefreshEnabled?: boolean;
  setAutoRefreshEnabled?: (enabled: boolean) => void;
  autoRefreshIntervalSec?: 10 | 30;
  setAutoRefreshIntervalSec?: (sec: 10 | 30) => void;
  autoRefreshSecondsLeft?: number;
}

export const ControlPanel: React.FC<ControlPanelProps> = ({
  url,
  setUrl,
  numSessions,
  setNumSessions,
  duration,
  setDuration,
  proxy,
  setProxy,
  redirectConfig,
  setRedirectConfig,
  isRunning,
  onStart,
  onStopAll,
  onClear,
  onOpenFreeVpn,
  onOpenAutoFinder,
  onOpenAutoBugFixer,
  autoHealEnabled = true,
  setAutoHealEnabled,
  diagnosticIssuesCount = 0,
  autoChangeIpOnStart = true,
  setAutoChangeIpOnStart,
  ipChangeCycle = 1,
  onManualRotateIps,
  onOpenFootprintChanger,
  autoRandomizeFootprintsOnStart = true,
  setAutoRandomizeFootprintsOnStart,
  stormsiaDataset,
  stormsiaUpdating = false,
  stormsiaDaemonEnabled = true,
  setStormsiaDaemonEnabled,
  stormsiaCountdown = '10:00',
  onStormsiaOneClickUpdate,
  onOpenStormsiaHub,
  onInjectStormsiaTop100,
  liveVpnCount = 0,
  autoRefreshEnabled = true,
  setAutoRefreshEnabled,
  autoRefreshIntervalSec = 30,
  setAutoRefreshIntervalSec,
  autoRefreshSecondsLeft = 30,
}) => {
  const [showProxy, setShowProxy] = useState(false);
  const [showRedirectOptions, setShowRedirectOptions] = useState(true);
  const [selectedGitHubSource, setSelectedGitHubSource] = useState('stormsia');
  const [isFetchingGitHubProxies, setIsFetchingGitHubProxies] = useState(false);
  const [gitHubFetchStatus, setGitHubFetchStatus] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const urlCheck = validateUrl(url);
  const vpnCountries = getAvailableVpnCountries();
  const activeVpnTotal = liveVpnCount > 0 ? liveVpnCount : getActiveVpnServers().length;

  const handleQuickAutoApplyProxies = () => {
    const topNodes = autoPickBestNodes(Math.max(numSessions, 5));
    const formatted = formatNodesAsMultiProxyList(topNodes);
    setProxy((prev) => ({
      ...prev,
      mode: 'multi',
      multiProxyList: formatted,
      vpnMode: true,
      vpnSameForAll: false,
      autoFetchOnStart: false,
      vpnCountry: 'ALL',
    }));
    setShowProxy(true);
  };

  const handleFetchGitHubProxies = async () => {
    setIsFetchingGitHubProxies(true);
    setGitHubFetchStatus(null);
    try {
      const result = await fetchProxiesFromGitHub(selectedGitHubSource, Math.max(numSessions, 5));
      const textList = result.proxies.join('\n');
      setProxy((p) => ({
        ...p,
        mode: 'multi',
        vpnMode: false,
        vpnSameForAll: false,
        autoFetchOnStart: false,
        multiProxyList: textList,
      }));
      setGitHubFetchStatus(
        `✅ Loaded ${result.proxies.length} IPs from GitHub (${result.sourceName})`
      );
    } catch (err: any) {
      setGitHubFetchStatus(`Failed to load proxies: ${err?.message || 'Network error'}`);
    } finally {
      setIsFetchingGitHubProxies(false);
    }
  };

  const handleSessionChange = (val: string) => {
    let n = parseInt(val, 10);
    if (isNaN(n)) n = 1;
    if (n > 5) n = 5; // Enforce max 5 sessions limit
    if (n < 1) n = 1;
    setNumSessions(n);
  };

  const handleStart = (e: React.FormEvent) => {
    e.preventDefault();
    let effectiveUrl = (url || '').trim();
    if (!effectiveUrl) {
      effectiveUrl = 'https://example.com';
      setUrl('https://example.com');
    } else if (!effectiveUrl.startsWith('http://') && !effectiveUrl.startsWith('https://')) {
      effectiveUrl = 'https://' + effectiveUrl;
      setUrl(effectiveUrl);
    }
    const check = validateUrl(effectiveUrl);
    if (!check.valid) {
      setFormError(check.message || 'Please enter a valid public http:// or https:// URL.');
      return;
    }
    setFormError(null);
    onStart();
  };

  const quickPresets = [
    { label: 'BrowserLeaks JS (FP Test)', val: 'https://browserleaks.com/javascript' },
    { label: 'HTTPBin Headers', val: 'https://httpbin.org/headers' },
    { label: 'IP Check (HTTPBin)', val: 'https://httpbin.org/ip' },
    { label: 'Example.com', val: 'https://example.com' },
  ];

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 mb-6 shadow-xl">
      {formError && (
        <div className="mb-3 px-3.5 py-2.5 bg-rose-950/50 border border-rose-700/60 rounded-lg text-xs text-rose-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{formError}</span>
          </div>
          <button
            type="button"
            onClick={() => setFormError(null)}
            className="text-rose-300 hover:text-white font-bold px-1 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}
      <form onSubmit={handleStart} className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          {/* Target URL */}
          <div className="md:col-span-6 space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="target-url-input" className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Target Website URL
              </label>
              <div className="flex items-center gap-1.5">
                {url && (
                  urlCheck.valid ? (
                    <span className="text-[11px] text-emerald-400 flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" /> Valid
                    </span>
                  ) : (
                    <span className="text-[11px] text-rose-400 flex items-center gap-1">
                      <AlertCircle className="w-3 h-3" /> {urlCheck.message}
                    </span>
                  )
                )}
              </div>
            </div>
            <input
              id="target-url-input"
              type="text"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://example.com or https://httpbin.org/ip"
              disabled={isRunning}
              className={`w-full px-3.5 py-2.5 bg-slate-950 border rounded-lg text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-1 transition ${
                url && !urlCheck.valid
                  ? 'border-rose-500/60 focus:ring-rose-500'
                  : 'border-slate-800 focus:border-blue-500 focus:ring-blue-500'
              }`}
            />
            {/* Quick URL presets */}
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-[10px] text-slate-500 uppercase font-semibold">Presets:</span>
              {quickPresets.map((p) => (
                <button
                  key={p.val}
                  type="button"
                  disabled={isRunning}
                  onClick={() => setUrl(p.val)}
                  className="px-2 py-0.5 rounded text-[11px] bg-slate-800/80 hover:bg-slate-700 text-slate-300 transition"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* Number of Sessions (Max 5) */}
          <div className="md:col-span-2 space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="sessions-input" className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Sessions
              </label>
              <span className="text-[10px] text-blue-400 font-bold">Max 5</span>
            </div>
            <input
              id="sessions-input"
              type="number"
              min={1}
              max={5}
              value={numSessions}
              onChange={(e) => handleSessionChange(e.target.value)}
              disabled={isRunning}
              className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-100 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition font-mono tabular-nums text-center font-bold"
            />
            <div className="grid grid-cols-4 gap-1 pt-0.5">
              {[1, 2, 3, 5].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  disabled={isRunning}
                  onClick={() => setNumSessions(preset)}
                  className={`py-0.5 rounded text-[10px] font-mono font-bold transition cursor-pointer disabled:opacity-50 ${
                    numSessions === preset
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-800/80 hover:bg-slate-700 text-slate-300'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          {/* Test Duration */}
          <div className="md:col-span-2 space-y-1.5">
            <label htmlFor="duration-input" className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Duration (s)
            </label>
            <input
              id="duration-input"
              type="number"
              min={0}
              placeholder="Optional"
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
              disabled={isRunning}
              className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-100 placeholder-slate-600 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition font-mono text-center"
            />
          </div>

          {/* Action Buttons */}
          <div className="md:col-span-2 flex flex-col justify-end">
            <div className="flex items-center gap-2">
              {!isRunning ? (
                <button
                  id="btn-start-test"
                  type="submit"
                  className="flex-1 px-3 py-2.5 bg-gradient-to-r from-blue-600 via-indigo-600 to-cyan-600 hover:from-blue-500 hover:to-cyan-500 text-white font-bold rounded-lg text-sm transition flex items-center justify-center gap-1.5 shadow-lg shadow-blue-600/30 cursor-pointer border border-blue-400/40 active:scale-[0.98]"
                  title="Click to automatically start all options: Auto IP + Auto Footprint + Free VPN + Auto-Heal + Auto-Redirect"
                >
                  <Zap className="w-4 h-4 fill-yellow-300 text-yellow-300 animate-pulse" />
                  <span className="tracking-wide">START (ALL AUTO)</span>
                </button>
              ) : (
                <button
                  id="btn-stop-all"
                  type="button"
                  onClick={onStopAll}
                  className="flex-1 px-4 py-2.5 bg-rose-600 hover:bg-rose-500 text-white font-semibold rounded-lg text-sm transition flex items-center justify-center gap-1.5 shadow-md shadow-rose-600/20 cursor-pointer animate-pulse"
                >
                  <Square className="w-4 h-4 fill-white" />
                  <span>STOP ALL</span>
                </button>
              )}

              <button
                id="btn-clear-data"
                type="button"
                onClick={onClear}
                disabled={isRunning}
                className="px-3 py-2.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-300 rounded-lg text-sm transition flex items-center justify-center cursor-pointer"
                title="Clear session state and logs"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>
            {!isRunning && (
              <div className="flex flex-col gap-1 pt-1.5 text-center">
                <div className="text-[10px] text-cyan-300 font-bold flex items-center justify-center gap-1 font-mono">
                  <Sparkles className="w-3 h-3 text-yellow-400 animate-pulse" />
                  <span>Sabhi Options Auto-Start Honge</span>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-1 text-[9px] font-semibold">
                  <span className="text-cyan-300 bg-cyan-950/80 px-1.5 py-0.2 rounded border border-cyan-800/60 shadow-xs" title="Auto IP Changer">
                    🔄 IP
                  </span>
                  <span className="text-purple-300 bg-purple-950/80 px-1.5 py-0.2 rounded border border-purple-800/60 shadow-xs" title="Auto Footprint Changer">
                    🎭 Footprint
                  </span>
                  <span className="text-emerald-300 bg-emerald-950/80 px-1.5 py-0.2 rounded border border-emerald-800/60 shadow-xs" title="Free VPN Relay">
                    🛡️ VPN
                  </span>
                  <span className="text-amber-300 bg-amber-950/80 px-1.5 py-0.2 rounded border border-amber-800/60 shadow-xs" title="Auto-Bug Fixer & Healer">
                    🔧 Heal
                  </span>
                  <span className="text-blue-300 bg-blue-950/80 px-1.5 py-0.2 rounded border border-blue-800/60 shadow-xs" title="Redirect Auto-Follow">
                    🔀 Redirect
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ⚡ Auto Finder & Auto Bug Fixer & Auto IP Changer Smart Action Bar */}
        <div className="p-3 bg-gradient-to-r from-blue-950/40 via-cyan-950/30 to-slate-900 border border-cyan-850/50 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-md shadow-cyan-950/20">
          <div className="flex flex-wrap items-center gap-2.5">
            {onOpenAutoFinder && (
              <button
                type="button"
                onClick={onOpenAutoFinder}
                className="px-3 py-1.5 rounded-lg text-xs font-bold bg-cyan-600/25 hover:bg-cyan-600/35 text-cyan-300 border border-cyan-500/40 transition flex items-center gap-1.5 cursor-pointer shadow-sm shadow-cyan-900/40"
                title="Open Auto Finder to crawl, benchmark and test live proxies & VPNs"
              >
                <Zap className="w-3.5 h-3.5 text-cyan-400 animate-pulse" />
                <span>Auto Finder (VPN & Proxies)</span>
              </button>
            )}

            {onOpenAutoBugFixer && (
              <button
                type="button"
                onClick={onOpenAutoBugFixer}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer border ${
                  diagnosticIssuesCount > 0
                    ? 'bg-amber-600/25 hover:bg-amber-600/35 text-amber-300 border-amber-500/50 animate-pulse shadow-sm shadow-amber-900/40'
                    : 'bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border-emerald-500/40'
                }`}
                title="Scan and auto-repair URL, bot block, proxy, and redirect bugs"
              >
                <Wrench className="w-3.5 h-3.5" />
                <span>
                  {diagnosticIssuesCount > 0
                    ? `Auto Bug Fixer (${diagnosticIssuesCount} Fixes)`
                    : 'Auto Bug Fixer (1-Click)'}
                </span>
              </button>
            )}

            {onOpenFootprintChanger && (
              <button
                type="button"
                onClick={onOpenFootprintChanger}
                className="px-2.5 py-1.5 text-xs font-bold text-purple-300 bg-purple-950/50 hover:bg-purple-900/60 border border-purple-600/50 rounded-lg transition flex items-center gap-1.5 cursor-pointer shadow-sm shadow-purple-950/40"
                title="Inspect, customize & randomize browser footprints (User-Agent, GPU, CPU, RAM, Viewport)"
              >
                <Fingerprint className="w-3.5 h-3.5 text-purple-400" />
                <span>Footprint Changer</span>
              </button>
            )}

            {onManualRotateIps && (
              <button
                type="button"
                onClick={onManualRotateIps}
                className="px-2.5 py-1.5 text-xs font-bold text-cyan-300 bg-cyan-950/50 hover:bg-cyan-900/60 border border-cyan-600/50 rounded-lg transition flex items-center gap-1.5 cursor-pointer shadow-sm shadow-cyan-950/40"
                title={`Force rotate fresh IPs across all ${numSessions} sessions right now`}
              >
                <RefreshCw className="w-3.5 h-3.5 text-cyan-400" />
                <span>Rotate IPs Now</span>
                <span className="text-[10px] px-1.5 py-0.2 bg-cyan-500/20 text-cyan-200 rounded font-mono font-bold">
                  Cycle #{ipChangeCycle || 1}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={handleQuickAutoApplyProxies}
              className="px-2.5 py-1.5 text-xs font-semibold text-emerald-300 bg-emerald-950/40 hover:bg-emerald-900/50 border border-emerald-700/50 rounded-lg transition flex items-center gap-1.5 cursor-pointer"
              title="Instantly inject up to 5 lowest ping verified proxies & VPN nodes"
            >
              <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
              <span>Auto-Fill 5 Fastest IPs</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* 🔄 Auto IP Changer on Start Switch */}
            {setAutoChangeIpOnStart && (
              <label className="flex items-center gap-2 cursor-pointer select-none bg-slate-950/80 px-2.5 py-1.5 rounded-lg border border-cyan-800/60 shadow-sm shadow-cyan-950/40" title="Har Start Button ke baad sabhi sessions ke IPs automatically rotate honge">
                <input
                  type="checkbox"
                  checked={autoChangeIpOnStart}
                  onChange={(e) => setAutoChangeIpOnStart(e.target.checked)}
                  className="w-4 h-4 rounded text-cyan-500 focus:ring-cyan-400 bg-slate-900 border-slate-700 cursor-pointer"
                />
                <span className={`text-xs font-bold flex items-center gap-1.5 ${autoChangeIpOnStart ? 'text-cyan-300' : 'text-slate-400'}`}>
                  <RefreshCw className={`w-3 h-3 ${autoChangeIpOnStart ? 'text-cyan-400' : 'text-slate-500'}`} />
                  <span>Auto IP: {autoChangeIpOnStart ? 'ON' : 'OFF'}</span>
                  <span className="text-[10px] px-1.5 py-0.2 rounded bg-cyan-500/20 text-cyan-200 font-normal">
                    (New IP)
                  </span>
                </span>
              </label>
            )}

            {/* 🎭 Auto Footprint Randomizer on Start Switch */}
            {setAutoRandomizeFootprintsOnStart && (
              <label className="flex items-center gap-2 cursor-pointer select-none bg-slate-950/80 px-2.5 py-1.5 rounded-lg border border-purple-800/60 shadow-sm shadow-purple-950/40" title="Har Start Button ke baad har session ka browser footprint (OS, GPU, RAM, Cores) automatically change hoga">
                <input
                  type="checkbox"
                  checked={autoRandomizeFootprintsOnStart}
                  onChange={(e) => setAutoRandomizeFootprintsOnStart(e.target.checked)}
                  className="w-4 h-4 rounded text-purple-500 focus:ring-purple-400 bg-slate-900 border-slate-700 cursor-pointer"
                />
                <span className={`text-xs font-bold flex items-center gap-1.5 ${autoRandomizeFootprintsOnStart ? 'text-purple-300' : 'text-slate-400'}`}>
                  <Fingerprint className={`w-3 h-3 ${autoRandomizeFootprintsOnStart ? 'text-purple-400' : 'text-slate-500'}`} />
                  <span>Auto Footprint: {autoRandomizeFootprintsOnStart ? 'ON' : 'OFF'}</span>
                  <span className="text-[10px] px-1.5 py-0.2 rounded bg-purple-500/20 text-purple-200 font-normal">
                    (Har Start Par Naya Device)
                  </span>
                </span>
              </label>
            )}

            {/* Auto-Refresh Timer (OFF / 10s / 30s) */}
            {setAutoRefreshEnabled && setAutoRefreshIntervalSec && (
              <div
                className={`flex items-center gap-1.5 bg-slate-950/85 px-2 py-1 rounded-lg border ${
                  autoRefreshEnabled ? 'border-amber-500/60 shadow-sm shadow-amber-950/40' : 'border-slate-750'
                }`}
                title="Automatically refresh all active sessions every 10 or 30 seconds"
              >
                <Clock className={`w-3.5 h-3.5 shrink-0 ${autoRefreshEnabled ? 'text-amber-400 animate-pulse' : 'text-slate-500'}`} />
                <span className="text-[11px] font-bold text-slate-200 whitespace-nowrap">Auto Refresh:</span>
                <div className="flex items-center bg-slate-900 rounded p-0.5 border border-slate-800">
                  <button
                    type="button"
                    onClick={() => setAutoRefreshEnabled(false)}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold transition cursor-pointer ${
                      !autoRefreshEnabled
                        ? 'bg-slate-700 text-slate-100'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    OFF
                  </button>
                  {([10, 30] as const).map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => {
                        setAutoRefreshIntervalSec(sec);
                        setAutoRefreshEnabled(true);
                      }}
                      className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold transition cursor-pointer ${
                        autoRefreshEnabled && autoRefreshIntervalSec === sec
                          ? 'bg-amber-500 text-slate-950'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {sec}s
                    </button>
                  ))}
                </div>
                {autoRefreshEnabled && (
                  <span className="text-[10px] font-mono tabular-nums font-bold text-amber-300 px-1 min-w-[34px] text-center">
                    {isRunning ? '...' : `${autoRefreshSecondsLeft}s`}
                  </span>
                )}
              </div>
            )}

            {/* Continuous Auto-Heal Switch */}
            {setAutoHealEnabled && (
              <label className="flex items-center gap-2 cursor-pointer select-none bg-slate-950/70 px-2.5 py-1.5 rounded-lg border border-slate-750">
                <input
                  type="checkbox"
                  checked={autoHealEnabled}
                  onChange={(e) => setAutoHealEnabled(e.target.checked)}
                  className="w-4 h-4 rounded text-emerald-500 focus:ring-emerald-400 bg-slate-900 border-slate-700 cursor-pointer"
                />
                <span className={`text-xs font-bold ${autoHealEnabled ? 'text-emerald-300' : 'text-slate-400'}`}>
                  {autoHealEnabled ? '🛡️ Auto-Heal: ON' : '🛡️ Auto-Heal: OFF'}
                </span>
              </label>
            )}
          </div>
        </div>

        {/* 🛡️ Free VPN & Geo-Relay Network Banner */}
        <div className="p-3 bg-gradient-to-r from-emerald-950/40 via-slate-900 to-slate-900 border border-emerald-800/40 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-2.5">
            <span className="p-1.5 rounded-lg bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 shrink-0 mt-0.5 sm:mt-0">
              <ShieldCheck className="w-4 h-4" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-slate-100 flex items-center gap-1.5">
                  <span>🛡️ Free VPN Relay Network</span>
                  <span className="text-[10px] px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-semibold uppercase">
                    100% Free
                  </span>
                </span>
                {proxy.vpnMode && (
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-mono flex items-center gap-1">
                    <Radio className="w-3 h-3 text-emerald-400 animate-pulse" />
                    <span>
                      {proxy.vpnSameForAll !== false
                        ? `Single VPN (All ${numSessions}): ${proxy.server || (proxy.vpnCountry === 'ALL' || !proxy.vpnCountry ? 'Fastest Live Relay' : proxy.vpnCountry)}`
                        : `Active: ${proxy.vpnCountry === 'ALL' || !proxy.vpnCountry ? 'Global Multi-Region' : `${proxy.vpnCountry} Lockdown`}`}
                    </span>
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {proxy.vpnSameForAll !== false
                  ? `Har ek session (01–${numSessions}) me SAME ek hi verified Free VPN relay use hoga. Server badalne ke liye Live Relays & Ports kholen.`
                  : 'Masks your actual IP and routes each session through verified public Free VPN relays.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            {/* Same Single VPN for All Sessions Toggle */}
            {proxy.vpnMode && (
              <label
                className="flex items-center gap-1.5 cursor-pointer select-none bg-slate-900/90 px-2.5 py-1.5 rounded-lg border border-emerald-700/50 hover:border-emerald-500/70 transition"
                title="ON rakhne par sabhi 5 sessions me ek hi VPN IP use hoga"
              >
                <input
                  type="checkbox"
                  checked={proxy.vpnSameForAll !== false}
                  onChange={(e) =>
                    setProxy((prev) => ({
                      ...prev,
                      vpnSameForAll: e.target.checked,
                      mode: e.target.checked ? 'single' : 'multi',
                    }))
                  }
                  disabled={isRunning}
                  className="w-3.5 h-3.5 rounded text-emerald-500 focus:ring-emerald-400 bg-slate-950 border-slate-700 cursor-pointer"
                />
                <span className={`text-xs font-bold whitespace-nowrap ${proxy.vpnSameForAll !== false ? 'text-emerald-300' : 'text-slate-400'}`}>
                  Same VPN (All {numSessions})
                </span>
              </label>
            )}

            {/* Country Selector for VPN */}
            {proxy.vpnMode && (
              <select
                value={proxy.vpnCountry || 'ALL'}
                onChange={(e) =>
                  setProxy((prev) => ({
                    ...prev,
                    vpnCountry: e.target.value,
                    vpnServerId: undefined,
                  }))
                }
                disabled={isRunning}
                className="bg-slate-900 border border-slate-700 text-slate-200 text-xs rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-emerald-500"
              >
                <option value="ALL">🌍 Fastest Single VPN (All)</option>
                {vpnCountries.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.flag} {c.name} ({c.count})
                  </option>
                ))}
              </select>
            )}

            {/* Open Full Free VPN Modal */}
            {onOpenFreeVpn && (
              <>
                <button
                  type="button"
                  onClick={onOpenFreeVpn}
                  className="px-2.5 py-1.5 text-xs font-semibold text-emerald-300 bg-emerald-950/50 hover:bg-emerald-900/60 border border-emerald-700/50 rounded-lg transition flex items-center gap-1.5 cursor-pointer"
                  title="Browse live port-verified VPN relays & open Port Scanner"
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>Live Relays & Ports ({activeVpnTotal})</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenFreeVpn}
                  className="px-2.5 py-1.5 text-xs font-semibold text-cyan-300 bg-cyan-950/40 hover:bg-cyan-900/50 border border-cyan-700/50 rounded-lg transition flex items-center gap-1.5 cursor-pointer"
                  title="Verify Live IP, DNS and Leak Protection"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Verify IP & Leaks</span>
                </button>
              </>
            )}

            {/* Toggle Free VPN ON / OFF */}
            <label className="flex items-center gap-2 cursor-pointer select-none bg-slate-900/90 px-3 py-1.5 rounded-lg border border-slate-700 hover:border-slate-600 transition">
              <input
                type="checkbox"
                checked={!!proxy.vpnMode}
                onChange={(e) =>
                  setProxy((prev) => ({
                    ...prev,
                    vpnMode: e.target.checked,
                    vpnSameForAll: prev.vpnSameForAll !== false,
                    autoFetchOnStart: e.target.checked ? false : prev.autoFetchOnStart,
                    mode: e.target.checked ? (prev.vpnSameForAll !== false ? 'single' : 'multi') : prev.mode,
                  }))
                }
                disabled={isRunning}
                className="w-4 h-4 rounded text-emerald-500 focus:ring-emerald-400 bg-slate-950 border-slate-700 cursor-pointer"
              />
              <span
                className={`text-xs font-bold ${
                  proxy.vpnMode ? 'text-emerald-300' : 'text-slate-400'
                }`}
              >
                {proxy.vpnMode ? '🛡️ Free VPN: ON' : '🛡️ Free VPN: OFF'}
              </span>
            </label>
          </div>
        </div>

        {/* ⚡ Auto-Fetch Proxies on Start Banner */}
        <div className="p-3 bg-gradient-to-r from-cyan-950/40 via-blue-950/30 to-slate-900 border border-cyan-800/40 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <span className="p-1 rounded-md bg-cyan-500/20 text-cyan-300">
              <Sparkles className="w-4 h-4" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-100">
                  ⚡ Auto-Fetch Proxy on Start (Har Tab Me Alag IP)
                </span>
                <span className="text-[10px] px-1.5 py-0.2 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 font-semibold uppercase">
                  Automatic
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                START button dabane par GitHub se fresh proxies auto-fetch hongi aur har session tab ko alag IP assign hogi.
              </p>
            </div>
          </div>

          <label className="flex items-center gap-2 cursor-pointer select-none self-start sm:self-auto bg-slate-900/80 px-3 py-1.5 rounded-lg border border-slate-700">
            <input
              type="checkbox"
              checked={proxy.autoFetchOnStart !== false}
              onChange={(e) =>
                setProxy((prev) => ({
                  ...prev,
                  autoFetchOnStart: e.target.checked,
                  vpnMode: e.target.checked ? false : prev.vpnMode,
                  vpnSameForAll: e.target.checked ? false : prev.vpnSameForAll,
                  mode: e.target.checked ? 'multi' : prev.mode,
                }))
              }
              disabled={isRunning}
              className="w-4 h-4 rounded text-cyan-500 focus:ring-cyan-400 bg-slate-950 border-slate-700 cursor-pointer"
            />
            <span
              className={`text-xs font-bold ${
                proxy.autoFetchOnStart !== false ? 'text-cyan-300' : 'text-slate-400'
              }`}
            >
              {proxy.autoFetchOnStart !== false ? '✅ Auto Proxy: ON' : '❌ Auto Proxy: OFF'}
            </span>
          </label>
        </div>

        {/* StormsIA Auto-Proxy Fetcher & 10-Min Refresh Daemon Bar */}
        {onOpenStormsiaHub && (
          <div className="p-3.5 bg-slate-950/75 border border-emerald-800/45 rounded-lg flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Server className="w-4 h-4 text-emerald-400 shrink-0" />
                <span className="text-xs font-semibold text-slate-100">
                  StormsIA Auto-Proxy Fetcher & 10-Min Daemon
                </span>
                <span className="text-[11px] text-slate-400 font-mono tabular-nums">
                  {stormsiaDataset
                    ? `${stormsiaDataset.stats.all.toLocaleString()} Working · ${stormsiaDataset.stats.http.toLocaleString()} HTTP · ${stormsiaDataset.stats.socks5.toLocaleString()} SOCKS5 · ${stormsiaDataset.stats.uniqueIpPort.toLocaleString()} IP:Port`
                    : 'Loading live proxy feed...'}
                </span>
              </div>
              <div className="text-[11px] text-slate-400 flex flex-wrap items-center gap-2">
                <span>
                  Last Updated:{' '}
                  <span className="font-mono tabular-nums text-slate-300">
                    {stormsiaDataset?.formattedTime || 'Syncing...'}
                  </span>
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 font-mono tabular-nums text-emerald-400">
                  <Clock className="w-3 h-3" />
                  {stormsiaDaemonEnabled ? `Daemon Active (Next: ${stormsiaCountdown})` : 'Daemon Paused'}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {onStormsiaOneClickUpdate && (
                <button
                  type="button"
                  onClick={onStormsiaOneClickUpdate}
                  disabled={stormsiaUpdating}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  title="1-Click Update: Instantly fetch fresh working_proxies, HTTP, SOCKS4, SOCKS5 & JSON"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${stormsiaUpdating ? 'animate-spin' : ''}`} />
                  <span>{stormsiaUpdating ? 'Updating...' : '1-Click Update Proxies'}</span>
                </button>
              )}

              {onInjectStormsiaTop100 && (
                <button
                  type="button"
                  onClick={onInjectStormsiaTop100}
                  disabled={!stormsiaDataset || stormsiaDataset.stats.all === 0}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-600/20 hover:bg-blue-600/35 disabled:opacity-50 text-blue-300 border border-blue-500/40 transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  title={`Inject up to ${Math.max(numSessions, 5)} live StormsIA HTTP proxies directly into the session pool`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>Inject {Math.max(numSessions, 5)} Live IPs</span>
                </button>
              )}

              {setStormsiaDaemonEnabled && (
                <label className="flex items-center gap-1.5 cursor-pointer select-none bg-slate-900 px-2.5 py-1.5 rounded-lg border border-slate-700 text-xs text-slate-200 whitespace-nowrap shrink-0">
                  <input
                    type="checkbox"
                    checked={stormsiaDaemonEnabled}
                    onChange={(e) => setStormsiaDaemonEnabled(e.target.checked)}
                    className="w-3.5 h-3.5 rounded text-emerald-500 bg-slate-950 border-slate-700 cursor-pointer"
                  />
                  <span>Auto Daemon</span>
                </label>
              )}

              <button
                type="button"
                onClick={onOpenStormsiaHub}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition cursor-pointer whitespace-nowrap shrink-0"
              >
                Open Proxy Hub & Tester
              </button>
            </div>
          </div>
        )}

        {/* Redirect Configuration Section */}
        <div className="pt-3 border-t border-slate-800/80">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setShowRedirectOptions(!showRedirectOptions)}
              className="flex items-center gap-2 text-xs font-medium text-slate-300 hover:text-slate-100 transition cursor-pointer"
            >
              <ArrowRightLeft className="w-3.5 h-3.5 text-cyan-400" />
              <span className="font-semibold">Redirect Handling & Destination Tracking (All Tabs)</span>
              {showRedirectOptions ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>

            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                redirectConfig.enabled
                  ? 'bg-cyan-500/10 text-cyan-400 border-cyan-500/30'
                  : 'bg-slate-800 text-slate-400 border-slate-700'
              }`}
            >
              {redirectConfig.enabled ? '🔀 Auto-Follow Active in All Tabs' : 'Disabled'}
            </span>
          </div>

          {showRedirectOptions && (
            <div className="mt-3 p-4 bg-slate-950/70 border border-slate-800/80 rounded-lg space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                {/* Enable Redirects Toggle */}
                <div className="sm:col-span-4">
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={redirectConfig.enabled}
                      onChange={(e) =>
                        setRedirectConfig((prev) => ({ ...prev, enabled: e.target.checked }))
                      }
                      disabled={isRunning}
                      className="w-4 h-4 rounded text-cyan-500 focus:ring-cyan-400 bg-slate-900 border-slate-700 cursor-pointer"
                    />
                    <span className="text-xs font-semibold text-slate-200">
                      Follow Redirects in All Sessions
                    </span>
                  </label>
                  <p className="text-[11px] text-slate-400 mt-1 pl-6">
                    Follows HTTP 301/302, meta refresh & client-side JavaScript redirects.
                  </p>
                </div>

                {/* Redirect Wait Time */}
                <div className="sm:col-span-3">
                  <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                    Redirect Wait Delay (sec)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={15}
                    value={redirectConfig.waitTime}
                    onChange={(e) =>
                      setRedirectConfig((prev) => ({
                        ...prev,
                        waitTime: Math.max(1, parseInt(e.target.value, 10) || 1),
                      }))
                    }
                    disabled={isRunning || !redirectConfig.enabled}
                    className="w-full px-3 py-1.5 bg-slate-900 border border-slate-800 rounded text-xs text-slate-100 font-mono focus:border-cyan-500 focus:outline-none"
                    placeholder="3"
                  />
                  <span className="text-[10px] text-slate-500">Allows ad / JS delays to fire</span>
                </div>

                {/* Follow Popup Tabs */}
                <div className="sm:col-span-5">
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={redirectConfig.followPopups}
                      onChange={(e) =>
                        setRedirectConfig((prev) => ({ ...prev, followPopups: e.target.checked }))
                      }
                      disabled={isRunning || !redirectConfig.enabled}
                      className="w-4 h-4 rounded text-cyan-500 focus:ring-cyan-400 bg-slate-900 border-slate-700 cursor-pointer"
                    />
                    <span className="text-xs font-semibold text-slate-200">
                      Capture Popup / New Window Redirects
                    </span>
                  </label>
                  <p className="text-[11px] text-slate-400 mt-1 pl-6">
                    If redirect opens via <code className="text-slate-300">window.open()</code>, switch to and capture the new tab.
                  </p>
                </div>
              </div>

              {/* Optional Custom Destination Override */}
              <div className="pt-2 border-t border-slate-800/60">
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-semibold text-slate-300">
                    Custom Destination Landing Override (Optional):
                  </label>
                  <span className="text-[10px] text-slate-500">
                    Leave blank for automatic redirection detection
                  </span>
                </div>
                <input
                  type="text"
                  placeholder="e.g. https://destination-landing-page.com/offer or leave blank for auto-detect"
                  value={redirectConfig.customDestination || ''}
                  onChange={(e) =>
                    setRedirectConfig((prev) => ({ ...prev, customDestination: e.target.value }))
                  }
                  disabled={isRunning || !redirectConfig.enabled}
                  className="w-full px-3 py-1.5 bg-slate-900 border border-slate-800 rounded text-xs text-slate-100 placeholder-slate-600 focus:border-cyan-500 focus:outline-none font-mono"
                />
              </div>
            </div>
          )}
        </div>

        {/* Optional Proxy Accordion */}
        <div className="pt-3 border-t border-slate-800/80">
          <button
            type="button"
            onClick={() => setShowProxy(!showProxy)}
            className="flex items-center gap-2 text-xs font-medium text-slate-400 hover:text-slate-200 transition"
          >
            <Network className="w-3.5 h-3.5 text-blue-400" />
            <span>Optional Proxy Configuration (Authorized Network/Location Testing)</span>
            {showProxy ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          {showProxy && (
            <div className="mt-3 p-4 bg-slate-950/70 border border-slate-800/80 rounded-lg space-y-3">
              {/* Proxy Mode Toggle */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-800">
                <span className="text-xs text-slate-300 font-semibold">Proxy Configuration Mode:</span>
                <div className="flex bg-slate-900 p-0.5 rounded-lg border border-slate-800 self-start sm:self-auto">
                  <button
                    type="button"
                    onClick={() => setProxy((p) => ({ ...p, mode: 'single' }))}
                    className={`px-3 py-1 text-xs font-semibold rounded-md transition ${
                      proxy.mode === 'single'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Single / Shared Proxy
                  </button>
                  <button
                    type="button"
                    onClick={() => setProxy((p) => ({ ...p, mode: 'multi' }))}
                    className={`px-3 py-1 text-xs font-semibold rounded-md transition ${
                      proxy.mode === 'multi'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Separate Proxy / IP per Session
                  </button>
                </div>
              </div>

              {/* GitHub Free Public Proxy One-Click Fetcher */}
              <div className="p-3 bg-gradient-to-r from-slate-900 via-slate-900/90 to-blue-950/40 border border-blue-900/40 rounded-lg space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Github className="w-4 h-4 text-slate-200" />
                    <span className="text-xs font-bold text-slate-200">
                      GitHub Public Proxy Integrator
                    </span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-300 border border-blue-500/30 font-medium">
                      Open Source
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {onOpenAutoFinder && (
                      <button
                        type="button"
                        onClick={onOpenAutoFinder}
                        className="px-3 py-1.5 bg-cyan-600/30 hover:bg-cyan-600/40 text-cyan-300 border border-cyan-500/40 text-xs font-semibold rounded-md transition flex items-center gap-1.5 cursor-pointer shadow-sm"
                        title="Open Auto Finder to scan 40+ proxy and VPN sources with latency benchmarks"
                      >
                        <Zap className="w-3.5 h-3.5 text-cyan-400 animate-pulse" />
                        <span>⚡ Launch Auto Finder</span>
                      </button>
                    )}
                    <select
                      value={selectedGitHubSource}
                      onChange={(e) => setSelectedGitHubSource(e.target.value)}
                      disabled={isRunning || isFetchingGitHubProxies}
                      className="bg-slate-950 border border-slate-700 text-slate-200 text-xs rounded px-2.5 py-1 focus:outline-none focus:border-blue-500"
                    >
                      {GITHUB_PROXY_SOURCES.map((src) => (
                        <option key={src.id} value={src.id}>
                          {src.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={handleFetchGitHubProxies}
                      disabled={isRunning || isFetchingGitHubProxies}
                      className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-semibold rounded-md transition flex items-center gap-1.5 shadow-sm shadow-blue-600/30 cursor-pointer"
                    >
                      {isFetchingGitHubProxies ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Fetching GitHub IPs...</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-3.5 h-3.5 text-yellow-300" />
                          <span>⚡ Fetch 5 IPs from GitHub</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {gitHubFetchStatus && (
                  <div className="text-[11px] text-emerald-400 bg-emerald-950/40 border border-emerald-800/50 rounded px-2.5 py-1 flex items-center gap-1.5 animate-fadeIn">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>{gitHubFetchStatus}</span>
                  </div>
                )}
                <div className="text-[10px] text-slate-400 flex items-center justify-between">
                  <span>
                    Auto-loads up to 5 distinct HTTP proxy IP endpoints directly from verified GitHub repositories to assign across Sessions 01 to 05.
                  </span>
                  <a
                    href={
                      GITHUB_PROXY_SOURCES.find((s) => s.id === selectedGitHubSource)?.repo ||
                      'https://github.com/monosans/proxy-list'
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-blue-400 hover:text-blue-300 inline-flex items-center gap-1 shrink-0 ml-2"
                  >
                    <span>View Repo</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>

              {proxy.mode === 'single' ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                      Proxy Endpoint (http://host:port)
                    </label>
                    <input
                      type="text"
                      placeholder="http://192.168.1.100:8080"
                      value={proxy.server}
                      onChange={(e) => setProxy((p) => ({ ...p, server: e.target.value }))}
                      disabled={isRunning}
                      className="w-full px-3 py-1.5 bg-slate-900 border border-slate-800 rounded text-xs text-slate-100 font-mono focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                      Username (Optional)
                    </label>
                    <input
                      type="text"
                      placeholder="user"
                      value={proxy.username || ''}
                      onChange={(e) => setProxy((p) => ({ ...p, username: e.target.value }))}
                      disabled={isRunning}
                      className="w-full px-3 py-1.5 bg-slate-900 border border-slate-800 rounded text-xs text-slate-100 font-mono focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                      Password (Optional)
                    </label>
                    <input
                      type="password"
                      placeholder="••••••••"
                      value={proxy.password || ''}
                      onChange={(e) => setProxy((p) => ({ ...p, password: e.target.value }))}
                      disabled={isRunning}
                      className="w-full px-3 py-1.5 bg-slate-900 border border-slate-800 rounded text-xs text-slate-100 font-mono focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-semibold text-slate-300">
                      IP / Proxy List (1 entry per line for Sessions 01 to 05):
                    </label>
                    <span className="text-[11px] text-blue-400 font-mono">
                      Line 1 = Session 01, Line 2 = Session 02...
                    </span>
                  </div>
                  <textarea
                    rows={4}
                    placeholder={`http://192.168.1.101:8080\nhttp://192.168.1.102:8080\nhttp://user:pass@10.0.0.1:3128\nhttp://10.0.0.2:3128`}
                    value={proxy.multiProxyList || ''}
                    onChange={(e) => setProxy((p) => ({ ...p, multiProxyList: e.target.value }))}
                    disabled={isRunning}
                    className="w-full p-2.5 bg-slate-900 border border-slate-800 rounded-lg text-xs text-slate-100 font-mono focus:border-blue-500 focus:outline-none placeholder-slate-600"
                  />
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>
                      Supports formats:{' '}
                      <code className="text-slate-300">http://host:port</code> or{' '}
                      <code className="text-slate-300">http://user:pass@host:port</code>
                    </span>
                    <span>
                      {(proxy.multiProxyList || '').split('\n').filter((l) => l.trim()).length} IP(s) entered
                    </span>
                  </div>
                </div>
              )}

              <div className="text-[11px] text-slate-500 pt-1 border-t border-slate-800/60">
                Leave empty to use your direct connection. Each session runs in an isolated context regardless.
              </div>
            </div>
          )}
        </div>
      </form>
    </div>
  );
};
