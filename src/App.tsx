import React, { useState, useEffect, useRef, useMemo } from 'react';
import { SessionData, LogEntry, ProxyConfig, RedirectConfig, TestSummary, BrowserFootprint } from './types';
import { TEST_CONFIGURATIONS, MAX_SESSIONS } from './data/configurations';
import { TopBar } from './components/TopBar';
import { ControlPanel } from './components/ControlPanel';
import { SummaryBar } from './components/SummaryBar';
import { SessionGrid } from './components/SessionGrid';
import { LogsPanel } from './components/LogsPanel';
import { ScreenshotModal } from './components/ScreenshotModal';
import { WebPreviewModal } from './components/WebPreviewModal';
import { FreeVpnModal } from './components/FreeVpnModal';
import { AutoFinderModal } from './components/AutoFinderModal';
import { AutoBugFixerModal } from './components/AutoBugFixerModal';
import { FootprintChangerModal } from './components/FootprintChangerModal';
import { StormsiaProxyHubModal } from './components/StormsiaProxyHubModal';
import { generateCanvasScreenshot, validateUrl, validateProxyString } from './utils/tester';
import { fetchProxiesFromGitHub, FALLBACK_GITHUB_PROXIES } from './utils/githubProxy';
import { fetchStormsiaProxies, StormsiaDataset } from './utils/stormsiaProxy';
import {
  getVpnForSession,
  getSharedVpnServer,
  FreeVpnServer,
  fetchLiveVpnRelays,
  setLiveVpnRelaysStore,
} from './utils/freeVpn';
import { autoPickBestNodes } from './utils/autoFinder';
import { runSystemDiagnostics } from './utils/autoBugFixer';
import { rotateSessionIps } from './utils/autoIpChanger';
import { buildFootprintFromConfig, randomizeFootprint, encodeFootprintParam } from './utils/footprintEngine';

