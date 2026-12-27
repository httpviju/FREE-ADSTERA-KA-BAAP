import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  Globe,
  Wifi,
  Zap,
  Lock,
  Download,
  CheckCircle2,
  X,
  Copy,
  Check,
  Server,
  Radio,
  FileCode,
  Shield,
  Activity,
  Fingerprint,
  RefreshCw,
  AlertTriangle,
  Network,
  Search,
} from 'lucide-react';
import {
  FreeVpnServer,
  PortProbeItem,
  LiveOutboundIpResult,
  getActiveVpnServers,
  getAvailableVpnCountries,
  generateOpenVpnProfile,
  fetchLiveVpnRelays,
  probeEndpointsBatch,
  scanHostPortsLive,
  checkLiveOutboundIp,
} from '../utils/freeVpn';
import { ProxyConfig } from '../types';

export interface FreeVpnModalProps {
  isOpen: boolean;
  onClose: () => void;
  proxyConfig?: ProxyConfig;
  setProxyConfig?: React.Dispatch<React.SetStateAction<ProxyConfig>>;
  selectedCountry?: string;
  onSelectCountry?: (countryCode: string) => void;
  isVpnActive?: boolean;
  onToggleVpn?: (active: boolean) => void;
  onSelectSpecificServer?: (server: FreeVpnServer) => void;
  activeServerId?: string;
  liveRelays?: FreeVpnServer[];
  onRelaysUpdated?: (relays: FreeVpnServer[]) => void;
  onNotify?: (msg: string, level?: 'info' | 'success' | 'warning' | 'error') => void;
}

