import React, { useMemo, useState } from 'react';
import {
  X,
  RefreshCw,
  Download,
  Copy,
  Check,
  Play,
  Terminal,
  FileCode2,
  BookOpen,
  Clock,
  CheckCircle2,
  XCircle,
  Search,
  Server,
  ArrowUpRight,
  Loader2,
  Layers,
  ShieldCheck,
} from 'lucide-react';
import { ProxyConfig } from '../types';
import {
  StormsiaDataset,
  LiveProxyTestResult,
  STORMSIA_TOOLKIT_SCRIPTS,
  testProxyEndpoint,
  buildLastUpdateStatusTxt,
  downloadTextFile,
} from '../utils/stormsiaProxy';

interface StormsiaProxyHubModalProps {
  isOpen: boolean;
  onClose: () => void;
  dataset: StormsiaDataset | null;
  isUpdating: boolean;
  updateError: string | null;
  onOneClickUpdate: () => Promise<void>;
  daemonEnabled: boolean;
  setDaemonEnabled: (enabled: boolean) => void;
  daemonIntervalSec: number;
  setDaemonIntervalSec: (sec: number) => void;
  daemonSecondsLeft: number;
  daemonAutoInject: boolean;
  setDaemonAutoInject: (enabled: boolean) => void;
  proxyConfig: ProxyConfig;
  setProxyConfig: React.Dispatch<React.SetStateAction<ProxyConfig>>;
  onInjectProxies: (proxies: string[], label: string) => void;
  onNotify?: (msg: string, level?: 'info' | 'success' | 'warning' | 'error') => void;
}

type HubTab = 'pool' | 'tester' | 'exports' | 'guide';
type PoolFilter = 'all' | 'http' | 'socks5' | 'socks4' | 'ipPortOnly';