export default function App() {
  const [url, setUrl] = useState('https://example.com');
  const [numSessions, setNumSessions] = useState(MAX_SESSIONS);
  const [duration, setDuration] = useState('');
  const [proxy, setProxy] = useState<ProxyConfig>({
    server: '',
    username: '',
    password: '',
    multiProxyList: '',
    mode: 'single',
    autoFetchOnStart: false,
    vpnMode: true,
    vpnCountry: 'ALL',
    vpnSameForAll: true,
  });
  const [autoChangeIpOnStart, setAutoChangeIpOnStart] = useState(true);
  const [ipChangeCycle, setIpChangeCycle] = useState(1);
  const [redirectConfig, setRedirectConfig] = useState<RedirectConfig>({
    enabled: true,
    waitTime: 3,
    followPopups: true,
    customDestination: '',
  });
  const [isRunning, setIsRunning] = useState(false);

  // Initialize 5 isolated test sessions
  const [sessions, setSessions] = useState<SessionData[]>(() => {
    return TEST_CONFIGURATIONS.map((config, index) => {
      const id = index + 1;
      return {
        id,
        name: `Session ${String(id).padStart(2, '0')}`,
        status: 'WAITING',
        config,
        footprint: buildFootprintFromConfig(config, index),
        httpStatus: null,
        loadTime: null,
        finalUrl: null,
        isRedirected: false,
        redirectFrom: null,
        error: null,
        startTime: null,
        endTime: null,
        duration: null,
        screenshot: null,
      };
    });
  });

  const [logs, setLogs] = useState<LogEntry[]>([
    {
      id: 1,
      time: new Date().toLocaleTimeString('en-US', { hour12: false }),
      message: `System initialized. ${MAX_SESSIONS} isolated browser test configurations ready (10 tabs per page).`,
      level: 'info',
    },
  ]);

  const [previewSession, setPreviewSession] = useState<SessionData | null>(null);
  const [isWebPreviewOpen, setIsWebPreviewOpen] = useState(false);
  const [webPreviewSession, setWebPreviewSession] = useState<SessionData | null>(null);
  const [isFreeVpnModalOpen, setIsFreeVpnModalOpen] = useState(false);
  const [isAutoFinderOpen, setIsAutoFinderOpen] = useState(false);
  const [isAutoBugFixerOpen, setIsAutoBugFixerOpen] = useState(false);
  const [autoHealEnabled, setAutoHealEnabled] = useState(true);
  const [liveVpnRelays, setLiveVpnRelays] = useState<FreeVpnServer[]>([]);
  const [appBanner, setAppBanner] = useState<{ message: string; level: 'error' | 'warning' | 'info' } | null>(null);

  // 🎭 Footprint Changer states
  const [isFootprintModalOpen, setIsFootprintModalOpen] = useState(false);
  const [footprintModalSessionId, setFootprintModalSessionId] = useState<number | null>(1);
  const [autoRandomizeFootprintsOnStart, setAutoRandomizeFootprintsOnStart] = useState(true);

  // Auto-Refresh Sessions timer (10s / 30s)
  const [autoRefreshEnabled, setAutoRefreshEnabled] = useState(true);
  const [autoRefreshIntervalSec, setAutoRefreshIntervalSec] = useState<10 | 30>(30);
  const [autoRefreshSecondsLeft, setAutoRefreshSecondsLeft] = useState<number>(30);

  // StormsIA Auto-Proxy Fetcher & 10-Min Daemon states
  const [isStormsiaHubOpen, setIsStormsiaHubOpen] = useState(false);
  const [stormsiaDataset, setStormsiaDataset] = useState<StormsiaDataset | null>(null);
  const [stormsiaUpdating, setStormsiaUpdating] = useState(false);
  const [stormsiaError, setStormsiaError] = useState<string | null>(null);
  const [stormsiaDaemonEnabled, setStormsiaDaemonEnabled] = useState(true);
  const [stormsiaDaemonIntervalSec, setStormsiaDaemonIntervalSec] = useState(600); // 10 minutes default
  const [stormsiaSecondsLeft, setStormsiaSecondsLeft] = useState(600);
  const [stormsiaDaemonAutoInject, setStormsiaDaemonAutoInject] = useState(false);

  const stormsiaCountdownLabel = useMemo(() => {
    const safe = Math.max(0, Math.floor(stormsiaSecondsLeft));
    const m = Math.floor(safe / 60);
    const s = safe % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }, [stormsiaSecondsLeft]);

  const handleInjectStormsiaProxies = (proxiesList: string[], sourceLabel: string) => {
    const cleaned = proxiesList
      .map((p) => p.trim())
      .filter((p) => p.length > 0 && validateProxyString(p).valid);

    if (cleaned.length === 0) return;

    const nextCycle = ipChangeCycle + 1;
    setIpChangeCycle(nextCycle);

    const updatedProxyConfig: ProxyConfig = {
      ...proxy,
      mode: 'multi',
      vpnMode: false,
      vpnSameForAll: false,
      autoFetchOnStart: false,
      multiProxyList: cleaned.join('\n'),
    };
    setProxy(updatedProxyConfig);

    const rotation = rotateSessionIps(numSessions, nextCycle, updatedProxyConfig, sessions);
    setSessions((prev) =>
      prev.map((s) => {
        if (s.id <= numSessions) {
          const assigned = rotation.assignments.get(s.id);
          if (assigned) {
            return {
              ...s,
              assignedProxy: assigned.newProxy,
              previousProxy: assigned.previousProxy,
              ipChanged: true,
              ipCycle: nextCycle,
              vpnInfo: undefined,
            };
          }
        }
        return s;
      })
    );

    addLog(
      `StormsIA Proxy Hub: Injected ${cleaned.length} live endpoints from ${sourceLabel} across ${numSessions} sessions (Cycle #${nextCycle}).`,
      undefined,
      'success'
    );
  };

  const handleStormsiaOneClickUpdate = async (isDaemonTriggered = false) => {
    setStormsiaUpdating(true);
    setStormsiaError(null);
    try {
      const data = await fetchStormsiaProxies();
      setStormsiaDataset(data);
      setStormsiaSecondsLeft(stormsiaDaemonIntervalSec);
      addLog(
        `StormsIA ${isDaemonTriggered ? 'Auto-Refresh Daemon' : '1-Click Updater'}: Loaded ${data.stats.all} working proxies (${data.stats.http} HTTP, ${data.stats.socks5} SOCKS5, ${data.stats.socks4} SOCKS4, ${data.stats.uniqueIpPort} unique IP:Port).`,
        undefined,
        'success'
      );

      if (isDaemonTriggered && stormsiaDaemonAutoInject) {
        const pool = data.lists.http.length > 0 ? data.lists.http : data.lists.all;
        if (pool.length > 0) {
          handleInjectStormsiaProxies(pool.slice(0, Math.max(numSessions, MAX_SESSIONS)), 'StormsIA Daemon Auto-Sync');
        }
      }
    } catch (err: any) {
      const msg = err?.message || 'Unable to fetch stormsia/proxy-list';
      setStormsiaError(msg);
      addLog(`StormsIA Proxy Fetcher error: ${msg}`, undefined, 'warning');
    } finally {
      setStormsiaUpdating(false);
    }
  };

  const handleInjectStormsiaTop100 = () => {
    if (!stormsiaDataset) return;
    const pool =
      stormsiaDataset.lists.http.length > 0 ? stormsiaDataset.lists.http : stormsiaDataset.lists.all;
    if (pool.length === 0) return;
    handleInjectStormsiaProxies(pool.slice(0, Math.max(numSessions, MAX_SESSIONS)), 'StormsIA Live HTTP Pool');
  };

  const applySingleSharedVpnToAllSessions = (server: FreeVpnServer, logReason?: string) => {
    setProxy((prev) => ({
      ...prev,
      vpnMode: true,
      vpnSameForAll: true,
      vpnServerId: server.id,
      vpnCountry: prev.vpnCountry && prev.vpnCountry !== 'ALL' ? server.countryCode : prev.vpnCountry || 'ALL',
      mode: 'single',
      server: server.endpoint,
    }));
    setSessions((prev) =>
      prev.map((s) => ({
        ...s,
        assignedProxy: server.endpoint,
        vpnInfo: {
          country: server.country,
          countryCode: server.countryCode,
          flag: server.flag,
          city: server.city,
          ping: server.pingMs,
          protocol: server.protocol,
        },
      }))
    );
    if (logReason) {
      addLog(
        `${logReason}: All ${MAX_SESSIONS} sessions locked to single VPN ${server.flag} ${server.country} (${server.endpoint} • ${server.pingMs}ms).`,
        undefined,
        'success'
      );
    }
  };

  // Initial background sync of StormsIA live proxies & real port-probed VPN relays on mount
  useEffect(() => {
    handleStormsiaOneClickUpdate(false);
    (async () => {
      try {
        const res = await fetchLiveVpnRelays(false);
        if (res.relays.length > 0) {
          setLiveVpnRelays(res.relays);
          setLiveVpnRelaysStore(res.relays);
          const primaryVpn = res.relays[0];
          applySingleSharedVpnToAllSessions(
            primaryVpn,
            `Live VPN Engine (Probed ${res.totalProbed} endpoints, ${res.relays.length} live)`
          );
        }
      } catch {
        // Non-blocking; user can rescan anytime in VPN & Ports modal
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep all 5 sessions synced to ONE single VPN whenever country changes in Same-VPN mode
  useEffect(() => {
    if (!proxy.vpnMode || proxy.vpnSameForAll === false || proxy.vpnServerId || liveVpnRelays.length === 0) {
      return;
    }
    const chosen = getSharedVpnServer(proxy.vpnCountry || 'ALL', undefined, 0, liveVpnRelays);
    if (chosen) {
      applySingleSharedVpnToAllSessions(
        chosen,
        `Single VPN (${proxy.vpnCountry === 'ALL' || !proxy.vpnCountry ? 'Global Fastest' : proxy.vpnCountry})`
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proxy.vpnCountry, proxy.vpnMode, proxy.vpnSameForAll, proxy.vpnServerId, liveVpnRelays]);

  const stormsiaUpdateRef = useRef(handleStormsiaOneClickUpdate);
  useEffect(() => {
    stormsiaUpdateRef.current = handleStormsiaOneClickUpdate;
  });

  // Reset countdown when user changes daemon interval
  useEffect(() => {
    setStormsiaSecondsLeft(stormsiaDaemonIntervalSec);
  }, [stormsiaDaemonIntervalSec]);

  // Continuous 10-minute (configurable) Auto-Refresh Daemon countdown
  useEffect(() => {
    if (!stormsiaDaemonEnabled) return;
    const timer = setInterval(() => {
      setStormsiaSecondsLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [stormsiaDaemonEnabled, stormsiaDaemonIntervalSec]);

  // Trigger daemon refresh outside the state updater to avoid double-firing & stale closures
  useEffect(() => {
    if (!stormsiaDaemonEnabled || stormsiaSecondsLeft > 0) return;
    setStormsiaSecondsLeft(stormsiaDaemonIntervalSec);
    stormsiaUpdateRef.current(true);
  }, [stormsiaDaemonEnabled, stormsiaSecondsLeft, stormsiaDaemonIntervalSec]);

  // Reset auto-refresh countdown whenever interval changes
  useEffect(() => {
    setAutoRefreshSecondsLeft(autoRefreshIntervalSec);
  }, [autoRefreshIntervalSec]);

  // Tick auto-refresh countdown while idle (pauses during active runs)
  useEffect(() => {
    if (!autoRefreshEnabled || isRunning) return;
    const timer = setInterval(() => {
      setAutoRefreshSecondsLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [autoRefreshEnabled, isRunning, autoRefreshIntervalSec]);

  const handleStartRef = useRef<() => void>(() => {});

  const handleUpdateSessionFootprint = (sessionId: number, footprint: BrowserFootprint) => {
    setSessions((prev) =>
      prev.map((s) => (s.id === sessionId ? { ...s, footprint } : s))
    );
    addLog(
      `🎭 Footprint Updated for Session #${sessionId}: ${footprint.os} • ${footprint.browser} • GPU: ${footprint.gpuRenderer}`,
      sessionId,
      'info'
    );
  };

  const handleApplyFootprintToAll = (footprint: BrowserFootprint) => {
    setSessions((prev) =>
      prev.map((s) => ({
        ...s,
        footprint: { ...footprint, id: `fp-session-${s.id}` },
      }))
    );
    addLog(
      `🎭 Applied "${footprint.os} - ${footprint.browser}" footprint to all ${sessions.length} sessions`,
      undefined,
      'success'
    );
  };

  const handleRandomizeAllFootprints = () => {
    setSessions((prev) =>
      prev.map((s, idx) => ({
        ...s,
        footprint: randomizeFootprint(
          s.footprint || buildFootprintFromConfig(s.config, idx),
          Date.now() + idx * 7
        ),
      }))
    );
    addLog(
      `🎲 Randomizer: Generated ${sessions.length} unique realistic device footprints across all sessions`,
      undefined,
      'success'
    );
  };

  const handleOpenFootprintModal = (session?: SessionData) => {
    if (session) {
      setFootprintModalSessionId(session.id);
    }
    setIsFootprintModalOpen(true);
  };

  // Diagnostic Report for Auto Bug Fixer
  const diagnosticReport = useMemo(() => {
    return runSystemDiagnostics(url, proxy, redirectConfig, sessions);
  }, [url, proxy, redirectConfig, sessions]);

  // Single-session auto-repair function
  const handleAutoHealSession = (sessionId: number) => {
    if (proxy.vpnMode && proxy.vpnSameForAll !== false) {
      const sharedVpn = getSharedVpnServer(
        proxy.vpnCountry || 'ALL',
        proxy.vpnServerId,
        0,
        liveVpnRelays
      );
      setSessions((prev) =>
        prev.map((s) =>
          s.id === sessionId
            ? {
                ...s,
                status: 'WAITING',
                error: null,
                httpStatus: null,
                assignedProxy: sharedVpn.endpoint,
                vpnInfo: {
                  country: sharedVpn.country,
                  countryCode: sharedVpn.countryCode,
                  flag: sharedVpn.flag,
                  city: sharedVpn.city,
                  ping: sharedVpn.pingMs,
                  protocol: sharedVpn.protocol,
                },
              }
            : s
        )
      );
      addLog(
        `🛡️ Auto-Bug Fixer: Session ${String(sessionId).padStart(2, '0')} repaired on shared VPN ${sharedVpn.endpoint} (${sharedVpn.country})`,
        sessionId,
        'success'
      );
      return;
    }

    const backupNodes = autoPickBestNodes(MAX_SESSIONS);
    const chosenNode = backupNodes[sessionId % backupNodes.length];

    setSessions((prev) =>
      prev.map((s) => {
        if (s.id === sessionId) {
          return {
            ...s,
            status: 'WAITING',
            error: null,
            httpStatus: null,
            assignedProxy: chosenNode.endpoint,
            vpnInfo: {
              country: chosenNode.country,
              countryCode: chosenNode.countryCode,
              flag: chosenNode.flag,
              city: chosenNode.city || chosenNode.country,
              ping: chosenNode.pingMs,
            },
          };
        }
        return s;
      })
    );

    addLog(
      `🛡️ Auto-Bug Fixer: Session ${String(sessionId).padStart(2, '0')} repaired. Assigned node ${chosenNode.endpoint} (${chosenNode.country})`,
      sessionId,
      'success'
    );
  };

  // Manual IP rotation across all sessions (keeps single shared VPN synced across all 5 sessions when vpnSameForAll is ON)
  const handleManualRotateIps = () => {
    const nextCycle = ipChangeCycle + 1;
    setIpChangeCycle(nextCycle);

    const rotation = rotateSessionIps(numSessions, nextCycle, proxy, sessions, liveVpnRelays, true);

    if (rotation.sharedVpnServer) {
      const nextShared = rotation.sharedVpnServer;
      setProxy((prev) => ({
        ...prev,
        vpnServerId: nextShared.id,
        server: nextShared.endpoint,
      }));
    }

    setSessions((prev) =>
      prev.map((s) => {
        if (s.id <= numSessions) {
          const assigned = rotation.assignments.get(s.id);
          if (assigned) {
            return {
              ...s,
              assignedProxy: assigned.newProxy,
              previousProxy: assigned.previousProxy,
              ipChanged: true,
              ipCycle: nextCycle,
              vpnInfo: assigned.vpnInfo !== undefined ? assigned.vpnInfo : s.vpnInfo,
            };
          }
        }
        return s;
      })
    );

    addLog(
      rotation.sharedVpnServer
        ? `🔄 Single Shared VPN Switched (Cycle #${nextCycle}): All ${numSessions} sessions now on ${rotation.sharedVpnServer.flag} ${rotation.sharedVpnServer.country} (${rotation.sharedVpnServer.endpoint})`
        : `🔄 Auto IP Changer: Manually rotated ${rotation.uniqueIpsCount} fresh IPs across ${numSessions} sessions (Cycle #${nextCycle})`,
      undefined,
      'success'
    );
  };

  const handleOpenLivePreview = (session?: SessionData) => {
    setWebPreviewSession(session || null);
    setIsWebPreviewOpen(true);
  };

  // Active timers & abort controllers tracking for clean stop/cancel capability
  const activeTimeouts = useRef<{ [key: number]: ReturnType<typeof setTimeout>[] }>({});
  const activeAbortControllers = useRef<{ [key: number]: AbortController }>({});
  const runIdRef = useRef<number>(0);

  const clearAllTimers = () => {
    runIdRef.current += 1;
    Object.keys(activeTimeouts.current).forEach((key) => {
      const timers = activeTimeouts.current[Number(key)];
      if (Array.isArray(timers)) {
        timers.forEach((t) => clearTimeout(t));
      }
    });
    activeTimeouts.current = {};
    Object.keys(activeAbortControllers.current).forEach((key) => {
      try {
        activeAbortControllers.current[Number(key)]?.abort();
      } catch {
        // ignore abort error
      }
    });
    activeAbortControllers.current = {};
  };

  const addLog = (message: string, sessionId?: number, level: LogEntry['level'] = 'info') => {
    const timeStr = new Date().toLocaleTimeString('en-US', { hour12: false });
    setLogs((prev) => [
      ...prev.slice(-499),
      {
        id: Date.now() + Math.random(),
        time: timeStr,
        sessionId,
        message,
        level,
      },
    ]);
  };

  const activeSessions = useMemo(() => {
    return sessions.slice(0, numSessions);
  }, [sessions, numSessions]);

  // Compute live summary statistics across selected sessions
  const summary = useMemo<TestSummary>(() => {
    const total = activeSessions.length;
    const running = activeSessions.filter((s) => s.status === 'RUNNING' || s.status === 'STARTING').length;
    const loaded = activeSessions.filter((s) => s.status === 'LOADED').length;
    const failed = activeSessions.filter((s) => s.status === 'FAILED').length;
    const stopped = activeSessions.filter((s) => s.status === 'STOPPED').length;
    const waiting = activeSessions.filter((s) => s.status === 'WAITING').length;

    const loadTimes = activeSessions
      .map((s) => s.loadTime)
      .filter((t): t is number => t !== null && typeof t === 'number');

    const avgLoadTime =
      loadTimes.length > 0
        ? parseFloat((loadTimes.reduce((a, b) => a + b, 0) / loadTimes.length).toFixed(2))
        : null;

    const fastestLoad = loadTimes.length > 0 ? Math.min(...loadTimes) : null;
    const slowestLoad = loadTimes.length > 0 ? Math.max(...loadTimes) : null;

    return {
      total,
      running,
      loaded,
      failed,
      stopped,
      waiting,
      avgLoadTime,
      fastestLoad,
      slowestLoad,
    };
  }, [activeSessions]);

  // Start Real Multi-Session Testing Suite
  const handleStart = async () => {
    setAppBanner(null);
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
      const msg = check.message || 'Please enter a valid public http:// or https:// URL.';
      setAppBanner({ message: msg, level: 'error' });
      addLog(`URL Validation failed: ${msg}`, undefined, 'error');
      return;
    }

    if (redirectConfig.enabled && redirectConfig.customDestination && redirectConfig.customDestination.trim()) {
      const destCheck = validateUrl(redirectConfig.customDestination.trim());
      if (!destCheck.valid) {
        const msg = `Invalid Custom Destination URL: ${destCheck.message}`;
        setAppBanner({ message: msg, level: 'error' });
        addLog(msg, undefined, 'error');
        return;
      }
    }

    if (proxy.autoFetchOnStart === false && proxy.mode === 'single' && proxy.server && proxy.server.trim()) {
      const singleCheck = validateProxyString(proxy.server.trim());
      if (!singleCheck.valid) {
        const msg = 'Invalid Proxy Server: Must be host:port pointing to a public IP (private/local hosts blocked).';
        setAppBanner({ message: msg, level: 'error' });
        addLog(msg, undefined, 'error');
        return;
      }
    }

    let effectiveVpnMode = !!proxy.vpnMode;
    if (!effectiveVpnMode && !proxy.server && (!proxy.multiProxyList || !proxy.multiProxyList.trim())) {
      effectiveVpnMode = true;
      setProxy((p) => ({
        ...p,
        vpnMode: true,
        vpnCountry: p.vpnCountry || 'ALL',
      }));
    }

    clearAllTimers();
    const thisRunId = runIdRef.current;
    setIsRunning(true);
    setAutoRefreshSecondsLeft(autoRefreshIntervalSec);

    const targetUrl = check.formattedUrl || effectiveUrl;
    const durSec = parseFloat(duration) || 0;

    // Ensure live port-verified VPN relays are loaded when VPN mode is active
    let activeRelays = liveVpnRelays;
    if (effectiveVpnMode && activeRelays.length === 0) {
      addLog('Probing global VPN relay ports live before launching sessions...', undefined, 'info');
      try {
        const relayRes = await fetchLiveVpnRelays(false);
        if (relayRes.relays.length > 0) {
          activeRelays = relayRes.relays;
          setLiveVpnRelays(relayRes.relays);
          setLiveVpnRelaysStore(relayRes.relays);
        }
      } catch {
        // Proceed with proxy pool fallback
      }
    }

    let currentProxyList = (proxy.multiProxyList || '')
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && validateProxyString(l).valid);

    if (effectiveVpnMode && activeRelays.length > 0) {
      addLog(
        `Live VPN Relay Network Active: ${activeRelays.length} port-verified relays ready (${
          proxy.vpnCountry === 'ALL' || !proxy.vpnCountry ? 'Global Multi-Region' : proxy.vpnCountry
        }).`,
        undefined,
        'success'
      );
    } else if (proxy.autoFetchOnStart !== false) {
      addLog('Fetching live proxies from StormsIA proxy pool...', undefined, 'info');
      try {
        const ghResult = await fetchProxiesFromGitHub('stormsia', numSessions);
        currentProxyList = ghResult.proxies;
        setProxy((p) => ({
          ...p,
          mode: 'multi',
          multiProxyList: ghResult.proxies.join('\n'),
        }));
        addLog(`Mapped ${ghResult.proxies.length} live endpoints from ${ghResult.sourceName}.`, undefined, 'success');
      } catch {
        currentProxyList = FALLBACK_GITHUB_PROXIES.slice(0, numSessions);
        setProxy((p) => ({
          ...p,
          mode: 'multi',
          multiProxyList: currentProxyList.join('\n'),
        }));
      }
    } else if (proxy.mode === 'multi' && currentProxyList.length > 0) {
      addLog(`Multi-proxy mode active with ${currentProxyList.length} verified endpoints.`, undefined, 'info');
    } else if (proxy.mode === 'single' && proxy.server) {
      addLog(`Single proxy relay configured: ${proxy.server}`, undefined, 'info');
    } else {
      const topNodes = autoPickBestNodes(numSessions);
      currentProxyList = topNodes.map((n) => n.endpoint);
      setProxy((p) => ({
        ...p,
        mode: 'multi',
        multiProxyList: currentProxyList.join('\n'),
      }));
    }

    const currentCycle = ipChangeCycle + 1;
    setIpChangeCycle(currentCycle);

    const sameVpnForAll = effectiveVpnMode && proxy.vpnSameForAll !== false;
    const lockedSharedVpn = sameVpnForAll
      ? getSharedVpnServer(proxy.vpnCountry || 'ALL', proxy.vpnServerId, 0, activeRelays)
      : undefined;

    if (lockedSharedVpn) {
      setProxy((prev) => ({
        ...prev,
        vpnMode: true,
        vpnSameForAll: true,
        vpnServerId: lockedSharedVpn.id,
        server: lockedSharedVpn.endpoint,
      }));
    }

    const rotation = rotateSessionIps(
      numSessions,
      currentCycle,
      {
        ...proxy,
        vpnMode: effectiveVpnMode,
        vpnSameForAll: proxy.vpnSameForAll !== false,
        vpnServerId: lockedSharedVpn?.id || proxy.vpnServerId,
        multiProxyList: currentProxyList.join('\n'),
      },
      sessions,
      activeRelays,
      false
    );

    addLog(
      lockedSharedVpn
        ? `Launching REAL test on ${targetUrl} across ${numSessions} sessions — ALL locked to 1 VPN: ${lockedSharedVpn.flag} ${lockedSharedVpn.country} (${lockedSharedVpn.endpoint})...`
        : `Launching REAL network test on ${targetUrl} across ${numSessions} isolated sessions (Cycle #${currentCycle})...`,
      undefined,
      'info'
    );

    // Precompute assignments & footprints synchronously so every session request uses the exact same state
    const sessionLaunchPlan: Array<{
      id: number;
      config: SessionData['config'];
      footprint: BrowserFootprint;
      assignedProxy: string | null;
      vpnInfo?: SessionData['vpnInfo'];
    }> = [];

    const nextSessions = sessions.map((s) => {
      if (s.id <= numSessions) {
        let assigned: string | null = null;
        let vpnInfo: SessionData['vpnInfo'] = undefined;

        if (lockedSharedVpn) {
          assigned = lockedSharedVpn.endpoint;
          vpnInfo = {
            country: lockedSharedVpn.country,
            countryCode: lockedSharedVpn.countryCode,
            flag: lockedSharedVpn.flag,
            city: lockedSharedVpn.city,
            ping: lockedSharedVpn.pingMs,
            protocol: lockedSharedVpn.protocol,
          };
        } else if (autoChangeIpOnStart) {
          const rot = rotation.assignments.get(s.id);
          if (rot) {
            assigned = rot.newProxy;
            vpnInfo = rot.vpnInfo;
          }
        } else if (effectiveVpnMode) {
          const vpnNode = getVpnForSession(s.id - 1, proxy.vpnCountry || 'ALL', currentCycle * 3, activeRelays);
          assigned = vpnNode.endpoint;
          vpnInfo = {
            country: vpnNode.country,
            countryCode: vpnNode.countryCode,
            flag: vpnNode.flag,
            city: vpnNode.city,
            ping: vpnNode.pingMs,
            protocol: vpnNode.protocol,
          };
        } else if ((proxy.autoFetchOnStart !== false || proxy.mode === 'multi') && currentProxyList.length > 0) {
          assigned = currentProxyList[(s.id - 1) % currentProxyList.length];
        } else if (proxy.mode === 'single' && proxy.server) {
          assigned = proxy.server;
        }

        const activeFootprint = autoRandomizeFootprintsOnStart
          ? randomizeFootprint(s.footprint || buildFootprintFromConfig(s.config, s.id - 1), currentCycle * 17 + s.id)
          : (s.footprint || buildFootprintFromConfig(s.config, s.id - 1));

        sessionLaunchPlan.push({
          id: s.id,
          config: s.config,
          footprint: activeFootprint,
          assignedProxy: assigned,
          vpnInfo,
        });

        return {
          ...s,
          status: 'STARTING' as const,
          footprint: activeFootprint,
          assignedProxy: assigned,
          previousProxy: s.assignedProxy || null,
          ipChanged: autoChangeIpOnStart,
          ipCycle: currentCycle,
          vpnInfo,
          startTime: new Date().toLocaleTimeString('en-US', { hour12: false }),
          endTime: null,
          error: null,
          httpStatus: null,
          loadTime: null,
          finalUrl: null,
          isRedirected: false,
          redirectFrom: null,
          duration: null,
        };
      }
      return {
        ...s,
        status: 'WAITING' as const,
        assignedProxy: null,
        error: null,
        httpStatus: null,
        loadTime: null,
        finalUrl: null,
        isRedirected: false,
        redirectFrom: null,
        duration: null,
      };
    });

    setSessions(nextSessions);

    // Execute real /api/check-session calls in controlled concurrent batches (8 parallel workers)
    const CONCURRENCY = 8;
    let nextIdx = 0;
    let tunneledCount = 0;
    let loadedCount = 0;

    const runWorker = async () => {
      while (nextIdx < sessionLaunchPlan.length) {
        if (runIdRef.current !== thisRunId) return;
        const plan = sessionLaunchPlan[nextIdx++];
        const sessionId = plan.id;
        const label = `Session ${sessionId < 10 ? `0${sessionId}` : sessionId}`;

        setSessions((prev) =>
          prev.map((s) => (s.id === sessionId ? { ...s, status: 'RUNNING' } : s))
        );

        const controller = new AbortController();
        activeAbortControllers.current[sessionId] = controller;

        try {
          const fpEncoded = encodeFootprintParam(plan.footprint);
          const proxyQuery = plan.assignedProxy ? `&proxy=${encodeURIComponent(plan.assignedProxy)}` : '';
          const checkUrl = `/api/check-session?url=${encodeURIComponent(targetUrl)}&fp=${encodeURIComponent(fpEncoded)}&sid=${sessionId}${proxyQuery}&_t=${Date.now()}`;

          const resp = await fetch(checkUrl, {
            signal: controller.signal,
            cache: 'no-store',
          });
          const data = await resp.json();

          if (runIdRef.current !== thisRunId) return;

          const effectiveFinalUrl =
            redirectConfig.enabled && redirectConfig.customDestination?.trim()
              ? redirectConfig.customDestination.trim()
              : data.finalUrl || targetUrl;
          const normFinal = effectiveFinalUrl.replace(/\/+$/, '');
          const normTarget = targetUrl.replace(/\/+$/, '');
          const isRedirected =
            Boolean(data.isRedirected) ||
            (normFinal !== normTarget && Boolean(effectiveFinalUrl));
          const loadDuration = Number(data.loadTimeSec || 0.25);
          const httpStatus = Number(data.httpStatus || 0);

          if (data.routedViaProxy) tunneledCount++;

          if (data.ok && httpStatus > 0) {
            loadedCount++;
            const shot = generateCanvasScreenshot(
              targetUrl,
              label,
              plan.config.name,
              plan.config.viewport,
              httpStatus,
              loadDuration,
              isRedirected
                ? {
                    isRedirected: true,
                    redirectFrom: targetUrl,
                    finalUrl: effectiveFinalUrl,
                  }
                : undefined,
              plan.vpnInfo
                ? {
                    flag: plan.vpnInfo.flag,
                    country: plan.vpnInfo.country,
                    endpoint: plan.assignedProxy || '',
                    ping: data.latencyMs || plan.vpnInfo.ping,
                  }
                : undefined
            );

            const holdMs = durSec > 0 ? Math.min(durSec * 1000, 15000) : 0;
            const finishSession = () => {
              if (runIdRef.current !== thisRunId) return;
              setSessions((prev) =>
                prev.map((s) =>
                  s.id === sessionId
                    ? {
                        ...s,
                        endTime: new Date().toLocaleTimeString('en-US', { hour12: false }),
                        duration: parseFloat((loadDuration + holdMs / 1000).toFixed(2)),
                      }
                    : s
                )
              );
            };

            setSessions((prev) =>
              prev.map((s) =>
                s.id === sessionId
                  ? {
                      ...s,
                      status: 'LOADED',
                      httpStatus,
                      loadTime: loadDuration,
                      finalUrl: effectiveFinalUrl,
                      isRedirected,
                      redirectFrom: isRedirected ? targetUrl : null,
                      screenshot: shot,
                      vpnInfo: s.vpnInfo
                        ? { ...s.vpnInfo, ping: data.latencyMs || s.vpnInfo.ping }
                        : s.vpnInfo,
                      error: null,
                    }
                  : s
              )
            );

            const routeTag =
              data.tunnelStatus === 'tunneled'
                ? `via LIVE tunnel ${plan.assignedProxy}`
                : data.tunnelStatus === 'fallback-direct'
                  ? `via stealth direct (relay ${plan.assignedProxy} timed out)`
                  : 'via direct stealth';

            addLog(
              `${label}: HTTP ${httpStatus} in ${loadDuration}s (${routeTag})${isRedirected ? ` → ${effectiveFinalUrl}` : ''}`,
              sessionId,
              data.tunnelStatus === 'tunneled' ? 'success' : 'info'
            );

            if (holdMs > 0) {
              activeTimeouts.current[sessionId] = [setTimeout(finishSession, holdMs)];
            } else {
              finishSession();
            }
          } else {
            const errMsg = data.error || `HTTP ${httpStatus || 'Error'} connecting to target`;
            setSessions((prev) =>
              prev.map((s) =>
                s.id === sessionId
                  ? {
                      ...s,
                      status: 'FAILED',
                      httpStatus: httpStatus || null,
                      loadTime: loadDuration || null,
                      error: errMsg,
                      endTime: new Date().toLocaleTimeString('en-US', { hour12: false }),
                    }
                  : s
              )
            );
            addLog(`${label} failed: ${errMsg}`, sessionId, 'error');
          }
        } catch (err: any) {
          if (err?.name === 'AbortError' || runIdRef.current !== thisRunId) return;
          const errMsg = err?.message || 'Network request failed';
          setSessions((prev) =>
            prev.map((s) =>
              s.id === sessionId
                ? {
                    ...s,
                    status: 'FAILED',
                    error: errMsg,
                    endTime: new Date().toLocaleTimeString('en-US', { hour12: false }),
                  }
                : s
            )
          );
          addLog(`${label} error: ${errMsg}`, sessionId, 'error');
        } finally {
          delete activeAbortControllers.current[sessionId];
        }
      }
    };

    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, sessionLaunchPlan.length) }, () => runWorker()));

    if (runIdRef.current === thisRunId) {
      setIsRunning(false);
      addLog(
        `Run completed: ${loadedCount}/${numSessions} sessions loaded live (${tunneledCount} tunneled directly via public VPN/proxy ports).`,
        undefined,
        loadedCount > 0 ? 'success' : 'warning'
      );
    }
  };

  useEffect(() => {
    handleStartRef.current = handleStart;
  });

  // Trigger automatic session refresh when countdown reaches 0
  useEffect(() => {
    if (!autoRefreshEnabled || isRunning || autoRefreshSecondsLeft > 0) return;
    setAutoRefreshSecondsLeft(autoRefreshIntervalSec);
    addLog(
      `⏱️ Auto-Refresh (${autoRefreshIntervalSec}s): Refreshing all ${numSessions} session(s) automatically...`,
      undefined,
      'info'
    );
    handleStartRef.current();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRefreshEnabled, isRunning, autoRefreshSecondsLeft, autoRefreshIntervalSec]);

  // Stop all active sessions
  const handleStopAll = () => {
    clearAllTimers();
    setIsRunning(false);
    setAutoRefreshEnabled(false);
    setAutoRefreshSecondsLeft(autoRefreshIntervalSec);

    setSessions((prev) =>
      prev.map((s) => {
        if (s.status === 'RUNNING' || s.status === 'STARTING') {
          return {
            ...s,
            status: 'STOPPED',
            endTime: new Date().toLocaleTimeString('en-US', { hour12: false }),
            error: 'Session stopped by user',
          };
        }
        return s;
      })
    );

    addLog('STOP ALL issued. All in-flight session requests cancelled cleanly.', undefined, 'warning');
  };

  // Stop an individual session
  const handleStopSession = (sessionId: number) => {
    if (activeTimeouts.current[sessionId]) {
      activeTimeouts.current[sessionId].forEach(clearTimeout);
      delete activeTimeouts.current[sessionId];
    }
    if (activeAbortControllers.current[sessionId]) {
      try {
        activeAbortControllers.current[sessionId].abort();
      } catch {
        // ignore
      }
      delete activeAbortControllers.current[sessionId];
    }

    setSessions((prev) =>
      prev.map((s) => {
        if (s.id === sessionId) {
          return {
            ...s,
            status: 'STOPPED',
            endTime: new Date().toLocaleTimeString('en-US', { hour12: false }),
            error: 'Terminated individually by user',
          };
        }
        return s;
      })
    );

    addLog(
      `Session ${sessionId < 10 ? `0${sessionId}` : sessionId} cancelled.`,
      sessionId,
      'warning'
    );
  };

  // Take on-demand screenshot of a session
  const handleTakeScreenshot = (sessionId: number) => {
    const session = sessions.find((s) => s.id === sessionId);
    if (!session) return;

    const shot = generateCanvasScreenshot(
      session.finalUrl || url || 'https://example.com',
      session.name,
      session.config.name,
      session.config.viewport,
      session.httpStatus || 200,
      session.loadTime || 1.2,
      session.isRedirected
        ? {
            isRedirected: true,
            redirectFrom: session.redirectFrom,
            finalUrl: session.finalUrl,
          }
        : undefined,
      session.vpnInfo
        ? {
            flag: session.vpnInfo.flag,
            country: session.vpnInfo.country,
            endpoint: session.assignedProxy || '',
            ping: session.vpnInfo.ping,
          }
        : undefined
    );

    setSessions((prev) =>
      prev.map((s) => (s.id === sessionId ? { ...s, screenshot: shot } : s))
    );

    addLog(
      `Captured QA screenshot for Session ${sessionId < 10 ? `0${sessionId}` : sessionId}`,
      sessionId,
      'info'
    );

    // Open in preview modal
    const updated = { ...session, screenshot: shot };
    setPreviewSession(updated);
  };

  // Clear all data
  const handleClear = () => {
    clearAllTimers();
    setIsRunning(false);
    setAppBanner(null);
    setPreviewSession(null);

    const lockedVpn =
      proxy.vpnMode && proxy.vpnSameForAll !== false && liveVpnRelays.length > 0
        ? getSharedVpnServer(proxy.vpnCountry || 'ALL', proxy.vpnServerId, 0, liveVpnRelays)
        : null;

    setSessions(
      TEST_CONFIGURATIONS.map((config, index) => {
        const id = index + 1;
        return {
          id,
          name: `Session ${String(id).padStart(2, '0')}`,
          status: 'WAITING',
          config,
          footprint: buildFootprintFromConfig(config, index),
          assignedProxy: lockedVpn ? lockedVpn.endpoint : null,
          vpnInfo: lockedVpn
            ? {
                country: lockedVpn.country,
                countryCode: lockedVpn.countryCode,
                flag: lockedVpn.flag,
                city: lockedVpn.city,
                ping: lockedVpn.pingMs,
                protocol: lockedVpn.protocol,
              }
            : undefined,
          httpStatus: null,
          loadTime: null,
          finalUrl: null,
          isRedirected: false,
          redirectFrom: null,
          error: null,
          startTime: null,
          endTime: null,
          duration: null,
          screenshot: null,
        };
      })
    );

    setLogs([
      {
        id: Date.now(),
        time: new Date().toLocaleTimeString('en-US', { hour12: false }),
        message: 'Dashboard cleared. Ready for authorized website testing.',
        level: 'info',
      },
    ]);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-4 md:p-6 lg:p-8 selection:bg-blue-600 selection:text-white">
      <div className="max-w-[1560px] mx-auto">
        {/* Header */}
        <TopBar
          onOpenWebPreview={() => handleOpenLivePreview()}
          onOpenFreeVpn={() => setIsFreeVpnModalOpen(true)}
          onOpenAutoFinder={() => setIsAutoFinderOpen(true)}
          onOpenAutoBugFixer={() => setIsAutoBugFixerOpen(true)}
          onOpenFootprintChanger={() => handleOpenFootprintModal()}
          onOpenStormsiaHub={() => setIsStormsiaHubOpen(true)}
          stormsiaCount={stormsiaDataset?.stats.all || 0}
          stormsiaDaemonActive={stormsiaDaemonEnabled}
          stormsiaCountdown={stormsiaCountdownLabel}
          liveVpnCount={liveVpnRelays.length}
          isVpnActive={!!proxy.vpnMode}
          vpnCountry={proxy.vpnCountry === 'ALL' || !proxy.vpnCountry ? 'Global' : proxy.vpnCountry}
          hasIssues={diagnosticReport.status === 'critical_errors' || diagnosticReport.issues.length > 0}
          autoChangeIpOnStart={autoChangeIpOnStart}
          ipChangeCycle={ipChangeCycle}
          onManualRotateIps={handleManualRotateIps}
        />

        {appBanner && (
          <div
            className={`mb-4 px-4 py-2.5 rounded-lg border text-xs flex items-center justify-between gap-2 ${
              appBanner.level === 'error'
                ? 'bg-rose-950/60 border-rose-700/60 text-rose-200'
                : 'bg-amber-950/60 border-amber-700/60 text-amber-200'
            }`}
          >
            <span>{appBanner.message}</span>
            <button
              type="button"
              onClick={() => setAppBanner(null)}
              className="text-xs font-bold opacity-80 hover:opacity-100 px-1 cursor-pointer"
            >
              ✕
            </button>
          </div>
        )}

        {/* Top Control Panel */}
        <ControlPanel
          url={url}
          setUrl={setUrl}
          numSessions={numSessions}
          setNumSessions={setNumSessions}
          duration={duration}
          setDuration={setDuration}
          proxy={proxy}
          setProxy={setProxy}
          redirectConfig={redirectConfig}
          setRedirectConfig={setRedirectConfig}
          isRunning={isRunning}
          onStart={handleStart}
          onStopAll={handleStopAll}
          onClear={handleClear}
          onOpenFreeVpn={() => setIsFreeVpnModalOpen(true)}
          onOpenAutoFinder={() => setIsAutoFinderOpen(true)}
          onOpenAutoBugFixer={() => setIsAutoBugFixerOpen(true)}
          onOpenFootprintChanger={() => handleOpenFootprintModal()}
          autoHealEnabled={autoHealEnabled}
          setAutoHealEnabled={setAutoHealEnabled}
          diagnosticIssuesCount={diagnosticReport.totalIssues}
          autoChangeIpOnStart={autoChangeIpOnStart}
          setAutoChangeIpOnStart={setAutoChangeIpOnStart}
          autoRandomizeFootprintsOnStart={autoRandomizeFootprintsOnStart}
          setAutoRandomizeFootprintsOnStart={setAutoRandomizeFootprintsOnStart}
          ipChangeCycle={ipChangeCycle}
          onManualRotateIps={handleManualRotateIps}
          stormsiaDataset={stormsiaDataset}
          stormsiaUpdating={stormsiaUpdating}
          stormsiaDaemonEnabled={stormsiaDaemonEnabled}
          setStormsiaDaemonEnabled={setStormsiaDaemonEnabled}
          stormsiaCountdown={stormsiaCountdownLabel}
          onStormsiaOneClickUpdate={() => handleStormsiaOneClickUpdate(false)}
          onOpenStormsiaHub={() => setIsStormsiaHubOpen(true)}
          onInjectStormsiaTop100={handleInjectStormsiaTop100}
          liveVpnCount={liveVpnRelays.length}
          autoRefreshEnabled={autoRefreshEnabled}
          setAutoRefreshEnabled={setAutoRefreshEnabled}
          autoRefreshIntervalSec={autoRefreshIntervalSec}
          setAutoRefreshIntervalSec={setAutoRefreshIntervalSec}
          autoRefreshSecondsLeft={autoRefreshSecondsLeft}
        />

        {/* Top Metrics Summary */}
        <SummaryBar summary={summary} />

        {/* Isolated Browser Sessions Grid (Up to 5 Sessions) */}
        <SessionGrid
          sessions={activeSessions}
          targetUrl={url}
          onTakeScreenshot={handleTakeScreenshot}
          onViewScreenshot={(s) => setPreviewSession(s)}
          onStopSession={handleStopSession}
          onOpenLivePreview={handleOpenLivePreview}
          onAutoHealSession={handleAutoHealSession}
          onOpenFootprint={handleOpenFootprintModal}
        />

        {/* Global Live Audit & Execution Logs Panel */}
        <LogsPanel
          logs={logs}
          onClearLogs={() => setLogs([])}
        />

        {/* Screenshot Preview Modal */}
        <ScreenshotModal
          session={previewSession}
          onClose={() => setPreviewSession(null)}
        />

        {/* Interactive Web Preview & Device Inspector Modal */}
        <WebPreviewModal
          isOpen={isWebPreviewOpen}
          onClose={() => setIsWebPreviewOpen(false)}
          targetUrl={url}
          session={
            webPreviewSession
              ? sessions.find((s) => s.id === webPreviewSession.id) || webPreviewSession
              : sessions[0] || null
          }
        />

        {/* Live VPN Relays, Port Scanner & Real IP Verifier Modal */}
        <FreeVpnModal
          isOpen={isFreeVpnModalOpen}
          onClose={() => setIsFreeVpnModalOpen(false)}
          proxyConfig={proxy}
          setProxyConfig={setProxy}
          activeServerId={proxy.vpnServerId}
          onSelectSpecificServer={(server) =>
            applySingleSharedVpnToAllSessions(server, 'Single Shared VPN Locked')
          }
          liveRelays={liveVpnRelays}
          onRelaysUpdated={(relays) => {
            setLiveVpnRelays(relays);
            setLiveVpnRelaysStore(relays);
          }}
          onNotify={(msg, lvl) => addLog(msg, undefined, lvl)}
        />

        {/* ⚡ Auto Finder Modal (Scrapes & benchmarks proxies & VPNs) */}
        <AutoFinderModal
          isOpen={isAutoFinderOpen}
          onClose={() => setIsAutoFinderOpen(false)}
          proxyConfig={proxy}
          setProxyConfig={setProxy}
          onNotify={(msg, lvl) => addLog(msg, undefined, lvl)}
        />

        {/* 🛠️ Auto Bug Fixer Modal (Diagnostics & 1-Click System Healing) */}
        <AutoBugFixerModal
          isOpen={isAutoBugFixerOpen}
          onClose={() => setIsAutoBugFixerOpen(false)}
          targetUrl={url}
          setTargetUrl={setUrl}
          proxyConfig={proxy}
          setProxyConfig={setProxy}
          redirectConfig={redirectConfig}
          setRedirectConfig={setRedirectConfig}
          sessions={sessions}
          setSessions={setSessions}
          autoHealEnabled={autoHealEnabled}
          setAutoHealEnabled={setAutoHealEnabled}
          onAddLog={(msg, lvl) => addLog(msg, undefined, lvl)}
        />

        {/* 🎭 Browser Footprint Changer Modal (Anti-Fingerprint Engine) */}
        <FootprintChangerModal
          isOpen={isFootprintModalOpen}
          onClose={() => setIsFootprintModalOpen(false)}
          sessions={sessions}
          selectedSessionId={footprintModalSessionId}
          onUpdateSessionFootprint={handleUpdateSessionFootprint}
          onApplyFootprintToAll={handleApplyFootprintToAll}
          onRandomizeAllFootprints={handleRandomizeAllFootprints}
          onAddLog={(msg, lvl) => addLog(msg, undefined, lvl)}
        />

        {/* StormsIA Live Proxy Hub, Auto-Refresh Daemon, Live Proxy Tester & Scripts */}
        <StormsiaProxyHubModal
          isOpen={isStormsiaHubOpen}
          onClose={() => setIsStormsiaHubOpen(false)}
          dataset={stormsiaDataset}
          isUpdating={stormsiaUpdating}
          updateError={stormsiaError}
          onOneClickUpdate={() => handleStormsiaOneClickUpdate(false)}
          daemonEnabled={stormsiaDaemonEnabled}
          setDaemonEnabled={setStormsiaDaemonEnabled}
          daemonIntervalSec={stormsiaDaemonIntervalSec}
          setDaemonIntervalSec={setStormsiaDaemonIntervalSec}
          daemonSecondsLeft={stormsiaSecondsLeft}
          daemonAutoInject={stormsiaDaemonAutoInject}
          setDaemonAutoInject={setStormsiaDaemonAutoInject}
          proxyConfig={proxy}
          setProxyConfig={setProxy}
          onInjectProxies={handleInjectStormsiaProxies}
          onNotify={(msg, lvl) => addLog(msg, undefined, lvl)}
        />
      </div>
    </div>
  );
}