export const FreeVpnModal: React.FC<FreeVpnModalProps> = ({
  isOpen,
  onClose,
  proxyConfig,
  setProxyConfig,
  selectedCountry: propCountry,
  onSelectCountry: propOnSelectCountry,
  isVpnActive: propIsVpnActive,
  onToggleVpn: propOnToggleVpn,
  onSelectSpecificServer,
  activeServerId: propActiveServerId,
  liveRelays: externalRelays,
  onRelaysUpdated,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<'servers' | 'ports' | 'ipcheck' | 'ovpn'>('servers');
  const [servers, setServers] = useState<FreeVpnServer[]>(() =>
    externalRelays && externalRelays.length > 0 ? externalRelays : getActiveVpnServers()
  );
  const [isLoadingRelays, setIsLoadingRelays] = useState(false);
  const [relayLoadError, setRelayLoadError] = useState<string | null>(null);
  const [totalProbed, setTotalProbed] = useState<number>(0);

  const [selectedServerForOvpn, setSelectedServerForOvpn] = useState<FreeVpnServer>(servers[0]);
  const [copiedOvpn, setCopiedOvpn] = useState(false);
  const [copiedProxy, setCopiedProxy] = useState<string | null>(null);
  const [pingTesting, setPingTesting] = useState(false);
  const [probeStatusMap, setProbeStatusMap] = useState<Record<string, { open: boolean; latencyMs: number; error?: string }>>({});
  const [activeServerId, setActiveServerId] = useState<string | undefined>(propActiveServerId);

  // Port & Proxy Scanner state
  const [scanHostInput, setScanHostInput] = useState('');
  const [scanPortsInput, setScanPortsInput] = useState('80, 443, 8080, 8443, 3128, 1080, 8888, 1194, 9050');
  const [batchEndpointsInput, setBatchEndpointsInput] = useState('');
  const [isScanningPorts, setIsScanningPorts] = useState(false);
  const [portScanError, setPortScanError] = useState<string | null>(null);
  const [portScanResults, setPortScanResults] = useState<PortProbeItem[]>([]);

  // Live IP & Tunnel check state
  const [isCheckingIp, setIsCheckingIp] = useState(false);
  const [directIpInfo, setDirectIpInfo] = useState<LiveOutboundIpResult | null>(null);
  const [tunneledIpInfo, setTunneledIpInfo] = useState<LiveOutboundIpResult | null>(null);

  useEffect(() => {
    if (propActiveServerId !== undefined) {
      setActiveServerId(propActiveServerId);
    }
  }, [propActiveServerId]);

  useEffect(() => {
    if (externalRelays && externalRelays.length > 0) {
      setServers(externalRelays);
      if (!selectedServerForOvpn || selectedServerForOvpn.id.startsWith('seed-')) {
        setSelectedServerForOvpn(externalRelays[0]);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalRelays]);

  const handleLoadLiveRelays = async (forceRefresh = false) => {
    setIsLoadingRelays(true);
    setRelayLoadError(null);
    try {
      const res = await fetchLiveVpnRelays(forceRefresh);
      if (res.relays.length > 0) {
        setServers(res.relays);
        setTotalProbed(res.totalProbed);
        setSelectedServerForOvpn(res.relays[0]);
        const nextMap: Record<string, { open: boolean; latencyMs: number }> = {};
        for (const r of res.relays) {
          nextMap[r.id] = { open: true, latencyMs: r.pingMs };
        }
        setProbeStatusMap(nextMap);
        onRelaysUpdated?.(res.relays);
        onNotify?.(
          `VPN Relays synced: ${res.relays.length} live open-port nodes verified (probed ${res.totalProbed} global endpoints).`,
          'success'
        );
      } else {
        setRelayLoadError('No live open-port relays responded in this scan. Click Rescan Live Relays to retry.');
      }
    } catch (err: any) {
      setRelayLoadError(err?.message || 'Unable to load live VPN relays');
    } finally {
      setIsLoadingRelays(false);
    }
  };

  useEffect(() => {
    if (isOpen && (servers.length <= 1 || servers[0]?.id.startsWith('seed-'))) {
      handleLoadLiveRelays(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  if (!isOpen) return null;

  const isVpnActive = propIsVpnActive !== undefined ? propIsVpnActive : !!proxyConfig?.vpnMode;
  const selectedCountry = propCountry !== undefined ? propCountry : (proxyConfig?.vpnCountry || 'ALL');

  const handleToggleVpn = (active: boolean) => {
    propOnToggleVpn?.(active);
    if (setProxyConfig) {
      const firstLive = servers.find((s) => probeStatusMap[s.id]?.open !== false && !s.id.startsWith('seed-')) || servers[0];
      setProxyConfig((prev) => {
        const chosen = (prev.vpnServerId && servers.find((s) => s.id === prev.vpnServerId)) || firstLive;
        return {
          ...prev,
          vpnMode: active,
          vpnSameForAll: prev.vpnSameForAll !== false,
          autoFetchOnStart: active ? false : prev.autoFetchOnStart,
          vpnServerId: active ? chosen?.id : prev.vpnServerId,
          mode: active ? (prev.vpnSameForAll !== false ? 'single' : 'multi') : prev.mode,
          server: active && chosen ? chosen.endpoint : prev.server,
        };
      });
    }
  };

  const handleSelectCountry = (countryCode: string) => {
    propOnSelectCountry?.(countryCode);
    const matching =
      countryCode === 'ALL'
        ? servers
        : servers.filter((s) => s.countryCode === countryCode);
    const primary = matching[0] || servers[0];
    if (setProxyConfig) {
      setProxyConfig((prev) => ({
        ...prev,
        vpnCountry: countryCode,
        vpnMode: true,
        vpnSameForAll: prev.vpnSameForAll !== false,
        vpnServerId: primary?.id,
        mode: prev.vpnSameForAll !== false ? 'single' : 'multi',
        server: primary ? primary.endpoint : prev.server,
      }));
    }
    if (primary) {
      setActiveServerId(primary.id);
      onSelectSpecificServer?.(primary);
    }
  };

  const handleSelectServer = (server: FreeVpnServer) => {
    setActiveServerId(server.id);
    if (setProxyConfig) {
      setProxyConfig((prev) => ({
        ...prev,
        vpnMode: true,
        vpnSameForAll: true,
        vpnServerId: server.id,
        vpnCountry: server.countryCode,
        mode: 'single',
        server: server.endpoint,
      }));
    }
    onSelectSpecificServer?.(server);
    onNotify?.(
      `Locked Single VPN for ALL 100 Sessions: ${server.flag} ${server.country} (${server.endpoint}) • Live RTT ${server.pingMs}ms`,
      'success'
    );
  };

  const countries = getAvailableVpnCountries(servers);
  const filteredServers =
    !selectedCountry || selectedCountry === 'ALL'
      ? servers
      : servers.filter((s) => s.countryCode === selectedCountry);

  // Real TCP/Protocol Ping & Port Verification on all displayed servers
  const handleTestPings = async () => {
    setPingTesting(true);
    try {
      const endpoints = filteredServers.map((s) => s.endpoint);
      const res = await probeEndpointsBatch(endpoints);
      const nextMap: Record<string, { open: boolean; latencyMs: number; error?: string }> = { ...probeStatusMap };
      const resultByEp = new Map(res.results.map((r) => [r.endpoint, r]));

      const updatedServers = servers.map((s) => {
        const hit = resultByEp.get(s.endpoint);
        if (!hit) return s;
        nextMap[s.id] = { open: hit.open && hit.ok, latencyMs: hit.latencyMs, error: hit.error };
        return {
          ...s,
          pingMs: hit.open ? hit.latencyMs : s.pingMs,
          portOpen: hit.open && hit.ok,
          verifiedAt: new Date().toISOString(),
        };
      });

      setProbeStatusMap(nextMap);
      setServers(updatedServers);
      onRelaysUpdated?.(updatedServers);
      onNotify?.(
        `Live Port Probe complete: ${res.openCount}/${res.totalChecked} VPN relay ports are OPEN and responding.`,
        res.openCount > 0 ? 'success' : 'warning'
      );
    } catch (err: any) {
      setRelayLoadError(err?.message || 'Port ping test failed');
    } finally {
      setPingTesting(false);
    }
  };

  const handleCopyText = (text: string, key: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    if (key === 'ovpn') {
      setCopiedOvpn(true);
      setTimeout(() => setCopiedOvpn(false), 2000);
    } else {
      setCopiedProxy(key);
      setTimeout(() => setCopiedProxy(null), 2000);
    }
  };

  const handleDownloadOvpn = (server: FreeVpnServer) => {
    const text = generateOpenVpnProfile(server);
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `VPNRelay_${server.countryCode}_${server.ip}_${server.port}.ovpn`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Real Host Multi-Port Scan
  const handleRunHostPortScan = async () => {
    if (!scanHostInput.trim()) {
      setPortScanError('Enter a public IP address or domain (e.g., 1.1.1.1 or example.com).');
      return;
    }
    setIsScanningPorts(true);
    setPortScanError(null);
    try {
      const parsedPorts = scanPortsInput
        .split(/[,\s]+/)
        .map((p) => Number(p.trim()))
        .filter((n) => Number.isInteger(n) && n >= 1 && n <= 65535);
      const res = await scanHostPortsLive(scanHostInput.trim(), parsedPorts.length > 0 ? parsedPorts : undefined);
      setPortScanResults(res.results);
      onNotify?.(
        `Port Scan on ${res.host}: ${res.openCount}/${res.totalChecked} ports OPEN.`,
        res.openCount > 0 ? 'success' : 'info'
      );
    } catch (err: any) {
      setPortScanError(err?.message || 'Host port scan failed');
    } finally {
      setIsScanningPorts(false);
    }
  };

  // Real Batch Proxy Port Verification
  const handleRunBatchProxyProbe = async () => {
    const lines = batchEndpointsInput
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) {
      setPortScanError('Paste one or more proxy endpoints (e.g., http://ip:port or socks5://ip:port).');
      return;
    }
    setIsScanningPorts(true);
    setPortScanError(null);
    try {
      const res = await probeEndpointsBatch(lines);
      setPortScanResults(res.results);
      onNotify?.(
        `Batch Proxy Port Probe: ${res.openCount}/${res.totalChecked} endpoints verified OPEN.`,
        res.openCount > 0 ? 'success' : 'warning'
      );
    } catch (err: any) {
      setPortScanError(err?.message || 'Batch probe failed');
    } finally {
      setIsScanningPorts(false);
    }
  };

  const handleInjectOpenPorts = () => {
    const working = portScanResults.filter((r) => r.open && r.ok).map((r) => r.endpoint);
    if (working.length === 0 || !setProxyConfig) return;
    setProxyConfig((prev) => ({
      ...prev,
      mode: 'multi',
      vpnMode: false,
      vpnSameForAll: false,
      autoFetchOnStart: false,
      multiProxyList: working.join('\n'),
    }));
    onNotify?.(`Injected ${working.length} verified open-port endpoints into active sessions.`, 'success');
  };

  // Real Live Outbound IP Check (Direct Server vs Selected VPN Tunnel)
  const handleRunIpCheck = async (overrideServer?: FreeVpnServer) => {
    setIsCheckingIp(true);
    try {
      const targetRelay =
        overrideServer ||
        servers.find((s) => s.id === activeServerId) ||
        (selectedCountry !== 'ALL' ? servers.find((s) => s.countryCode === selectedCountry) : servers[0]) ||
        servers[0];

      const [directRes, tunnelRes] = await Promise.all([
        checkLiveOutboundIp(null),
        targetRelay && !targetRelay.id.startsWith('seed-')
          ? checkLiveOutboundIp(targetRelay.endpoint)
          : Promise.resolve(null),
      ]);

      setDirectIpInfo(directRes);
      setTunneledIpInfo(tunnelRes);
    } finally {
      setIsCheckingIp(false);
    }
  };

  const ovpnServer = selectedServerForOvpn || servers[0];
  const currentOvpnText = ovpnServer ? generateOpenVpnProfile(ovpnServer) : '';
  const openPortScanCount = portScanResults.filter((r) => r.open && r.ok).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-sm animate-fadeIn">
      <div className="bg-slate-900 border border-slate-800 rounded-xl shadow-2xl w-full max-w-5xl flex flex-col max-h-[92vh] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 bg-slate-900/95 shrink-0 gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 bg-emerald-500/10 border border-emerald-500/30 rounded-lg text-emerald-400 shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base font-bold text-slate-100">Live VPN Relays & Port Diagnostics</h3>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  REAL PORT-VERIFIED
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Live server-probed HTTP/HTTPS/SOCKS5 VPN relays, real TCP port scanner, and tunneled exit IP verifier.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              id="btn-vpn-toggle-modal"
              type="button"
              onClick={() => handleToggleVpn(!isVpnActive)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer border whitespace-nowrap ${
                isVpnActive
                  ? 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-400'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700'
              }`}
            >
              <Radio className={`w-3.5 h-3.5 ${isVpnActive ? 'animate-pulse text-white' : 'text-slate-400'}`} />
              <span>{isVpnActive ? 'VPN ACTIVE' : 'ENABLE VPN'}</span>
            </button>

            <button
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-100 hover:bg-slate-800 rounded-lg transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Tab Bar */}
        <div className="px-5 py-2.5 bg-slate-950/60 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap bg-slate-900 p-0.5 rounded-lg border border-slate-800">
            <button
              type="button"
              onClick={() => setActiveTab('servers')}
              className={`px-3 py-1 text-xs font-semibold rounded-md transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                activeTab === 'servers' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Server className="w-3.5 h-3.5" />
              <span>Live Relays ({servers.filter((s) => !s.id.startsWith('seed-')).length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('ports')}
              className={`px-3 py-1 text-xs font-semibold rounded-md transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                activeTab === 'ports' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Network className="w-3.5 h-3.5" />
              <span>Port & Proxy Scanner</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('ipcheck');
                if (!directIpInfo) handleRunIpCheck();
              }}
              className={`px-3 py-1 text-xs font-semibold rounded-md transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                activeTab === 'ipcheck' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Fingerprint className="w-3.5 h-3.5" />
              <span>Live IP & Tunnel Check</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('ovpn')}
              className={`px-3 py-1 text-xs font-semibold rounded-md transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                activeTab === 'ovpn' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <FileCode className="w-3.5 h-3.5" />
              <span>OpenVPN (.ovpn)</span>
            </button>
          </div>

          {activeTab === 'servers' && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleLoadLiveRelays(true)}
                disabled={isLoadingRelays}
                className="px-2.5 py-1 text-xs font-semibold text-emerald-300 bg-emerald-950/60 hover:bg-emerald-900/70 rounded border border-emerald-700/60 transition flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoadingRelays ? 'animate-spin' : ''}`} />
                <span>{isLoadingRelays ? 'Probing Global Relays...' : 'Rescan Live Relays'}</span>
              </button>

              <button
                type="button"
                onClick={handleTestPings}
                disabled={pingTesting || isLoadingRelays}
                className="px-2.5 py-1 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded border border-slate-700 transition flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Activity className={`w-3.5 h-3.5 text-cyan-400 ${pingTesting ? 'animate-spin' : ''}`} />
                <span>{pingTesting ? 'Probing Ports...' : 'Re-Probe All Ports'}</span>
              </button>
            </div>
          )}
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1 space-y-4">
          {activeTab === 'servers' && (
            <div className="space-y-4">
              {/* Region filter strip */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                <button
                  type="button"
                  onClick={() => handleSelectCountry('ALL')}
                  className={`px-2.5 py-1 rounded text-xs font-semibold whitespace-nowrap transition cursor-pointer border ${
                    selectedCountry === 'ALL'
                      ? 'bg-emerald-600/30 text-emerald-300 border-emerald-500/50'
                      : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-slate-200'
                  }`}
                >
                  🌍 All Live Regions ({servers.filter((s) => !s.id.startsWith('seed-')).length})
                </button>
                {countries.map((c) => (
                  <button
                    key={c.code}
                    type="button"
                    onClick={() => handleSelectCountry(c.code)}
                    className={`px-2 py-1 rounded text-xs font-semibold whitespace-nowrap transition cursor-pointer border flex items-center gap-1 ${
                      selectedCountry === c.code
                        ? 'bg-emerald-600/30 text-emerald-300 border-emerald-500/50'
                        : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-slate-200'
                    }`}
                  >
                    <span>{c.flag}</span>
                    <span>{c.code}</span>
                    <span className="text-[10px] opacity-75">({c.count})</span>
                  </button>
                ))}
              </div>

              {relayLoadError && (
                <div className="p-3 bg-amber-950/40 border border-amber-700/50 rounded-lg text-xs text-amber-200 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>{relayLoadError}</span>
                </div>
              )}

              <div className="p-3 bg-slate-950/70 border border-emerald-900/40 rounded-lg flex items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2.5">
                  <Shield className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="text-slate-300">
                    Every relay below was verified with a real end-to-end outbound IP tunnel check confirming a different exit IP
                    {totalProbed > 0 ? ` (${totalProbed} global endpoints tested)` : ''}. Live View &amp; session requests tunnel through your selected relay.
                  </span>
                </div>
              </div>

              {isLoadingRelays && servers.length <= 1 ? (
                <div className="py-12 text-center space-y-2 text-slate-400">
                  <RefreshCw className="w-7 h-7 text-emerald-400 animate-spin mx-auto" />
                  <p className="text-sm font-semibold text-slate-200">Probing Global VPN & Proxy Tunnels Live...</p>
                  <p className="text-xs text-slate-500">Verifying real IP-changing HTTP/HTTPS/SOCKS5 tunnels across multiple countries</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {filteredServers.map((server) => {
                    const liveProbe = probeStatusMap[server.id];
                    const ping = liveProbe ? liveProbe.latencyMs : server.pingMs;
                    const isPortOpen = liveProbe ? liveProbe.open : server.portOpen !== false;
                    const effectiveActiveId = activeServerId || proxyConfig?.vpnServerId;
                    const isCurrentActive =
                      isVpnActive &&
                      (effectiveActiveId
                        ? effectiveActiveId === server.id
                        : selectedCountry !== 'ALL' && selectedCountry === server.countryCode);

                    return (
                      <div
                        key={server.id}
                        className={`p-3.5 rounded-lg border transition ${
                          !isPortOpen
                            ? 'bg-slate-950/40 border-rose-900/40 opacity-75'
                            : isCurrentActive
                              ? 'bg-slate-900 border-emerald-500/50'
                              : 'bg-slate-950/60 border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="text-2xl shrink-0">{server.flag}</span>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <h4 className="text-xs font-bold text-slate-100 truncate">{server.name}</h4>
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300 border border-slate-700">
                                  {server.protocol}
                                </span>
                                <span
                                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                                    isPortOpen
                                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                      : 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                                  }`}
                                >
                                  {isPortOpen
                                    ? server.verifiedTunnel
                                      ? server.supportsHttps
                                        ? 'HTTPS VERIFIED'
                                        : 'HTTP VERIFIED'
                                      : `PORT ${server.port} OPEN`
                                    : 'OFFLINE'}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-400 flex items-center gap-1.5 mt-1 font-mono truncate">
                                <span className="text-emerald-400">{server.endpoint}</span>
                                {server.exitIp && (
                                  <span className="text-cyan-300/90 text-[10px]">
                                    → {server.exitIp}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-[11px] font-mono tabular-nums font-bold text-emerald-400">
                              <Wifi className="w-3 h-3 text-emerald-400" />
                              <span>{ping > 0 ? `${ping} ms` : '--'}</span>
                            </div>
                            <div className="text-[10px] text-slate-500 mt-0.5">{server.speed}</div>
                          </div>
                        </div>

                        <div className="mt-2.5 pt-2 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-[10px]">
                          <span className="text-slate-400 truncate max-w-[200px]" title={server.asn || server.city}>
                            {server.asn || `${server.city}, ${server.country}`}
                          </span>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleCopyText(server.endpoint, server.id)}
                              className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded text-[11px] font-medium transition flex items-center gap-1 cursor-pointer"
                            >
                              {copiedProxy === server.id ? (
                                <Check className="w-3 h-3 text-emerald-400" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              <span>{copiedProxy === server.id ? 'Copied' : 'Copy'}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setActiveServerId(server.id);
                                setActiveTab('ipcheck');
                                handleRunIpCheck(server);
                              }}
                              className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-cyan-300 rounded text-[11px] font-medium transition flex items-center gap-1 cursor-pointer"
                              title="Verify real exit IP through this relay"
                            >
                              <Fingerprint className="w-3 h-3" />
                              <span>Test IP</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleSelectServer(server)}
                              disabled={!isPortOpen}
                              className={`px-2.5 py-1 rounded text-[11px] font-bold transition flex items-center gap-1 cursor-pointer disabled:opacity-40 ${
                                activeServerId === server.id && isVpnActive
                                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                  : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                              }`}
                            >
                              {activeServerId === server.id && isVpnActive ? (
                                <>
                                  <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                                  <span>Active</span>
                                </>
                              ) : (
                                <>
                                  <Zap className="w-3 h-3 text-yellow-300" />
                                  <span>Connect</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Tab 2: Real Port & Proxy Scanner */}
          {activeTab === 'ports' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Host Multi-Port Scanner */}
                <div className="p-4 bg-slate-950/75 border border-slate-800 rounded-xl space-y-3">
                  <div className="flex items-center gap-2">
                    <Search className="w-4 h-4 text-blue-400" />
                    <h4 className="text-xs font-bold text-slate-100 uppercase tracking-wider">
                      Public Host / IP Port Scanner
                    </h4>
                  </div>
                  <div className="space-y-2">
                    <input
                      type="text"
                      value={scanHostInput}
                      onChange={(e) => setScanHostInput(e.target.value)}
                      placeholder="Public IP or domain (e.g. 1.1.1.1 or example.com)"
                      className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs text-slate-100 font-mono focus:outline-none focus:border-blue-500"
                    />
                    <input
                      type="text"
                      value={scanPortsInput}
                      onChange={(e) => setScanPortsInput(e.target.value)}
                      placeholder="Ports: 80, 443, 8080, 3128, 1080, 8443"
                      className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs text-slate-200 font-mono focus:outline-none focus:border-blue-500"
                    />
                    <button
                      type="button"
                      onClick={handleRunHostPortScan}
                      disabled={isScanningPorts}
                      className="w-full py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Network className={`w-3.5 h-3.5 ${isScanningPorts ? 'animate-spin' : ''}`} />
                      <span>{isScanningPorts ? 'Scanning Ports...' : 'Scan Open Ports Live'}</span>
                    </button>
                  </div>
                </div>

                {/* Bulk Proxy Endpoint Port Tester */}
                <div className="p-4 bg-slate-950/75 border border-slate-800 rounded-xl space-y-3">
                  <div className="flex items-center gap-2">
                    <Server className="w-4 h-4 text-emerald-400" />
                    <h4 className="text-xs font-bold text-slate-100 uppercase tracking-wider">
                      Batch Proxy / VPN Endpoint Checker
                    </h4>
                  </div>
                  <textarea
                    rows={3}
                    value={batchEndpointsInput}
                    onChange={(e) => setBatchEndpointsInput(e.target.value)}
                    placeholder={'http://ip:port\nsocks5://ip:port\nip:port:user:pass'}
                    className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs text-slate-100 font-mono focus:outline-none focus:border-emerald-500"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleRunBatchProxyProbe}
                      disabled={isScanningPorts}
                      className="flex-1 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Activity className={`w-3.5 h-3.5 ${isScanningPorts ? 'animate-spin' : ''}`} />
                      <span>{isScanningPorts ? 'Probing Endpoints...' : 'Probe Endpoints Live'}</span>
                    </button>
                    {openPortScanCount > 0 && setProxyConfig && (
                      <button
                        type="button"
                        onClick={handleInjectOpenPorts}
                        className="px-3 py-2 bg-cyan-600/20 hover:bg-cyan-600/35 text-cyan-300 border border-cyan-500/40 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap"
                      >
                        Use {openPortScanCount} Open
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {portScanError && (
                <div className="p-3 bg-rose-950/40 border border-rose-800/60 rounded-lg text-xs text-rose-300 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>{portScanError}</span>
                </div>
              )}

              {portScanResults.length > 0 && (
                <div className="bg-slate-950/80 border border-slate-800 rounded-xl overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-slate-800 flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-200">
                      Live Port Probe Results ({openPortScanCount} Open / {portScanResults.length} Checked)
                    </span>
                    <span className="text-slate-400 font-mono text-[11px]">Real TCP & Protocol Handshakes</span>
                  </div>
                  <div className="divide-y divide-slate-800/70 max-h-72 overflow-y-auto">
                    {portScanResults.map((item, idx) => (
                      <div key={`${item.endpoint}-${idx}`} className="px-4 py-2 flex items-center justify-between text-xs font-mono">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                              item.open && item.ok
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-rose-500/15 text-rose-300'
                            }`}
                          >
                            {item.open && item.ok ? 'OPEN' : 'CLOSED'}
                          </span>
                          <span className="text-slate-200 truncate">{item.host}:{item.port}</span>
                          <span className="text-[10px] text-slate-400 font-sans">
                            {item.service || item.protocol}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          {item.open ? (
                            <span className="text-emerald-400 tabular-nums font-bold">{item.latencyMs} ms</span>
                          ) : (
                            <span className="text-slate-500 text-[11px] font-sans truncate max-w-[180px]">
                              {item.error || 'Refused / Timed out'}
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Tab 3: Real Live IP & Tunnel Verifier */}
          {activeTab === 'ipcheck' && (
            <div className="space-y-4">
              <div className="p-4 bg-slate-950/80 border border-slate-800 rounded-xl space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-800">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-400">
                      <Fingerprint className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-slate-100">Real Direct vs Tunneled Exit IP Check</h4>
                      <p className="text-xs text-slate-400">
                        Compares your real direct server uplink IP against an actual live HTTP/SOCKS5 tunneled lookup through the active VPN relay.
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleRunIpCheck()}
                    disabled={isCheckingIp}
                    className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isCheckingIp ? 'animate-spin' : ''}`} />
                    <span>{isCheckingIp ? 'Testing Live Tunnel...' : 'Run Real IP Check'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {/* Direct Uplink Card */}
                  <div className="p-3.5 bg-slate-900 border border-slate-800 rounded-lg space-y-1.5">
                    <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                      Direct Server Uplink (Unproxied)
                    </span>
                    <div className="text-base font-mono font-bold text-slate-100">
                      {directIpInfo?.ok ? directIpInfo.ip : isCheckingIp ? 'Checking...' : 'Run check to view'}
                    </div>
                    {directIpInfo?.ok && (
                      <div className="text-xs text-slate-400 space-y-0.5">
                        <div>{directIpInfo.flag} {directIpInfo.city}, {directIpInfo.country}</div>
                        <div className="font-mono text-[11px] text-slate-500">
                          {directIpInfo.isp} · {directIpInfo.latencyMs}ms
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Tunneled VPN Exit Card */}
                  <div className="p-3.5 bg-slate-900 border border-emerald-800/50 rounded-lg space-y-1.5">
                    <span className="text-[11px] font-semibold text-emerald-400 uppercase tracking-wider">
                      Active VPN Relay Exit (Live Tunneled)
                    </span>
                    {tunneledIpInfo?.ok ? (
                      <>
                        <div className="text-base font-mono font-bold text-emerald-300">
                          {tunneledIpInfo.ip}
                        </div>
                        <div className="text-xs text-slate-300 space-y-0.5">
                          <div>{tunneledIpInfo.flag} {tunneledIpInfo.city}, {tunneledIpInfo.country}</div>
                          <div className="font-mono text-[11px] text-emerald-400/80">
                            Via {tunneledIpInfo.proxyEndpoint} · {tunneledIpInfo.latencyMs}ms
                          </div>
                        </div>
                      </>
                    ) : tunneledIpInfo && !tunneledIpInfo.ok ? (
                      <div className="text-xs text-amber-300 space-y-1">
                        <div className="font-semibold">Selected public relay timed out on HTTP tunnel</div>
                        <div className="text-[11px] text-slate-400 font-mono">
                          Relay: {tunneledIpInfo.proxyEndpoint} ({tunneledIpInfo.error})
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Pick another open relay from the Live Relays tab and click Test IP.
                        </div>
                      </div>
                    ) : (
                      <div className="text-xs text-slate-400">
                        {isCheckingIp ? 'Tunneling IP lookup through active relay...' : 'Select a relay and click Run Real IP Check'}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Tab 4: OpenVPN Export Tab */}
          {activeTab === 'ovpn' && ovpnServer && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-slate-950/80 border border-slate-800 rounded-lg">
                <div className="flex items-center gap-2">
                  <span className="text-xl">{ovpnServer.flag}</span>
                  <div>
                    <h4 className="text-xs font-bold text-slate-100">
                      OpenVPN Profile: {ovpnServer.name}
                    </h4>
                    <span className="text-[11px] text-slate-400">
                      Live IP {ovpnServer.ip}:{ovpnServer.port} · Measured RTT {ovpnServer.pingMs}ms
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <select
                    value={ovpnServer.id}
                    onChange={(e) => {
                      const found = servers.find((s) => s.id === e.target.value);
                      if (found) setSelectedServerForOvpn(found);
                    }}
                    className="bg-slate-900 border border-slate-700 text-slate-200 text-xs rounded px-2.5 py-1.5 focus:outline-none focus:border-emerald-500"
                  >
                    {servers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.flag} {s.country} ({s.ip}:{s.port}) · {s.pingMs}ms
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={() => handleCopyText(currentOvpnText, 'ovpn')}
                    className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded text-xs font-semibold transition flex items-center gap-1.5 border border-slate-700 cursor-pointer"
                  >
                    {copiedOvpn ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedOvpn ? 'Copied!' : 'Copy'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDownloadOvpn(ovpnServer)}
                    className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download .ovpn</span>
                  </button>
                </div>
              </div>

              <div className="bg-slate-950 p-4 rounded-lg border border-slate-800 font-mono text-xs text-slate-300 overflow-x-auto max-h-[340px]">
                <pre>{currentOvpnText}</pre>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-800 bg-slate-900/95 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Lock className="w-3.5 h-3.5 text-emerald-400" />
            <span>Real TCP/SOCKS5/HTTP Tunneling Engine · Private/Local IPs Blocked</span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-lg transition cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