function formatCountdown(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const StormsiaProxyHubModal: React.FC<StormsiaProxyHubModalProps> = ({
  isOpen,
  onClose,
  dataset,
  isUpdating,
  updateError,
  onOneClickUpdate,
  daemonEnabled,
  setDaemonEnabled,
  daemonIntervalSec,
  setDaemonIntervalSec,
  daemonSecondsLeft,
  daemonAutoInject,
  setDaemonAutoInject,
  setProxyConfig,
  onInjectProxies,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<HubTab>('pool');
  const [poolFilter, setPoolFilter] = useState<PoolFilter>('all');
  const [countryFilter, setCountryFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [visibleCount, setVisibleCount] = useState<number>(80);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Per-row live test states
  const [rowTests, setRowTests] = useState<Record<string, { testing: boolean; result?: LiveProxyTestResult }>>({});

  // Interactive Proxy Tester tab (mirrors use_proxy_example.py)
  const [testerType, setTesterType] = useState<'http' | 'socks5' | 'all'>('http');
  const [customProxyInput, setCustomProxyInput] = useState<string>('');
  const [isBatchTesting, setIsBatchTesting] = useState<boolean>(false);
  const [testerLogs, setTesterLogs] = useState<string[]>([
    '============================================================',
    ' Proxy Usage Demo (httpbin.org/ip live verification)',
    '============================================================',
    'Click "Test 5 Random Proxies" or enter a custom proxy below.',
  ]);
  const [verifiedWorkingProxies, setVerifiedWorkingProxies] = useState<LiveProxyTestResult[]>([]);

  // Scripts preview selector
  const [selectedScriptId, setSelectedScriptId] = useState<string>(STORMSIA_TOOLKIT_SCRIPTS[0].id);

  // Build unified searchable rows combining proxies.json metadata + raw protocol lists
  const metadataByIpPort = useMemo(() => {
    const map = new Map<
      string,
      { country: string; countryCode: string; city: string; latencyMs: number | null; asn: string; uptime: string }
    >();
    if (dataset?.detailed) {
      for (const item of dataset.detailed) {
        if (item.ipPort) {
          map.set(item.ipPort, {
            country: item.country,
            countryCode: item.countryCode,
            city: item.city,
            latencyMs: item.latencyMs,
            asn: item.asn,
            uptime: item.uptime,
          });
        }
      }
    }
    return map;
  }, [dataset]);

  const rawRows = useMemo(() => {
    if (!dataset) return [];
    const list =
      poolFilter === 'all'
        ? dataset.lists.all
        : poolFilter === 'http'
          ? dataset.lists.http
          : poolFilter === 'socks5'
            ? dataset.lists.socks5
            : poolFilter === 'socks4'
              ? dataset.lists.socks4
              : dataset.lists.ipPortOnly;

    return list.map((entry, idx) => {
      const protoMatch = entry.match(/^(https?|socks4|socks5):\/\//i);
      const protocol =
        poolFilter === 'ipPortOnly'
          ? 'ip:port'
          : protoMatch
            ? protoMatch[1].toLowerCase()
            : poolFilter === 'all'
              ? 'http'
              : poolFilter;
      const ipPort = entry.replace(/^(https?|socks4|socks5):\/\//i, '').trim();
      const meta = metadataByIpPort.get(ipPort);
      return {
        key: `${poolFilter}-${idx}-${entry}`,
        endpoint: entry,
        ipPort,
        protocol,
        country: meta?.country || 'Global',
        countryCode: meta?.countryCode || '',
        city: meta?.city || '',
        latencyMs: meta?.latencyMs ?? null,
        asn: meta?.asn || '',
        uptime: meta?.uptime || '',
      };
    });
  }, [dataset, poolFilter, metadataByIpPort]);

  const availableCountries = useMemo(() => {
    const set = new Set<string>();
    rawRows.forEach((r) => {
      if (r.country && r.country !== 'Global' && r.country !== 'Unknown') {
        set.add(r.country);
      }
    });
    return Array.from(set).sort();
  }, [rawRows]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rawRows.filter((row) => {
      if (countryFilter !== 'ALL' && row.country !== countryFilter) return false;
      if (q) {
        const hay = `${row.endpoint} ${row.country} ${row.city} ${row.asn} ${row.protocol}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rawRows, countryFilter, searchQuery]);

  if (!isOpen) return null;

  const copyText = (text: string, key: string, notifyLabel?: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
    if (notifyLabel && onNotify) {
      onNotify(notifyLabel, 'info');
    }
  };

  const handleTestRow = async (endpoint: string) => {
    setRowTests((prev) => ({ ...prev, [endpoint]: { testing: true } }));
    const result = await testProxyEndpoint(endpoint);
    setRowTests((prev) => ({ ...prev, [endpoint]: { testing: false, result } }));
    if (result.ok) {
      setVerifiedWorkingProxies((prev) => {
        if (prev.some((p) => p.proxy === result.proxy)) return prev;
        return [result, ...prev];
      });
    }
  };

  const handleUseSingleProxy = (endpoint: string) => {
    const formatted = /^(https?|socks4|socks5):\/\//i.test(endpoint) ? endpoint : `http://${endpoint}`;
    setProxyConfig((prev) => ({
      ...prev,
      mode: 'single',
      server: formatted,
      vpnMode: false,
      vpnSameForAll: false,
      autoFetchOnStart: false,
    }));
    if (onNotify) {
      onNotify(`Applied single proxy ${formatted} to test runner`, 'success');
    }
  };

  const handleInjectTopFiltered = (count = 100) => {
    const picked = filteredRows
      .slice(0, count)
      .map((r) => (/^(https?|socks4|socks5):\/\//i.test(r.endpoint) ? r.endpoint : `http://${r.endpoint}`));
    if (picked.length === 0) return;
    onInjectProxies(picked, `StormsIA ${poolFilter.toUpperCase()} (${picked.length} live proxies)`);
  };

  const handleRunRandom5Test = async () => {
    if (!dataset) return;
    const sourcePool =
      testerType === 'http'
        ? dataset.lists.http
        : testerType === 'socks5'
          ? dataset.lists.socks5
          : dataset.lists.all;

    if (sourcePool.length === 0) {
      setTesterLogs((prev) => [...prev, '[!] No proxies available in selected pool. Click 1-Click Update first.']);
      return;
    }

    setIsBatchTesting(true);
    setTesterLogs([
      '============================================================',
      ` Proxy Usage Demo (${testerType.toUpperCase()} pool: ${sourcePool.length} proxies)`,
      '============================================================',
      `Attempting live requests through 5 random ${testerType.toUpperCase()} proxies...`,
    ]);

    const shuffled = [...sourcePool].sort(() => Math.random() - 0.5).slice(0, 5);
    let foundWorking = false;

    for (let i = 0; i < shuffled.length; i++) {
      const candidate = shuffled[i];
      setTesterLogs((prev) => [...prev, `\n[+] Attempt ${i + 1}/5 — Testing proxy: ${candidate}`]);
      const res = await testProxyEndpoint(candidate);
      if (res.ok) {
        foundWorking = true;
        setVerifiedWorkingProxies((prev) => {
          if (prev.some((p) => p.proxy === res.proxy)) return prev;
          return [res, ...prev];
        });
        setTesterLogs((prev) => [
          ...prev,
          `[SUCCESS] Proxy connected in ${res.latencyMs ?? 0}ms!`,
          `Response: {"origin": "${res.detectedIp || res.host || 'verified'}"}`,
        ]);
      } else {
        setTesterLogs((prev) => [
          ...prev,
          `[FAILED] ${res.error || 'Connection error'} (${res.latencyMs ?? 0}ms)`,
        ]);
      }
    }

    setTesterLogs((prev) => [
      ...prev,
      '\n------------------------------------------------------------',
      foundWorking
        ? 'Completed batch check: Verified working proxy ready to apply.'
        : 'Completed 5 attempts. Free public proxies rotate fast — try again or switch protocol.',
    ]);
    setIsBatchTesting(false);
  };

  const handleRunCustomTest = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = customProxyInput.trim();
    if (!target) return;
    setIsBatchTesting(true);
    setTesterLogs((prev) => [...prev, `\n[+] Testing custom proxy: ${target}`]);
    const res = await testProxyEndpoint(target);
    if (res.ok) {
      setVerifiedWorkingProxies((prev) => {
        if (prev.some((p) => p.proxy === res.proxy)) return prev;
        return [res, ...prev];
      });
      setTesterLogs((prev) => [
        ...prev,
        `[SUCCESS] Proxy connected in ${res.latencyMs ?? 0}ms!`,
        `Response: {"origin": "${res.detectedIp || res.host || 'verified'}"}`,
      ]);
    } else {
      setTesterLogs((prev) => [...prev, `[FAILED] ${res.error || 'Unable to connect'} (${res.latencyMs ?? 0}ms)`]);
    }
    setIsBatchTesting(false);
  };

  const statusTxtContent = buildLastUpdateStatusTxt(dataset);
  const sampleLiveProxy = dataset?.lists.http[0] || dataset?.lists.all[0] || 'http://116.203.139.209:8080';
  const selectedScript = STORMSIA_TOOLKIT_SCRIPTS.find((s) => s.id === selectedScriptId) || STORMSIA_TOOLKIT_SCRIPTS[0];

  const exportFiles = [
    {
      filename: 'proxies_all.txt',
      label: 'All Working Proxies',
      desc: 'Combined HTTP, HTTPS, SOCKS4 & SOCKS5 endpoints',
      count: dataset?.stats.all ?? 0,
      content: (dataset?.lists.all || []).join('\n') + '\n',
      mime: 'text/plain;charset=utf-8',
    },
    {
      filename: 'proxies_http.txt',
      label: 'HTTP & HTTPS Proxies',
      desc: 'Standard web & requests library HTTP proxies',
      count: dataset?.stats.http ?? 0,
      content: (dataset?.lists.http || []).join('\n') + '\n',
      mime: 'text/plain;charset=utf-8',
    },
    {
      filename: 'proxies_socks5.txt',
      label: 'SOCKS5 Proxies',
      desc: 'High-anonymity SOCKS5 endpoints',
      count: dataset?.stats.socks5 ?? 0,
      content: (dataset?.lists.socks5 || []).join('\n') + '\n',
      mime: 'text/plain;charset=utf-8',
    },
    {
      filename: 'proxies_socks4.txt',
      label: 'SOCKS4 Proxies',
      desc: 'Lightweight SOCKS4 proxy list',
      count: dataset?.stats.socks4 ?? 0,
      content: (dataset?.lists.socks4 || []).join('\n') + '\n',
      mime: 'text/plain;charset=utf-8',
    },
    {
      filename: 'proxies_ip_port_only.txt',
      label: 'Raw IP:PORT Only',
      desc: 'Protocol-stripped list for AdsPower, Dolphin, GoLogin & scrapers',
      count: dataset?.stats.uniqueIpPort ?? 0,
      content: (dataset?.lists.ipPortOnly || []).join('\n') + '\n',
      mime: 'text/plain;charset=utf-8',
    },
    {
      filename: 'proxies.json',
      label: 'Full Metadata JSON',
      desc: 'Structured proxy objects with Country, Latency, ASN & Uptime',
      count: dataset?.stats.jsonCount ?? 0,
      content: JSON.stringify(dataset?.detailed || [], null, 2),
      mime: 'application/json;charset=utf-8',
    },
    {
      filename: 'last_update_status.txt',
      label: 'Last Update Status',
      desc: 'Timestamped summary report matching desktop fetcher output',
      count: 6,
      content: statusTxtContent + '\n',
      mime: 'text/plain;charset=utf-8',
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/85 backdrop-blur-sm">
      <div className="bg-slate-900 border border-slate-800 rounded-xl shadow-2xl w-full max-w-6xl h-[90vh] flex flex-col overflow-hidden">
        {/* Top Modal Header */}
        <div className="px-5 py-4 border-b border-slate-800 bg-slate-950/70 flex flex-wrap items-center justify-between gap-4 shrink-0">
          <div>
            <h2 className="text-base sm:text-lg font-semibold text-slate-100 tracking-tight">
              StormsIA Live Proxy Hub & Auto-Refresh Daemon
            </h2>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 mt-1">
              <span>Source: stormsia/proxy-list</span>
              <span aria-hidden="true">·</span>
              <span>
                Last Updated:{' '}
                <span className="font-mono tabular-nums text-slate-200">
                  {dataset?.formattedTime || 'Fetching...'}
                </span>
              </span>
              {dataset?.usedFallbackCdn && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-cyan-400">jsDelivr CDN Fallback</span>
                </>
              )}
              {dataset?.isOfflineFallback && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-amber-400">Curated Offline Pool</span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onOneClickUpdate}
              disabled={isUpdating}
              className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isUpdating ? 'animate-spin' : ''}`} />
              <span>{isUpdating ? 'Updating Proxies...' : '1-Click Update Proxies'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition cursor-pointer"
              aria-label="Close StormsIA Proxy Hub"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Status Summary Strip (mirrors last_update_status.txt) + Daemon Bar */}
        <div className="px-5 py-3 border-b border-slate-800 bg-slate-900 flex flex-col lg:flex-row lg:items-center justify-between gap-3 shrink-0">
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-4 text-xs">
            <div>
              <div className="text-slate-400">Total Working</div>
              <div className="text-base font-semibold font-mono tabular-nums text-emerald-400">
                {(dataset?.stats.all ?? 0).toLocaleString()}
              </div>
            </div>
            <div>
              <div className="text-slate-400">HTTP / HTTPS</div>
              <div className="text-base font-semibold font-mono tabular-nums text-blue-400">
                {(dataset?.stats.http ?? 0).toLocaleString()}
              </div>
            </div>
            <div>
              <div className="text-slate-400">SOCKS5</div>
              <div className="text-base font-semibold font-mono tabular-nums text-cyan-400">
                {(dataset?.stats.socks5 ?? 0).toLocaleString()}
              </div>
            </div>
            <div>
              <div className="text-slate-400">SOCKS4</div>
              <div className="text-base font-semibold font-mono tabular-nums text-slate-200">
                {(dataset?.stats.socks4 ?? 0).toLocaleString()}
              </div>
            </div>
            <div>
              <div className="text-slate-400">Unique IP:Port</div>
              <div className="text-base font-semibold font-mono tabular-nums text-slate-100">
                {(dataset?.stats.uniqueIpPort ?? 0).toLocaleString()}
              </div>
            </div>
          </div>

          {/* Auto-Refresh Daemon Control */}
          <div className="flex flex-wrap items-center gap-3 pt-2 lg:pt-0 border-t lg:border-t-0 border-slate-800">
            <label className="flex items-center gap-2 cursor-pointer select-none text-xs text-slate-200 whitespace-nowrap shrink-0">
              <input
                type="checkbox"
                checked={daemonEnabled}
                onChange={(e) => setDaemonEnabled(e.target.checked)}
                className="w-4 h-4 rounded bg-slate-950 border-slate-700 text-emerald-500 focus:ring-emerald-500 cursor-pointer"
              />
              <span className="font-medium">Auto-Refresh Daemon</span>
            </label>

            <select
              value={daemonIntervalSec}
              onChange={(e) => setDaemonIntervalSec(Number(e.target.value))}
              className="bg-slate-950 border border-slate-700 text-slate-200 text-xs rounded-md px-2 py-1.5 focus:outline-none focus:border-emerald-500"
              aria-label="Daemon refresh interval"
            >
              <option value={300}>Every 5 min</option>
              <option value={600}>Every 10 min (Default)</option>
              <option value={900}>Every 15 min</option>
              <option value={1800}>Every 30 min</option>
            </select>

            <div className="flex items-center gap-1.5 text-xs font-mono tabular-nums text-slate-300">
              <Clock className="w-3.5 h-3.5 text-emerald-400" />
              <span>{daemonEnabled ? `Next: ${formatCountdown(daemonSecondsLeft)}` : 'Paused'}</span>
            </div>

            <label
              className="flex items-center gap-1.5 cursor-pointer select-none text-xs text-slate-400 hover:text-slate-200 whitespace-nowrap shrink-0"
              title="Automatically update the multi-session proxy pool whenever the daemon refreshes"
            >
              <input
                type="checkbox"
                checked={daemonAutoInject}
                onChange={(e) => setDaemonAutoInject(e.target.checked)}
                className="w-3.5 h-3.5 rounded bg-slate-950 border-slate-700 text-blue-500 cursor-pointer"
              />
              <span>Auto-sync sessions</span>
            </label>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="px-5 py-2.5 border-b border-slate-800 bg-slate-950/50 flex items-center justify-between gap-3 overflow-x-auto shrink-0">
          <div className="flex items-center gap-1 p-1 bg-slate-950 rounded-lg border border-slate-800">
            <button
              type="button"
              onClick={() => setActiveTab('pool')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'pool' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Server className="w-3.5 h-3.5" />
              <span>Live Proxy Pool</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('tester')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'tester' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Terminal className="w-3.5 h-3.5" />
              <span>Live Proxy Tester</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('exports')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'exports' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <FileCode2 className="w-3.5 h-3.5" />
              <span>Exports & Desktop Scripts</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('guide')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'guide' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>How To Use Guide</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => handleInjectTopFiltered(100)}
            disabled={filteredRows.length === 0}
            className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Inject 100 Proxies to Sessions</span>
          </button>
        </div>

        {/* Error Alert if fetch failed */}
        {updateError && (
          <div className="px-5 py-2.5 bg-amber-950/50 border-b border-amber-800/60 text-xs text-amber-200 flex items-center justify-between shrink-0">
            <span>Notice: {updateError}</span>
            <button
              type="button"
              onClick={onOneClickUpdate}
              className="text-amber-300 underline hover:text-white cursor-pointer"
            >
              Retry Fetch
            </button>
          </div>
        )}

        {/* TAB 1: LIVE PROXY POOL */}
        {activeTab === 'pool' && (
          <div className="flex-1 flex flex-col overflow-hidden">
            {/* Filters Bar */}
            <div className="px-5 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0 bg-slate-900">
              <div className="flex flex-wrap items-center gap-2">
                {/* Protocol Filter Tabs */}
                <div className="flex items-center gap-1 p-0.5 bg-slate-950 rounded-lg border border-slate-800 text-xs">
                  {(
                    [
                      { id: 'all', label: `All (${dataset?.stats.all ?? 0})` },
                      { id: 'http', label: `HTTP (${dataset?.stats.http ?? 0})` },
                      { id: 'socks5', label: `SOCKS5 (${dataset?.stats.socks5 ?? 0})` },
                      { id: 'socks4', label: `SOCKS4 (${dataset?.stats.socks4 ?? 0})` },
                      { id: 'ipPortOnly', label: `IP:Port (${dataset?.stats.uniqueIpPort ?? 0})` },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setPoolFilter(item.id);
                        setVisibleCount(80);
                      }}
                      className={`px-2.5 py-1 rounded-md font-medium transition cursor-pointer whitespace-nowrap shrink-0 font-mono tabular-nums ${
                        poolFilter === item.id
                          ? 'bg-slate-800 text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                {/* Search Input */}
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setVisibleCount(80);
                    }}
                    placeholder="Search IP, country, ASN..."
                    className="pl-8 pr-3 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500 w-48 sm:w-56"
                  />
                </div>

                {/* Country Filter */}
                {availableCountries.length > 0 && (
                  <select
                    value={countryFilter}
                    onChange={(e) => setCountryFilter(e.target.value)}
                    className="bg-slate-950 border border-slate-800 text-slate-200 text-xs rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-blue-500 max-w-[160px]"
                  >
                    <option value="ALL">All Countries ({availableCountries.length})</option>
                    {availableCountries.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    copyText(
                      filteredRows.map((r) => r.endpoint).join('\n'),
                      'copy-filtered',
                      `Copied ${filteredRows.length} proxies to clipboard`
                    )
                  }
                  disabled={filteredRows.length === 0}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 border border-slate-700 transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  {copiedKey === 'copy-filtered' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>Copy Filtered ({filteredRows.length})</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    downloadTextFile(
                      poolFilter === 'ipPortOnly' ? 'proxies_ip_port_only.txt' : `proxies_${poolFilter}.txt`,
                      filteredRows.map((r) => r.endpoint).join('\n') + '\n'
                    )
                  }
                  disabled={filteredRows.length === 0}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 border border-slate-700 transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export .txt</span>
                </button>
              </div>
            </div>

            {/* Data Grid */}
            <div className="flex-1 overflow-auto">
              {isUpdating && !dataset ? (
                <div className="p-8 flex flex-col items-center justify-center text-slate-400 gap-2.5">
                  <Loader2 className="w-6 h-6 animate-spin text-emerald-400" />
                  <p className="text-sm text-slate-300">Fetching live proxy lists from stormsia/proxy-list...</p>
                </div>
              ) : filteredRows.length === 0 ? (
                <div className="p-12 text-center text-slate-400">
                  <p className="text-sm font-medium text-slate-200">No proxies match your current filter.</p>
                  <p className="text-xs text-slate-500 mt-1">
                    Try clearing the search query or clicking 1-Click Update Proxies.
                  </p>
                </div>
              ) : (
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 bg-slate-950 text-slate-400 border-b border-slate-800 z-10">
                    <tr>
                      <th className="py-2.5 px-4 font-medium">Proxy Endpoint</th>
                      <th className="py-2.5 px-3 font-medium">Protocol</th>
                      <th className="py-2.5 px-3 font-medium">Location / ASN</th>
                      <th className="py-2.5 px-3 font-medium text-right">Latency</th>
                      <th className="py-2.5 px-3 font-medium">Live Verification</th>
                      <th className="py-2.5 px-4 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {filteredRows.slice(0, visibleCount).map((row) => {
                      const testState = rowTests[row.endpoint];
                      return (
                        <tr key={row.key} className="hover:bg-slate-800/40 transition-colors">
                          <td className="py-2.5 px-4 font-mono tabular-nums text-slate-100">{row.endpoint}</td>
                          <td className="py-2.5 px-3 font-mono text-slate-300 uppercase">{row.protocol}</td>
                          <td className="py-2.5 px-3 text-slate-300 max-w-[240px] truncate">
                            {row.country}
                            {row.city ? ` · ${row.city}` : ''}
                            {row.asn ? ` · ${row.asn}` : ''}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-300">
                            {testState?.result?.latencyMs
                              ? `${testState.result.latencyMs} ms`
                              : row.latencyMs
                                ? `${row.latencyMs} ms`
                                : '—'}
                          </td>
                          <td className="py-2.5 px-3">
                            {testState?.testing ? (
                              <span className="inline-flex items-center gap-1.5 text-cyan-400">
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                Testing...
                              </span>
                            ) : testState?.result ? (
                              testState.result.ok ? (
                                <span className="inline-flex items-center gap-1.5 text-emerald-400 font-mono tabular-nums">
                                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                  OK ({testState.result.detectedIp || 'Reachable'})
                                </span>
                              ) : (
                                <span
                                  className="inline-flex items-center gap-1.5 text-rose-400 max-w-[190px] truncate"
                                  title={testState.result.error}
                                >
                                  <XCircle className="w-3.5 h-3.5 shrink-0" />
                                  {testState.result.error || 'Failed'}
                                </span>
                              )
                            ) : (
                              <span className="text-slate-500">Not tested</span>
                            )}
                          </td>
                          <td className="py-2.5 px-4 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleTestRow(row.endpoint)}
                                disabled={testState?.testing}
                                className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 transition cursor-pointer whitespace-nowrap"
                                title="Verify live connectivity through /api/test-proxy"
                              >
                                Test
                              </button>
                              <button
                                type="button"
                                onClick={() => copyText(row.endpoint, row.key)}
                                className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition cursor-pointer"
                                title="Copy proxy"
                              >
                                {copiedKey === row.key ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleUseSingleProxy(row.endpoint)}
                                className="px-2 py-1 rounded bg-blue-600/20 hover:bg-blue-600/35 text-blue-300 border border-blue-500/30 transition cursor-pointer whitespace-nowrap"
                                title="Apply as Single Proxy"
                              >
                                Use
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}

              {filteredRows.length > visibleCount && (
                <div className="p-4 flex justify-center border-t border-slate-800 bg-slate-950/40">
                  <button
                    type="button"
                    onClick={() => setVisibleCount((c) => c + 120)}
                    className="px-4 py-2 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition cursor-pointer"
                  >
                    Load More ({filteredRows.length - visibleCount} remaining)
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: LIVE PROXY TESTER (use_proxy_example.py) */}
        {activeTab === 'tester' && (
          <div className="flex-1 overflow-auto p-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-5 space-y-5">
              {/* Random 5 Tester */}
              <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-100">Rotating Proxy Runner (use_proxy_example.py)</h3>
                  <p className="text-xs text-slate-400 mt-1">
                    Picks 5 random proxies from the live pool and tests real connectivity against{' '}
                    <span className="font-mono text-slate-300">httpbin.org/ip</span> or SOCKS handshake.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <select
                    value={testerType}
                    onChange={(e) => setTesterType(e.target.value as 'http' | 'socks5' | 'all')}
                    disabled={isBatchTesting}
                    className="flex-1 bg-slate-900 border border-slate-700 text-slate-200 text-xs rounded-lg px-3 py-2 focus:outline-none focus:border-emerald-500"
                  >
                    <option value="http">HTTP / HTTPS Pool ({dataset?.stats.http ?? 0})</option>
                    <option value="socks5">SOCKS5 Pool ({dataset?.stats.socks5 ?? 0})</option>
                    <option value="all">All Working Pool ({dataset?.stats.all ?? 0})</option>
                  </select>

                  <button
                    type="button"
                    onClick={handleRunRandom5Test}
                    disabled={isBatchTesting || !dataset}
                    className="px-4 py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {isBatchTesting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                    <span>Test 5 Random</span>
                  </button>
                </div>
              </div>

              {/* Manual Single Proxy Test */}
              <form
                onSubmit={handleRunCustomTest}
                className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3"
              >
                <div>
                  <h3 className="text-sm font-semibold text-slate-100">Test Specific Proxy Endpoint</h3>
                  <p className="text-xs text-slate-400 mt-1">
                    Verify any public HTTP, SOCKS4, or SOCKS5 proxy address live.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={customProxyInput}
                    onChange={(e) => setCustomProxyInput(e.target.value)}
                    placeholder="http://116.203.139.209:8080"
                    className="flex-1 px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs font-mono text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500"
                  />
                  <button
                    type="submit"
                    disabled={isBatchTesting || !customProxyInput.trim()}
                    className="px-4 py-2 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white transition cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Run Check
                  </button>
                </div>
              </form>

              {/* Verified Working Proxies List */}
              <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-100">
                    Verified Working Proxies ({verifiedWorkingProxies.length})
                  </h3>
                  {verifiedWorkingProxies.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        onInjectProxies(
                          verifiedWorkingProxies.map((p) => p.proxy),
                          `Verified Working Proxies (${verifiedWorkingProxies.length})`
                        )
                      }
                      className="text-xs text-emerald-400 hover:text-emerald-300 font-medium cursor-pointer"
                    >
                      Inject All Verified
                    </button>
                  )}
                </div>

                {verifiedWorkingProxies.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Proxies that pass live verification will appear here ready for 1-click session injection.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-52 overflow-auto">
                    {verifiedWorkingProxies.map((item) => (
                      <div
                        key={item.proxy}
                        className="flex items-center justify-between gap-2 py-2 px-3 rounded-lg bg-slate-900 border border-slate-800 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-mono text-emerald-400 truncate">{item.proxy}</div>
                          <div className="text-slate-400 font-mono tabular-nums mt-0.5">
                            IP: {item.detectedIp || item.host} · {item.latencyMs ?? 0} ms
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleUseSingleProxy(item.proxy)}
                          className="px-2.5 py-1 rounded bg-emerald-600/20 hover:bg-emerald-600/35 text-emerald-300 border border-emerald-500/30 font-medium cursor-pointer shrink-0"
                        >
                          Apply
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Live Terminal Output */}
            <div className="lg:col-span-7 flex flex-col rounded-xl bg-slate-950 border border-slate-800 overflow-hidden min-h-[360px]">
              <div className="px-4 py-2.5 border-b border-slate-800 flex items-center justify-between text-xs text-slate-400">
                <div className="flex items-center gap-2 font-mono">
                  <Terminal className="w-3.5 h-3.5 text-emerald-400" />
                  <span>live_proxy_tester.log</span>
                </div>
                <button
                  type="button"
                  onClick={() => setTesterLogs(['Console cleared. Ready to test proxies.'])}
                  className="text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  Clear Output
                </button>
              </div>
              <pre className="flex-1 p-4 overflow-auto font-mono text-xs leading-relaxed text-slate-300 whitespace-pre-wrap">
                {testerLogs.join('\n')}
              </pre>
            </div>
          </div>
        )}

        {/* TAB 3: EXPORTS & DESKTOP SCRIPTS */}
        {activeTab === 'exports' && (
          <div className="flex-1 overflow-auto p-5 space-y-6">
            {/* Generated Live Proxy Files */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-100">Generated Proxy Lists & Status Report</h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Matches every file produced by <span className="font-mono text-slate-300">fetch_proxies.py</span>.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {exportFiles.map((file) => (
                  <div
                    key={file.filename}
                    className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-slate-100 truncate">
                          {file.filename}
                        </span>
                        <span className="font-mono tabular-nums text-xs text-emerald-400 shrink-0">
                          {file.count.toLocaleString()} lines
                        </span>
                      </div>
                      <div className="text-xs text-slate-400 mt-1">{file.desc}</div>
                    </div>

                    <div className="flex items-center gap-2 pt-2 border-t border-slate-800/80">
                      <button
                        type="button"
                        onClick={() => copyText(file.content, file.filename, `Copied ${file.filename}`)}
                        className="flex-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 transition flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        {copiedKey === file.filename ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedKey === file.filename ? 'Copied' : 'Copy'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadTextFile(file.filename, file.content, file.mime)}
                        className="flex-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white transition flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Desktop Automation Scripts (.bat + .py) */}
            <div className="pt-5 border-t border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-100">Windows & Python Local Automation Bundle</h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Inspect, copy, or download the local desktop scripts directly from this suite.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    STORMSIA_TOOLKIT_SCRIPTS.forEach((s, idx) => {
                      setTimeout(() => downloadTextFile(s.filename, s.content), idx * 200);
                    });
                    if (onNotify) onNotify('Downloading all 5 desktop automation scripts...', 'success');
                  }}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 transition flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download All Scripts</span>
                </button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <div className="lg:col-span-4 space-y-2">
                  {STORMSIA_TOOLKIT_SCRIPTS.map((script) => (
                    <button
                      key={script.id}
                      type="button"
                      onClick={() => setSelectedScriptId(script.id)}
                      className={`w-full text-left p-3 rounded-lg border transition cursor-pointer ${
                        selectedScript.id === script.id
                          ? 'bg-slate-800 border-blue-500/60 text-slate-100'
                          : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <div className="font-mono text-xs font-semibold">{script.filename}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">{script.subtitle}</div>
                    </button>
                  ))}
                </div>

                <div className="lg:col-span-8 rounded-xl bg-slate-950 border border-slate-800 flex flex-col overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-slate-800 flex items-center justify-between gap-2">
                    <span className="font-mono text-xs text-slate-200">{selectedScript.filename}</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          copyText(selectedScript.content, selectedScript.id, `Copied ${selectedScript.filename}`)
                        }
                        className="px-2.5 py-1 rounded text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 transition flex items-center gap-1 cursor-pointer"
                      >
                        {copiedKey === selectedScript.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedKey === selectedScript.id ? 'Copied' : 'Copy'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadTextFile(selectedScript.filename, selectedScript.content)}
                        className="px-2.5 py-1 rounded text-xs bg-blue-600 hover:bg-blue-500 text-white transition flex items-center gap-1 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download</span>
                      </button>
                    </div>
                  </div>
                  <pre className="p-4 overflow-auto max-h-80 font-mono text-xs leading-relaxed text-slate-300">
                    {selectedScript.content}
                  </pre>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: USAGE GUIDE (HOW_TO_USE.txt) */}
        {activeTab === 'guide' && (
          <div className="flex-1 overflow-auto p-5 space-y-5 text-xs">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Direct Copy for Antidetect Browsers */}
              <div className="p-5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
                <h3 className="text-sm font-semibold text-slate-100">
                  1. Direct Copy (AdsPower, Dolphin, GoLogin & Scrapers)
                </h3>
                <p className="text-slate-400 leading-relaxed">
                  Agar aapko kisi antidetect browser (AdsPower, Dolphin Anty, GoLogin) ya scraper me direct{' '}
                  <span className="font-mono text-slate-200">IP:PORT</span> format chahiye (bina{' '}
                  <span className="font-mono text-slate-200">http://</span> prefix ke), to niche se turant copy ya
                  download karein:
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      copyText(
                        (dataset?.lists.ipPortOnly || []).join('\n'),
                        'guide-ip-port',
                        `Copied ${dataset?.stats.uniqueIpPort ?? 0} unique IP:PORT proxies`
                      )
                    }
                    className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold transition flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedKey === 'guide-ip-port' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>Copy All IP:PORT ({dataset?.stats.uniqueIpPort ?? 0})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadTextFile(
                        'proxies_ip_port_only.txt',
                        (dataset?.lists.ipPortOnly || []).join('\n') + '\n'
                      )
                    }
                    className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-medium transition flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download proxies_ip_port_only.txt</span>
                  </button>
                </div>
              </div>

              {/* Live Status Snapshot */}
              <div className="p-5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-100">2. Live Status Summary (last_update_status.txt)</h3>
                  <button
                    type="button"
                    onClick={() => copyText(statusTxtContent, 'guide-status', 'Copied last_update_status.txt')}
                    className="text-blue-400 hover:text-blue-300 font-medium cursor-pointer"
                  >
                    {copiedKey === 'guide-status' ? 'Copied' : 'Copy Status'}
                  </button>
                </div>
                <pre className="p-3 rounded-lg bg-slate-900 border border-slate-800 font-mono text-xs text-emerald-300 leading-relaxed">
                  {statusTxtContent}
                </pre>
              </div>
            </div>

            {/* Python requests snippet with live proxy */}
            <div className="p-5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-100">
                    3. Python Code Me Use Karna (Pre-filled With Live Proxy)
                  </h3>
                  <p className="text-slate-400 mt-0.5">
                    Ready-to-run Python snippet using an active endpoint from your latest StormsIA fetch.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const snippet = `import requests\n\nproxy = "${sampleLiveProxy}"\nproxies = {\n    "http": proxy,\n    "https": proxy\n}\n\nres = requests.get("https://httpbin.org/ip", proxies=proxies, timeout=10)\nprint(res.json())\n`;
                    copyText(snippet, 'guide-py-snippet', 'Copied Python requests snippet');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedKey === 'guide-py-snippet' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>Copy Python Snippet</span>
                </button>
              </div>
              <pre className="p-4 rounded-lg bg-slate-900 border border-slate-800 font-mono text-xs text-slate-200 overflow-x-auto leading-relaxed">
{`import requests

proxy = "${sampleLiveProxy}"  # Live endpoint from stormsia/proxy-list
proxies = {
    "http": proxy,
    "https": proxy
}

res = requests.get("https://httpbin.org/ip", proxies=proxies, timeout=10)
print(res.json())`}
              </pre>
            </div>

            {/* Integrated Workflow Overview */}
            <div className="p-5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span>4. Built-In Web Automation & Multi-Session Integration</span>
              </div>
              <p className="text-slate-400 leading-relaxed">
                Ab aapko alag se <span className="font-mono text-slate-200">.bat</span> ya{' '}
                <span className="font-mono text-slate-200">.py</span> run karne ki zaroorat nahi hai — ye saari
                capabilities site ke andar live integrated hain:
              </p>
              <ul className="space-y-1.5 text-slate-300 pt-1">
                <li>
                  • <strong className="text-slate-100">1-Click Update Proxies</strong>: Instantly pulls fresh lists from
                  GitHub with automatic jsDelivr CDN fallback.
                </li>
                <li>
                  • <strong className="text-slate-100">Auto-Refresh Daemon</strong>: Keeps running in the background
                  every 10 minutes (configurable) and automatically refreshes your 100 testing sessions when enabled.
                </li>
                <li>
                  • <strong className="text-slate-100">Live Proxy Tester</strong>: Tests HTTP proxies directly against{' '}
                  <span className="font-mono text-slate-200">httpbin.org/ip</span> and verifies SOCKS4/SOCKS5 handshakes.
                </li>
              </ul>
              <div className="pt-2">
                <a
                  href="https://github.com/stormsia/proxy-list"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-blue-400 hover:text-blue-300 font-medium"
                >
                  <span>View stormsia/proxy-list on GitHub</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
