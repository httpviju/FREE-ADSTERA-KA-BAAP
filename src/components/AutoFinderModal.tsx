import React, { useState, useEffect } from 'react';
import {
  Zap,
  Globe,
  Wifi,
  ShieldCheck,
  CheckCircle2,
  X,
  Copy,
  Check,
  Download,
  Filter,
  RefreshCw,
  Server,
  Activity,
  Sparkles,
} from 'lucide-react';
import {
  DiscoveredNode,
  runAutoFinderDiscovery,
  autoPickBestNodes,
  formatNodesAsMultiProxyList,
  NodeProtocol,
} from '../utils/autoFinder';
import { probeEndpointsBatch } from '../utils/freeVpn';
import { ProxyConfig } from '../types';

interface AutoFinderModalProps {
  isOpen: boolean;
  onClose: () => void;
  proxyConfig: ProxyConfig;
  setProxyConfig: React.Dispatch<React.SetStateAction<ProxyConfig>>;
  onNotify?: (msg: string, level?: 'info' | 'success' | 'warning' | 'error') => void;
}

export const AutoFinderModal: React.FC<AutoFinderModalProps> = ({
  isOpen,
  onClose,
  setProxyConfig,
  onNotify,
}) => {
  const [nodes, setNodes] = useState<DiscoveredNode[]>([]);
  const [totalScanned, setTotalScanned] = useState<number>(0);
  const [isScanning, setIsScanning] = useState(false);
  const [testingNodeId, setTestingNodeId] = useState<string | null>(null);
  const [protocolFilter, setProtocolFilter] = useState<'ALL' | NodeProtocol>('ALL');
  const [countryFilter, setCountryFilter] = useState<string>('ALL');
  const [maxPing, setMaxPing] = useState<number>(2000);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [appliedCount, setAppliedCount] = useState<number | null>(null);

  useEffect(() => {
    if (isOpen && nodes.length === 0) {
      handleScan(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  if (!isOpen) return null;

  const handleScan = async (forceRefresh = true) => {
    setIsScanning(true);
    setAppliedCount(null);
    try {
      const res = await runAutoFinderDiscovery(undefined, forceRefresh);
      setNodes(res.nodes);
      setTotalScanned(res.totalScanned);
      onNotify?.(
        `Auto Finder: Verified ${res.nodes.length} open-port live relays out of ${res.totalScanned} probed in ${(res.elapsedMs / 1000).toFixed(1)}s.`,
        res.nodes.length > 0 ? 'success' : 'warning'
      );
    } catch (err: any) {
      onNotify?.(`Auto Finder scan error: ${err?.message || 'Network error'}`, 'warning');
    } finally {
      setIsScanning(false);
    }
  };

  const handleTestSingleNode = async (node: DiscoveredNode) => {
    setTestingNodeId(node.id);
    try {
      const res = await probeEndpointsBatch([node.endpoint]);
      const hit = res.results[0];
      if (hit) {
        setNodes((prev) =>
          prev.map((n) =>
            n.id === node.id
              ? {
                  ...n,
                  status: hit.open && hit.ok ? 'ONLINE' : 'OFFLINE',
                  pingMs: hit.open ? hit.latencyMs : n.pingMs,
                  lastTested: new Date().toLocaleTimeString(),
                }
              : n
          )
        );
      }
    } finally {
      setTestingNodeId(null);
    }
  };

  const handleApplyTop100 = () => {
    const onlineNodes = nodes.filter((n) => n.status === 'ONLINE');
    const topNodes = autoPickBestNodes(100, onlineNodes.length > 0 ? onlineNodes : nodes);
    if (topNodes.length === 0) return;
    const formatted = formatNodesAsMultiProxyList(topNodes);

    setProxyConfig((prev) => ({
      ...prev,
      mode: 'multi',
      multiProxyList: formatted,
      vpnMode: true,
      vpnSameForAll: false,
      autoFetchOnStart: false,
      vpnCountry: countryFilter !== 'ALL' ? countryFilter : 'ALL',
    }));

    setAppliedCount(topNodes.length);
    onNotify?.(
      `Auto Finder: Injected ${topNodes.length} port-verified live relays into active sessions.`,
      'success'
    );

    setTimeout(() => {
      onClose();
    }, 700);
  };

  const handleCopyEndpoint = (text: string, id: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleCopyAll = () => {
    const text = formatNodesAsMultiProxyList(filteredNodes);
    navigator.clipboard?.writeText(text).catch(() => {});
    onNotify?.(`Copied ${filteredNodes.length} verified proxy endpoints to clipboard`, 'info');
  };

  const handleDownloadTxt = () => {
    const text = formatNodesAsMultiProxyList(filteredNodes);
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `verified_live_proxies_${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const countries = Array.from(
    new Map<string, { code: string; name: string; flag: string }>(
      nodes.map((n) => [n.countryCode, { code: n.countryCode, name: n.country, flag: n.flag }])
    ).values()
  );

  const filteredNodes = nodes.filter((node) => {
    if (protocolFilter !== 'ALL' && node.protocol !== protocolFilter) return false;
    if (countryFilter !== 'ALL' && node.countryCode !== countryFilter) return false;
    if (maxPing > 0 && node.pingMs > maxPing) return false;
    return true;
  });

  const onlineList = filteredNodes.filter((n) => n.status === 'ONLINE' && n.pingMs > 0);
  const fastestPing = onlineList.length > 0 ? Math.min(...onlineList.map((n) => n.pingMs)) : 0;
  const avgPing =
    onlineList.length > 0
      ? Math.round(onlineList.reduce((acc, n) => acc + n.pingMs, 0) / onlineList.length)
      : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-sm animate-fadeIn">
      <div className="bg-slate-900 border border-slate-800 rounded-xl shadow-2xl w-full max-w-5xl flex flex-col max-h-[92vh] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 bg-slate-900/95 shrink-0 gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2.5 bg-cyan-500/10 border border-cyan-500/30 rounded-lg text-cyan-400 shrink-0">
              <Zap className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base font-bold text-slate-100">Auto Finder: Live Port & Relay Scanner</h3>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 flex items-center gap-1">
                  <Sparkles className="w-3 h-3 text-cyan-300" /> REAL TCP PROBE
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Probes live HTTP, HTTPS & SOCKS5 endpoints in real time and filters only responding open-port relays.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              id="btn-auto-apply-top"
              type="button"
              onClick={handleApplyTop100}
              disabled={filteredNodes.length === 0}
              className="px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white whitespace-nowrap"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-200" />
              <span>{appliedCount ? `APPLIED ${appliedCount} NODES!` : 'APPLY UP TO 100 LIVE'}</span>
            </button>
            <button
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-100 hover:bg-slate-800 rounded-lg transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="px-5 py-3 bg-slate-950/60 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5 text-xs text-slate-400">
              <Filter className="w-3.5 h-3.5 text-slate-500" />
              <span>Protocol:</span>
              <select
                value={protocolFilter}
                onChange={(e) => setProtocolFilter(e.target.value as any)}
                className="bg-slate-900 border border-slate-700 text-slate-200 text-xs rounded px-2 py-1 focus:outline-none focus:border-cyan-500"
              >
                <option value="ALL">All Protocols</option>
                <option value="HTTP">HTTP</option>
                <option value="HTTPS">HTTPS</option>
                <option value="SOCKS5">SOCKS5</option>
              </select>
            </div>

            <div className="flex items-center gap-1.5 text-xs text-slate-400">
              <Globe className="w-3.5 h-3.5 text-slate-500" />
              <span>Region:</span>
              <select
                value={countryFilter}
                onChange={(e) => setCountryFilter(e.target.value)}
                className="bg-slate-900 border border-slate-700 text-slate-200 text-xs rounded px-2 py-1 focus:outline-none focus:border-cyan-500 max-w-[160px]"
              >
                <option value="ALL">🌍 Global (All)</option>
                {countries.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.flag} {c.name} ({c.code})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1.5 text-xs text-slate-400">
              <Activity className="w-3.5 h-3.5 text-slate-500" />
              <span>Max RTT:</span>
              <select
                value={maxPing}
                onChange={(e) => setMaxPing(Number(e.target.value))}
                className="bg-slate-900 border border-slate-700 text-slate-200 text-xs rounded px-2 py-1 focus:outline-none focus:border-cyan-500"
              >
                <option value={200}>Fast (&lt; 200ms)</option>
                <option value={500}>Good (&lt; 500ms)</option>
                <option value={1000}>Standard (&lt; 1000ms)</option>
                <option value={2000}>All Responding (&lt; 2000ms)</option>
              </select>
            </div>
          </div>

          <button
            type="button"
            onClick={() => handleScan(true)}
            disabled={isScanning}
            className="px-3 py-1.5 text-xs font-semibold text-cyan-300 bg-cyan-950/40 hover:bg-cyan-900/50 border border-cyan-700/50 rounded-lg transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-cyan-400 ${isScanning ? 'animate-spin' : ''}`} />
            <span>{isScanning ? 'Probing Ports Live...' : 'Rescan & Probe Live'}</span>
          </button>
        </div>

        {/* Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 px-5 py-3 bg-slate-900/80 border-b border-slate-800 shrink-0 text-xs">
          <div className="p-2.5 rounded-lg bg-slate-950/60 border border-slate-800">
            <span className="text-slate-400 block text-[11px]">Verified Open Ports</span>
            <span className="text-base font-bold text-slate-100 flex items-center gap-1 mt-0.5 font-mono tabular-nums">
              <Server className="w-3.5 h-3.5 text-blue-400" />
              {onlineList.length} / {totalScanned || filteredNodes.length}
            </span>
          </div>

          <div className="p-2.5 rounded-lg bg-slate-950/60 border border-slate-800">
            <span className="text-slate-400 block text-[11px]">Fastest Live RTT</span>
            <span className="text-base font-bold text-emerald-400 flex items-center gap-1 mt-0.5 font-mono tabular-nums">
              <Zap className="w-3.5 h-3.5 text-yellow-400" />
              {fastestPing > 0 ? `${fastestPing} ms` : '--'}
            </span>
          </div>

          <div className="p-2.5 rounded-lg bg-slate-950/60 border border-slate-800">
            <span className="text-slate-400 block text-[11px]">Average Live RTT</span>
            <span className="text-base font-bold text-cyan-300 flex items-center gap-1 mt-0.5 font-mono tabular-nums">
              <Wifi className="w-3.5 h-3.5 text-cyan-400" />
              {avgPing > 0 ? `${avgPing} ms` : '--'}
            </span>
          </div>

          <div className="p-2.5 rounded-lg bg-slate-950/60 border border-slate-800">
            <span className="text-slate-400 block text-[11px]">Verification Engine</span>
            <span className="text-base font-bold text-emerald-300 flex items-center gap-1 mt-0.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              TCP + SOCKS5
            </span>
          </div>
        </div>

        {/* Discovered Nodes List */}
        <div className="p-5 overflow-y-auto flex-1 space-y-2.5">
          {isScanning && nodes.length === 0 ? (
            <div className="text-center py-12 text-slate-400 space-y-2">
              <RefreshCw className="w-8 h-8 text-cyan-400 mx-auto animate-spin" />
              <p className="text-sm font-semibold text-slate-200">Probing Global Proxy & VPN Ports Live...</p>
              <p className="text-xs text-slate-500">Measuring real TCP connect & SOCKS5 handshake latency</p>
            </div>
          ) : filteredNodes.length === 0 ? (
            <div className="text-center py-12 text-slate-400">
              <Server className="w-8 h-8 text-slate-600 mx-auto mb-2" />
              <p className="text-sm font-semibold text-slate-300">No verified nodes match current filter</p>
              <p className="text-xs text-slate-500 mt-1">Try expanding Max RTT or click Rescan & Probe Live.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {filteredNodes.map((node) => {
                const isCopied = copiedId === node.id;
                const isOffline = node.status === 'OFFLINE';

                return (
                  <div
                    key={node.id}
                    className={`p-3 border rounded-lg transition flex items-center justify-between gap-3 text-xs ${
                      isOffline
                        ? 'bg-slate-950/40 border-rose-900/40 opacity-65'
                        : 'bg-slate-950/75 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="text-2xl shrink-0">{node.flag}</span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-slate-200 truncate">
                            {node.city}, {node.country}
                          </span>
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300 border border-slate-700">
                            {node.protocol}
                          </span>
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                              isOffline ? 'bg-rose-500/20 text-rose-300' : 'bg-emerald-500/15 text-emerald-300'
                            }`}
                          >
                            {isOffline ? 'CLOSED' : `:${node.port} OPEN`}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono mt-0.5 flex items-center gap-2">
                          <span className="text-cyan-400 truncate">{node.endpoint}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900 border border-slate-800 font-mono tabular-nums font-bold text-[11px] text-emerald-400">
                        <Wifi className="w-3 h-3 text-emerald-400" />
                        {node.pingMs}ms
                      </span>

                      <button
                        type="button"
                        onClick={() => handleTestSingleNode(node)}
                        disabled={testingNodeId === node.id}
                        className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 text-[10px] font-semibold transition cursor-pointer"
                        title="Re-probe this port live"
                      >
                        {testingNodeId === node.id ? '...' : 'Ping'}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleCopyEndpoint(node.endpoint, node.id)}
                        className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition cursor-pointer"
                        title="Copy endpoint"
                      >
                        {isCopied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-800 bg-slate-900/95 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopyAll}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium rounded-lg border border-slate-700 transition flex items-center gap-1.5 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy All</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadTxt}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium rounded-lg border border-slate-700 transition flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export .txt</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleApplyTop100}
              disabled={filteredNodes.length === 0}
              className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-bold rounded-lg transition flex items-center gap-1.5 cursor-pointer"
            >
              <Zap className="w-3.5 h-3.5 text-yellow-300" />
              <span>Inject Up to 100 Live Relays</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium rounded-lg transition cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
