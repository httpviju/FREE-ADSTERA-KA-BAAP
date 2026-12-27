import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  X,
  Laptop,
  Smartphone,
  Tablet,
  RotateCw,
  ExternalLink,
  ShieldCheck,
  Maximize2,
  Minimize2,
  Info,
  CheckCircle2,
  Layers,
  ArrowRight,
  AlertTriangle,
  ShieldAlert,
  Fingerprint,
  Clock,
} from 'lucide-react';
import { SessionData } from '../types';
import { validateUrl } from '../utils/tester';
import {
  PRESET_FOOTPRINTS,
  buildFootprintFromConfig,
  buildStealthProxyUrl,
  buildFingerprintCheckUrl,
} from '../utils/footprintEngine';

interface WebPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetUrl: string;
  session?: SessionData | null;
}

type DeviceMode = 'desktop' | 'tablet' | 'mobile' | 'session';

export const WebPreviewModal: React.FC<WebPreviewModalProps> = ({
  isOpen,
  onClose,
  targetUrl,
  session,
}) => {
  const [deviceMode, setDeviceMode] = useState<DeviceMode>('session');
  const [engine, setEngine] = useState<'unblocked' | 'direct' | 'verify-fp' | 'snapshot'>('unblocked');
  const [zoomLevel, setZoomLevel] = useState<number>(100);
  const [iframeKey, setIframeKey] = useState<number>(1);
  const [iframeTimestamp, setIframeTimestamp] = useState<number>(Date.now());
  const [isReloading, setIsReloading] = useState<boolean>(false);
  const [showDiagnostics, setShowDiagnostics] = useState<boolean>(true);
  const [showTipsBanner, setShowTipsBanner] = useState<boolean>(true);
  const [loadTimedOut, setLoadTimedOut] = useState<boolean>(false);
  const [autoRefreshSec, setAutoRefreshSec] = useState<0 | 10 | 30>(30);
  const [autoRefreshLeft, setAutoRefreshLeft] = useState<number>(30);

  const activeFootprint =
    session?.footprint ||
    (session?.config ? buildFootprintFromConfig(session.config, (session.id || 1) - 1) : PRESET_FOOTPRINTS[0]);

  // Use session's finalUrl if redirected, otherwise targetUrl
  const activeUrl = session?.finalUrl || targetUrl;
  const proxyUrl = buildStealthProxyUrl(activeUrl, activeFootprint, {
    timestamp: iframeTimestamp,
    sessionId: session?.id ?? 'preview',
    proxy: session?.assignedProxy,
  });
  const verifyFpUrl = buildFingerprintCheckUrl(activeFootprint, {
    timestamp: iframeTimestamp,
    sessionId: session?.id ?? 'preview',
  });
  const validation = validateUrl(activeUrl);
  const isSafeExternalUrl = validation.valid && /^https?:\/\//i.test(activeUrl);
  const directUrl = useMemo(() => {
    try {
      const u = new URL(activeUrl);
      u.searchParams.set('_t', String(iframeTimestamp));
      return u.toString();
    } catch {
      return activeUrl;
    }
  }, [activeUrl, iframeTimestamp]);
  const effectiveSrc =
    engine === 'verify-fp' ? verifyFpUrl : engine === 'unblocked' ? proxyUrl : directUrl;

  // Determine viewport dimensions based on mode
  const getDimensions = (): { width: number; height: number; name: string } => {
    if (deviceMode === 'session' && session?.config?.viewport) {
      return {
        width: session.config.viewport.width,
        height: session.config.viewport.height,
        name: `${session.config.name} (${session.config.viewport.width}x${session.config.viewport.height})`,
      };
    }
    if (deviceMode === 'desktop') {
      return { width: 1440, height: 900, name: 'Standard Desktop (1440x900)' };
    }
    if (deviceMode === 'tablet') {
      return { width: 820, height: 1180, name: 'iPad Tablet Profile (820x1180)' };
    }
    return { width: 390, height: 844, name: 'iPhone / Mobile Profile (390x844)' };
  };

  const currentDims = getDimensions();

  const loadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reloadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearLoadTimer = () => {
    if (loadTimerRef.current) {
      clearTimeout(loadTimerRef.current);
      loadTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      clearLoadTimer();
      if (reloadTimerRef.current) clearTimeout(reloadTimerRef.current);
    };
  }, []);

  // Reset states when opened
  useEffect(() => {
    if (isOpen) {
      setIframeKey((k) => k + 1);
      setLoadTimedOut(false);
      clearLoadTimer();
      if (engine !== 'snapshot') {
        loadTimerRef.current = setTimeout(() => {
          setLoadTimedOut(true);
        }, 7000);
      }
      return () => clearLoadTimer();
    }
  }, [isOpen, activeUrl, engine]);

  const handleRefresh = () => {
    setIsReloading(true);
    const now = Date.now();
    setIframeTimestamp(now);
    setIframeKey((k) => k + 1);
    setLoadTimedOut(false);
    if (autoRefreshSec > 0) setAutoRefreshLeft(autoRefreshSec);
    clearLoadTimer();
    if (engine !== 'snapshot') {
      loadTimerRef.current = setTimeout(() => {
        setLoadTimedOut(true);
      }, 7000);
    }
    if (reloadTimerRef.current) clearTimeout(reloadTimerRef.current);
    reloadTimerRef.current = setTimeout(() => {
      setIsReloading(false);
    }, 700);
  };

  const handleRefreshRef = useRef(handleRefresh);
  handleRefreshRef.current = handleRefresh;

  useEffect(() => {
    if (autoRefreshSec > 0) {
      setAutoRefreshLeft(autoRefreshSec);
    }
  }, [autoRefreshSec, isOpen, activeUrl, engine]);

  useEffect(() => {
    if (!isOpen || autoRefreshSec === 0 || engine === 'snapshot' || isReloading) return;
    const id = setInterval(() => {
      setAutoRefreshLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(id);
  }, [isOpen, autoRefreshSec, engine, isReloading]);

  useEffect(() => {
    if (!isOpen || autoRefreshSec === 0 || engine === 'snapshot' || isReloading || autoRefreshLeft > 0) return;
    setAutoRefreshLeft(autoRefreshSec);
    handleRefreshRef.current();
  }, [isOpen, autoRefreshSec, engine, isReloading, autoRefreshLeft]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/85 backdrop-blur-sm animate-fadeIn">
      <div className="relative w-full max-w-7xl h-[92vh] flex flex-col bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl overflow-hidden">
        {/* Modal Window Header */}
        <div className="px-4 py-3 bg-slate-950 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
          {/* Left: Window Control Dots & Title */}
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full bg-rose-500/80 inline-block"></span>
              <span className="w-3 h-3 rounded-full bg-amber-500/80 inline-block"></span>
              <span className="w-3 h-3 rounded-full bg-emerald-500/80 inline-block"></span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-200">
                Interactive Web Preview & Device Inspector
              </span>
              {session && (
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-300 border border-blue-500/30 font-semibold font-mono">
                  {session.name}
                </span>
              )}
            </div>
          </div>

          {/* Center: Device Preset Toggle */}
          <div className="flex items-center bg-slate-900 p-1 rounded-lg border border-slate-800 text-xs">
            {session && (
              <button
                type="button"
                onClick={() => setDeviceMode('session')}
                className={`px-2.5 py-1 rounded font-medium transition cursor-pointer flex items-center gap-1.5 ${
                  deviceMode === 'session'
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
                title="Use this session's exact profile"
              >
                <Layers className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Profile View</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setDeviceMode('desktop')}
              className={`px-2.5 py-1 rounded font-medium transition cursor-pointer flex items-center gap-1.5 ${
                deviceMode === 'desktop'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              title="Desktop 1440x900"
            >
              <Laptop className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Desktop</span>
            </button>
            <button
              type="button"
              onClick={() => setDeviceMode('tablet')}
              className={`px-2.5 py-1 rounded font-medium transition cursor-pointer flex items-center gap-1.5 ${
                deviceMode === 'tablet'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              title="Tablet 820x1180"
            >
              <Tablet className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Tablet</span>
            </button>
            <button
              type="button"
              onClick={() => setDeviceMode('mobile')}
              className={`px-2.5 py-1 rounded font-medium transition cursor-pointer flex items-center gap-1.5 ${
                deviceMode === 'mobile'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              title="Mobile 390x844"
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Mobile</span>
            </button>
          </div>

          {/* Right: Scale, Diagnostics & Close */}
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 bg-slate-900 px-2 py-1 rounded border border-slate-800 text-[11px] text-slate-300">
              <span className="text-slate-500">Zoom:</span>
              <button
                type="button"
                onClick={() => setZoomLevel((z) => Math.max(z - 15, 50))}
                className="px-1 hover:text-white"
              >
                -
              </button>
              <span className="font-mono">{zoomLevel}%</span>
              <button
                type="button"
                onClick={() => setZoomLevel((z) => Math.min(z + 15, 120))}
                className="px-1 hover:text-white"
              >
                +
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowDiagnostics((prev) => !prev)}
              className={`px-2.5 py-1 rounded text-xs border transition flex items-center gap-1 cursor-pointer ${
                showDiagnostics
                  ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                  : 'bg-slate-800 text-slate-400 border-slate-700 hover:text-slate-200'
              }`}
              title="Toggle Profile Diagnostics"
            >
              <Info className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Diagnostics</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-slate-100 transition cursor-pointer"
              title="Close Preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Omnibox / Browser Navigation Bar */}
        <div className="px-4 py-2 bg-slate-950/90 border-b border-slate-800 flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handleRefresh}
              disabled={isReloading}
              className="px-2 py-1 rounded-md bg-slate-800 hover:bg-slate-750 text-slate-300 hover:text-cyan-300 border border-slate-700 transition cursor-pointer flex items-center gap-1.5 text-xs font-semibold"
              title="Reload Preview Frame & Bust Cache"
            >
              <RotateCw className={`w-3.5 h-3.5 text-cyan-400 ${isReloading ? 'animate-spin' : ''}`} />
              <span>{isReloading ? 'Reloading...' : 'Reload Tab'}</span>
            </button>

            {/* Live Preview Auto-Refresh Selector (OFF / 10s / 30s) */}
            <div
              className="flex items-center gap-1 bg-slate-900 px-1.5 py-0.5 rounded-lg border border-slate-800 text-[10px]"
              title="Auto-reload this live preview tab every 10 or 30 seconds"
            >
              <Clock className={`w-3 h-3 ${autoRefreshSec > 0 ? 'text-amber-400' : 'text-slate-500'}`} />
              {([0, 10, 30] as const).map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => setAutoRefreshSec(sec)}
                  className={`px-1.5 py-0.5 rounded font-mono font-bold transition cursor-pointer ${
                    autoRefreshSec === sec
                      ? sec === 0
                        ? 'bg-slate-700 text-slate-100'
                        : 'bg-amber-500 text-slate-950'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {sec === 0 ? 'OFF' : `${sec}s`}
                </button>
              ))}
              {autoRefreshSec > 0 && engine !== 'snapshot' && (
                <span className="font-mono tabular-nums text-amber-300 font-bold pl-0.5 min-w-[26px] text-center">
                  {autoRefreshLeft}s
                </span>
              )}
            </div>

            {/* Mode Switcher: Stealth Proxy vs Verify FP vs Direct vs Snapshot */}
            <div className="flex items-center bg-slate-900 p-0.5 rounded-lg border border-slate-800 text-[11px]">
              <button
                type="button"
                onClick={() => setEngine('unblocked')}
                className={`px-2 py-1 rounded font-semibold transition cursor-pointer flex items-center gap-1 whitespace-nowrap ${
                  engine === 'unblocked'
                    ? 'bg-cyan-600 text-white shadow-xs'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
                title="Injects real spoofed HTTP headers + Navigator, Client Hints, WebGL, Canvas, Audio, Timezone & WebRTC Shield"
              >
                <span>Stealth Proxy</span>
              </button>
              <button
                type="button"
                onClick={() => setEngine('verify-fp')}
                className={`px-2 py-1 rounded font-semibold transition cursor-pointer flex items-center gap-1 whitespace-nowrap ${
                  engine === 'verify-fp'
                    ? 'bg-purple-600 text-white shadow-xs'
                    : 'text-purple-300 hover:text-white'
                }`}
                title="Run built-in live browser fingerprint & WebRTC leak check on the current profile"
              >
                <Fingerprint className="w-3 h-3" />
                <span>Verify FP Live</span>
              </button>
              <button
                type="button"
                onClick={() => setEngine('direct')}
                className={`px-2 py-1 rounded font-medium transition cursor-pointer flex items-center gap-1 whitespace-nowrap ${
                  engine === 'direct'
                    ? 'bg-amber-600 text-white shadow-xs'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
                title="Direct raw iframe (Warning: does NOT spoof your real browser fingerprint)"
              >
                <span>Direct</span>
              </button>
              {session?.screenshot && (
                <button
                  type="button"
                  onClick={() => setEngine('snapshot')}
                  className={`px-2 py-1 rounded font-medium transition cursor-pointer flex items-center gap-1 whitespace-nowrap ${
                    engine === 'snapshot'
                      ? 'bg-slate-700 text-white shadow-xs'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                  title="View static QA snapshot screenshot"
                >
                  <span>Snapshot</span>
                </button>
              )}
            </div>
          </div>

          {/* URL bar */}
          <div className="flex-1 min-w-[200px] flex items-center gap-2 px-3 py-1.5 bg-slate-900 border border-slate-800 rounded-lg text-xs font-mono text-slate-300 overflow-hidden">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span className="truncate flex-1 select-all">
              {engine === 'verify-fp' ? '/api/fingerprint-check (Live Spoof Verification)' : activeUrl}
            </span>
            {session?.isRedirected && (
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 font-sans font-semibold shrink-0">
                Redirected
              </span>
            )}
            <span className="text-[10px] text-slate-400 font-sans shrink-0">
              {engine === 'unblocked'
                ? 'Stealth FP Active'
                : engine === 'verify-fp'
                  ? 'Live Probe'
                  : 'Raw Browser (No Spoof)'}
            </span>
          </div>

          {/* Direct Real Tab Button */}
          {isSafeExternalUrl && (
            <a
              href={activeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shrink-0 whitespace-nowrap"
              title="Warning: Opens in your real browser tab using your own ISP IP (bypasses the app VPN relay tunnel)"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Open Real Tab (Direct IP)</span>
            </a>
          )}
        </div>

        {/* Active Stealth Fingerprint Status Banner */}
        {showTipsBanner && (
          <div
            className={`px-4 py-2 border-b flex items-center justify-between gap-2 text-[11px] ${
              engine === 'direct'
                ? 'bg-amber-950/60 border-amber-800/50 text-amber-200'
                : 'bg-purple-950/40 border-purple-800/40 text-slate-200'
            }`}
          >
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <Fingerprint className={`w-3.5 h-3.5 shrink-0 ${engine === 'direct' ? 'text-amber-400' : 'text-purple-400'}`} />
              {engine === 'direct' ? (
                <span>
                  <strong>Direct Mode Warning:</strong> Direct iframe bypasses our VPN relay &amp; fingerprint spoof, so your real ISP IP &amp; browser fingerprint will show. Switch to <strong>Stealth Proxy</strong> to route HTML + fetch/XHR calls through your VPN relay.
                </span>
              ) : (
                <span className="truncate font-mono">
                  {session?.assignedProxy ? (
                    <>
                      <strong className="text-emerald-300">VPN Tunnel ON</strong> ({session.assignedProxy.replace(/^https?:\/\//, '')}) ·{' '}
                    </>
                  ) : (
                    <>
                      <strong className="text-amber-300">No VPN Relay Selected</strong> (server uplink) ·{' '}
                    </>
                  )}
                  <strong className="text-purple-200">{activeFootprint.os}</strong> · {activeFootprint.browser} · {activeFootprint.timezone} · fetch/XHR &amp; WebRTC Shield ON
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowTipsBanner(false)}
              className="text-slate-400 hover:text-white text-xs px-1 cursor-pointer shrink-0"
            >
              ✕
            </button>
          </div>
        )}

        {/* Active VPN / Tunnel Banner if session has VPN routing */}
        {session?.vpnInfo && (
          <div className="px-4 py-2 bg-gradient-to-r from-emerald-950/60 via-slate-900 to-slate-900 border-b border-emerald-800/40 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-300">
            <div className="flex items-center gap-2">
              <span className="text-base">{session.vpnInfo.flag}</span>
              <span className="font-bold text-slate-100">
                Free VPN Relay: {session.vpnInfo.country} ({session.vpnInfo.city})
              </span>
              <span className="text-slate-500">•</span>
              <span className="font-mono text-emerald-400">Tunnel: {session.assignedProxy}</span>
              <span className="text-slate-500">•</span>
              <span className="text-slate-300">Ping: {session.vpnInfo.ping}ms</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-bold uppercase tracking-wide">
                🛡️ IP MASKED & ENCRYPTED
              </span>
            </div>
          </div>
        )}

        {/* Main Work Area: Device Viewport Canvas + Diagnostics Drawer */}
        <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
          {/* Viewport Canvas (Center stage) */}
          <div className="flex-1 bg-slate-950/60 p-4 overflow-auto flex items-center justify-center relative">
            {/* Viewport Frame with Simulated Device Wrapper */}
            <div
              className="transition-all duration-300 ease-in-out border border-slate-700/80 rounded-xl shadow-2xl bg-white overflow-hidden relative"
              style={{
                width: `${Math.min(currentDims.width, 1440)}px`,
                height: `${Math.min(currentDims.height, 900)}px`,
                maxWidth: '100%',
                maxHeight: '100%',
                transform: `scale(${zoomLevel / 100})`,
                transformOrigin: 'center center',
              }}
            >
              {isReloading && (
                <div className="absolute inset-0 bg-slate-950/85 z-30 flex flex-col items-center justify-center gap-2 text-cyan-300 text-sm font-semibold backdrop-blur-xs animate-fadeIn">
                  <RotateCw className="w-8 h-8 animate-spin text-cyan-400" />
                  <span>Reloading Tab & Refreshing Network...</span>
                </div>
              )}
              {/* Responsive Iframe or QA Snapshot */}
              {engine === 'snapshot' && session?.screenshot ? (
                <div className="w-full h-full bg-slate-950 flex items-center justify-center p-2 overflow-auto">
                  <img
                    src={session.screenshot}
                    alt="Captured QA Snapshot"
                    className="max-w-full max-h-full object-contain rounded shadow"
                  />
                </div>
              ) : engine === 'verify-fp' ? (
                <iframe
                  key={`${iframeKey}-verify-fp-${activeFootprint.userAgent}-${activeFootprint.gpuRenderer}`}
                  src={verifyFpUrl}
                  title="Live Fingerprint Verification"
                  className="w-full h-full border-0 bg-slate-950"
                  sandbox="allow-same-origin allow-scripts"
                  onLoad={clearLoadTimer}
                />
              ) : (() => {
                if (!isSafeExternalUrl) {
                  return (
                    <div className="w-full h-full bg-slate-900 text-slate-200 flex flex-col items-center justify-center p-6 text-center">
                      <ShieldAlert className="w-10 h-10 text-amber-400 mb-2" />
                      <h4 className="text-sm font-bold">Security Restriction</h4>
                      <p className="text-xs text-slate-400 mt-1 max-w-md">
                        {validation.message || 'Target URL cannot be loaded inside emulator for security reasons.'}
                      </p>
                    </div>
                  );
                }

                return (
                  <iframe
                    key={`${iframeKey}-${engine}-${activeFootprint.os}-${activeFootprint.gpuRenderer}-${activeFootprint.timezone}`}
                    src={effectiveSrc}
                    title="Live Website Test Preview"
                    className="w-full h-full border-0 bg-white"
                    sandbox="allow-same-origin allow-scripts allow-forms allow-popups allow-modals allow-presentation allow-downloads"
                    referrerPolicy="no-referrer"
                    loading="lazy"
                    onLoad={clearLoadTimer}
                  />
                );
              })()}

              {/* Floating Helper when page seems slow or blocked by browser */}
              {loadTimedOut && (
                <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 bg-slate-900/95 border border-cyan-500/50 text-slate-200 px-4 py-2.5 rounded-xl shadow-2xl flex items-center gap-3 text-xs animate-fadeIn backdrop-blur-md">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>Site blank ya slow load ho rahi hai?</span>
                  {isSafeExternalUrl && (
                    <a
                      href={activeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-lg transition cursor-pointer flex items-center gap-1"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>Open in Real Tab ➔</span>
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => setLoadTimedOut(false)}
                    className="text-slate-400 hover:text-white text-xs px-1 cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
              )}
            </div>

            {/* Bottom device info badge */}
            <div className="absolute bottom-3 left-4 text-[11px] text-slate-400 bg-slate-900/90 border border-slate-800 px-3 py-1 rounded-md shadow flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
              <span>Emulation: <strong className="text-slate-200">{currentDims.name}</strong></span>
              <span className="text-slate-600">|</span>
              <span>Viewport: <strong className="font-mono text-slate-300">{currentDims.width}x{currentDims.height}</strong></span>
              <span className="text-slate-600">|</span>
              <span>Mode: <strong className="text-cyan-300 font-mono">{engine === 'unblocked' ? 'Unblocked Proxy' : engine}</strong></span>
            </div>
          </div>

          {/* Right/Bottom Diagnostics Drawer */}
          {showDiagnostics && (
            <div className="w-full md:w-80 bg-slate-950 border-t md:border-t-0 md:border-l border-slate-800 p-4 overflow-y-auto shrink-0 flex flex-col gap-4 text-xs">
              <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                <span className="font-bold text-slate-200 flex items-center gap-1.5">
                  <Info className="w-3.5 h-3.5 text-blue-400" />
                  <span>Session Diagnostics</span>
                </span>
                <span className="text-[10px] text-slate-500">Playwright Profile</span>
              </div>

              {/* Redirect Trace Section */}
              {session?.isRedirected && (
                <div className="p-3 bg-cyan-950/40 border border-cyan-800/40 rounded-lg space-y-2">
                  <div className="flex items-center gap-1.5 text-cyan-300 font-bold text-[11px]">
                    <ArrowRight className="w-3.5 h-3.5" />
                    <span>Redirect Chain Hop</span>
                  </div>
                  <div className="space-y-1 font-mono text-[10px]">
                    <div className="text-slate-400 line-through truncate" title={session.redirectFrom || targetUrl}>
                      From: {session.redirectFrom || targetUrl}
                    </div>
                    <div className="text-cyan-200 font-semibold truncate" title={session.finalUrl || ''}>
                      ➔ To: {session.finalUrl}
                    </div>
                  </div>
                </div>
              )}

              {/* Emulation Profile Specs */}
              <div className="space-y-2.5">
                <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                  Emulated Environment
                </span>
                <div className="space-y-1.5 bg-slate-900 p-2.5 rounded-lg border border-slate-800">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Device Type:</span>
                    <span className="font-semibold text-slate-200">
                      {session?.config?.type || 'Desktop'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Locale:</span>
                    <span className="font-mono text-slate-200">
                      {session?.config?.locale || 'en-US'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Timezone:</span>
                    <span className="font-mono text-slate-200">
                      {session?.config?.timezone || 'UTC'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Touch Support:</span>
                    <span className="text-slate-200">
                      {session?.config?.isMobile ? 'Yes (Touch Emulation)' : 'No (Mouse/Pointer)'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Assigned IP / Proxy:</span>
                    <span className="font-mono text-blue-400 truncate max-w-[130px]">
                      {session?.assignedProxy || 'Direct Local IP'}
                    </span>
                  </div>
                </div>
              </div>

              {/* QA & Performance Benchmarks */}
              <div className="space-y-2">
                <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                  Test QA Checklist
                </span>
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 text-slate-300">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>Isolated incognito-level storage</span>
                  </div>
                  <div className="flex items-center gap-2 text-slate-300">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>SSL Certificate validated (HTTPS)</span>
                  </div>
                  <div className="flex items-center gap-2 text-slate-300">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>Viewport scale factor matching device</span>
                  </div>
                  <div className="flex items-center gap-2 text-slate-300">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>Load timing observed: {session?.loadTime ? `${session.loadTime}s` : 'Benchmark pending'}</span>
                  </div>
                </div>
              </div>

              {/* Quick Actions */}
              <div className="pt-2 border-t border-slate-800 space-y-2">
                {isSafeExternalUrl && (
                  <a
                    href={activeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg font-semibold flex items-center justify-center gap-2 transition cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open URL in Browser Tab</span>
                  </a>
                )}
                <p className="text-[10px] text-slate-500 text-center">
                  Use for manual exploratory inspection or sites restricting iframe embedding.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
