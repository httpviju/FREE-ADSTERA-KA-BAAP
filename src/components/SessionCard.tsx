import React, { useState, useMemo, useRef, useEffect } from 'react';
import { Camera, Eye, Square, AlertCircle, Laptop, Smartphone, Tablet, ArrowRightLeft, ExternalLink, Globe, RotateCw, RefreshCw, ChevronDown, ChevronUp, ShieldAlert, Wrench, Zap, Fingerprint } from 'lucide-react';
import { SessionData, SessionStatus } from '../types';
import { validateUrl } from '../utils/tester';
import { buildFootprintFromConfig, buildStealthProxyUrl, buildFingerprintCheckUrl } from '../utils/footprintEngine';

interface SessionCardProps {
  session: SessionData;
  targetUrl?: string;
  forceShowFrame?: boolean;
  onTakeScreenshot: (id: number) => void;
  onViewScreenshot: (session: SessionData) => void;
  onStopSession: (id: number) => void;
  onOpenLivePreview?: (session: SessionData) => void;
  onAutoHealSession?: (id: number) => void;
  onOpenFootprint?: (session: SessionData) => void;
}

const statusBadges: Record<SessionStatus, { label: string; bg: string; text: string; dot: string }> = {
  WAITING: {
    label: 'WAITING',
    bg: 'bg-slate-800/80',
    text: 'text-slate-400',
    dot: 'bg-slate-500',
  },
  STARTING: {
    label: 'STARTING',
    bg: 'bg-amber-500/10 border border-amber-500/30',
    text: 'text-amber-400',
    dot: 'bg-amber-400 animate-pulse',
  },
  RUNNING: {
    label: 'RUNNING',
    bg: 'bg-blue-500/15 border border-blue-500/40',
    text: 'text-blue-400',
    dot: 'bg-blue-400 animate-ping',
  },
  LOADED: {
    label: 'LOADED',
    bg: 'bg-emerald-500/15 border border-emerald-500/30',
    text: 'text-emerald-400',
    dot: 'bg-emerald-400',
  },
  FAILED: {
    label: 'FAILED',
    bg: 'bg-rose-500/15 border border-rose-500/30',
    text: 'text-rose-400',
    dot: 'bg-rose-400',
  },
  STOPPED: {
    label: 'STOPPED',
    bg: 'bg-slate-700/50',
    text: 'text-slate-300',
    dot: 'bg-slate-400',
  },
};

export const SessionCard: React.FC<SessionCardProps> = ({
  session,
  targetUrl,
  forceShowFrame,
  onTakeScreenshot,
  onViewScreenshot,
  onStopSession,
  onOpenLivePreview,
  onAutoHealSession,
  onOpenFootprint,
}) => {
  const [showInlineFrame, setShowInlineFrame] = useState(false);
  const [frameKey, setFrameKey] = useState(1);
  const [frameTimestamp, setFrameTimestamp] = useState(Date.now());
  const [isReloading, setIsReloading] = useState(false);
  const [useUnblockedProxy, setUseUnblockedProxy] = useState(true);
  const [showFpVerifyPage, setShowFpVerifyPage] = useState(false);

  const badge = statusBadges[session.status];
  const isRunning = session.status === 'RUNNING' || session.status === 'STARTING';
  const hasLoaded = session.status === 'LOADED';

  const effectiveFootprint = useMemo(
    () => session.footprint || buildFootprintFromConfig(session.config, session.id - 1),
    [session.footprint, session.config, session.id]
  );

  const isFrameOpen = forceShowFrame !== undefined ? (forceShowFrame || showInlineFrame) : showInlineFrame;
  const activeUrl = session.finalUrl || targetUrl || 'https://example.com';
  const proxyUrl = buildStealthProxyUrl(activeUrl, effectiveFootprint, {
    timestamp: frameTimestamp,
    sessionId: session.id,
    proxy: session.assignedProxy,
  });
  const fpVerifyUrl = buildFingerprintCheckUrl(effectiveFootprint, {
    timestamp: frameTimestamp,
    sessionId: session.id,
  });
  const reloadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    return () => {
      if (reloadTimerRef.current) clearTimeout(reloadTimerRef.current);
    };
  }, []);

  const urlValidation = validateUrl(activeUrl);
  const isSafeExternalUrl = urlValidation.valid && /^https?:\/\//i.test(activeUrl);
  const safeDirectHref = useMemo(() => {
    try {
      const u = new URL(activeUrl);
      u.searchParams.set('_t', String(frameTimestamp));
      return u.toString();
    } catch {
      return activeUrl;
    }
  }, [activeUrl, frameTimestamp]);

  const effectiveFrameUrl = showFpVerifyPage ? fpVerifyUrl : useUnblockedProxy ? proxyUrl : safeDirectHref;

  const handleReloadLiveTab = () => {
    setIsReloading(true);
    const now = Date.now();
    setFrameTimestamp(now);
    setFrameKey((k) => k + 1);
    if (reloadTimerRef.current) clearTimeout(reloadTimerRef.current);
    reloadTimerRef.current = setTimeout(() => {
      setIsReloading(false);
    }, 700);
  };

  const renderDeviceIcon = () => {
    switch (session.config.type) {
      case 'Mobile':
        return <Smartphone className="w-3.5 h-3.5 text-indigo-400" />;
      case 'Tablet':
        return <Tablet className="w-3.5 h-3.5 text-purple-400" />;
      default:
        return <Laptop className="w-3.5 h-3.5 text-blue-400" />;
    }
  };

  return (
    <div
      id={`session-card-${session.id}`}
      className={`bg-slate-900 border rounded-xl p-4 flex flex-col justify-between transition-all duration-200 hover:shadow-lg ${
        isRunning
          ? 'border-blue-500/50 ring-1 ring-blue-500/20'
          : session.status === 'FAILED'
          ? 'border-rose-500/40'
          : session.status === 'LOADED'
          ? 'border-emerald-500/30'
          : 'border-slate-800 hover:border-slate-700'
      }`}
    >
      <div>
        {/* Card Header: Session Name + Status Badge */}
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2">
            <span className="font-bold text-sm text-slate-100 tracking-wide font-mono">
              {session.name}
            </span>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold tracking-wider uppercase ${badge.bg} ${badge.text}`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${badge.dot}`} />
            {badge.label}
          </span>
        </div>

        {/* Emulation Profile Banner (Clearly labeled as test configuration) */}
        <div
          className="flex items-center gap-1.5 text-xs text-slate-300 font-medium mb-2 pb-2 border-b border-slate-800/80 truncate"
          title={`${session.config.name} (Viewport: ${session.config.viewport.width}x${session.config.viewport.height} | Locale: ${session.config.locale} | Timezone: ${session.config.timezone})`}
        >
          {renderDeviceIcon()}
          <span className="truncate">{session.config.name}</span>
        </div>

        {/* 🎭 Browser Footprint Badge */}
        {session.footprint && (
          <div
            onClick={() => onOpenFootprint?.(session)}
            className="mb-2 px-2 py-1 rounded bg-purple-950/40 hover:bg-purple-900/60 border border-purple-500/25 hover:border-purple-500/45 text-[10px] text-purple-200 transition flex items-center justify-between cursor-pointer group"
            title={`Browser Footprint: ${session.footprint.os} | ${session.footprint.cpuCores} Cores | ${session.footprint.ramGb}GB RAM | GPU: ${session.footprint.gpuRenderer}. Click to edit.`}
          >
            <div className="flex items-center gap-1.5 truncate">
              <Fingerprint className="w-3 h-3 text-purple-400 shrink-0 group-hover:scale-110 transition-transform" />
              <span className="font-semibold text-purple-300 truncate">
                {session.footprint.os}
              </span>
              <span className="text-slate-400 font-mono text-[9px] shrink-0">
                {session.footprint.cpuCores}C/{session.footprint.ramGb}G
              </span>
            </div>
            <span className="text-[9px] px-1 py-0.2 rounded bg-purple-500/20 text-purple-300 font-bold shrink-0">
              FP
            </span>
          </div>
        )}

        {/* Core QA Metrics */}
        <div className="space-y-1.5 text-xs font-mono">
          <div className="flex justify-between items-center">
            <span className="text-slate-500 text-[11px] font-sans">HTTP Status:</span>
            <span
              className={`font-semibold px-1.5 py-0.2 rounded text-[11px] ${
                session.httpStatus === 200
                  ? 'text-emerald-400 bg-emerald-500/10'
                  : session.httpStatus
                  ? 'text-amber-400 bg-amber-500/10'
                  : 'text-slate-500'
              }`}
            >
              {session.httpStatus ? `${session.httpStatus}` : '--'}
            </span>
          </div>

          <div className="flex justify-between items-center">
            <span className="text-slate-500 text-[11px] font-sans">Page Load:</span>
            <span className="text-slate-200 font-semibold">
              {session.loadTime !== null ? `${session.loadTime}s` : '--'}
            </span>
          </div>

          <div className="flex justify-between items-center">
            <span className="text-slate-500 text-[11px] font-sans">Duration:</span>
            <span className="text-slate-300">
              {session.duration !== null ? `${session.duration}s` : '--'}
            </span>
          </div>

          {session.isRedirected ? (
            <div className="pt-1 pb-1 px-2 my-1 bg-cyan-950/40 border border-cyan-500/20 rounded text-[11px] space-y-1">
              <div className="flex justify-between items-center">
                <span className="text-cyan-400 font-bold flex items-center gap-1">
                  <ArrowRightLeft className="w-3 h-3" /> Redirected:
                </span>
                <span className="text-[10px] bg-cyan-500/20 text-cyan-300 font-mono px-1 rounded">
                  Redirect ➔ {session.httpStatus || 'OK'}
                </span>
              </div>
              <div className="flex justify-between items-center text-[10px]">
                <span className="text-slate-400">Destination:</span>
                <span
                  className="text-cyan-200 font-semibold truncate max-w-[130px]"
                  title={session.finalUrl || undefined}
                >
                  {session.finalUrl ? session.finalUrl.replace(/^https?:\/\//, '') : '--'}
                </span>
              </div>
              {session.redirectFrom && (
                <div className="flex justify-between items-center text-[10px]">
                  <span className="text-slate-500">From:</span>
                  <span
                    className="text-slate-500 truncate max-w-[130px] line-through"
                    title={session.redirectFrom}
                  >
                    {session.redirectFrom.replace(/^https?:\/\//, '')}
                  </span>
                </div>
              )}
            </div>
          ) : (
            <div className="flex justify-between items-center">
              <span className="text-slate-500 text-[11px] font-sans">Final URL:</span>
              <span
                className="text-slate-300 text-[11px] truncate max-w-[140px]"
                title={session.finalUrl || undefined}
              >
                {session.finalUrl ? session.finalUrl.replace(/^https?:\/\//, '') : '--'}
              </span>
            </div>
          )}

          <div className="flex justify-between items-center">
            <span className="text-slate-500 text-[11px] font-sans">Connection:</span>
            {session.vpnInfo ? (
              <span
                className="text-[11px] font-mono font-semibold text-emerald-400 flex items-center gap-1 truncate max-w-[155px]"
                title={`Free VPN: ${session.vpnInfo.country} (${session.vpnInfo.city}) via ${session.assignedProxy} • ${session.vpnInfo.ping}ms`}
              >
                <span>{session.vpnInfo.flag}</span>
                <span>{session.vpnInfo.countryCode} VPN</span>
                <span className="text-[10px] text-emerald-300/80 font-normal">({session.vpnInfo.ping}ms)</span>
              </span>
            ) : (
              <span
                className={`text-[11px] truncate max-w-[140px] font-mono ${
                  session.assignedProxy
                    ? 'text-blue-400 font-semibold'
                    : 'text-slate-400'
                }`}
                title={session.assignedProxy || 'Direct Local IP'}
              >
                {session.assignedProxy ? session.assignedProxy.replace(/^https?:\/\//, '') : 'Direct IP'}
              </span>
            )}
          </div>

          {session.ipChanged && (
            <div className="flex justify-between items-center text-[10px] mt-1 pt-1 border-t border-slate-800/60 font-mono">
              <span className="text-cyan-400 flex items-center gap-1 font-sans">
                <RefreshCw className="w-2.5 h-2.5 text-cyan-400 animate-spin-slow" /> Auto IP Rotated:
              </span>
              <span className="text-emerald-300 font-semibold px-1 rounded bg-emerald-500/10">
                Cycle #{session.ipCycle || 1}
              </span>
            </div>
          )}
        </div>

        {/* Error Alert Box */}
        {session.error && (
          <div className="mt-2.5 p-2 bg-rose-500/10 border border-rose-500/20 rounded-md text-[11px] text-rose-300 flex items-start gap-1.5 break-all">
            <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
            <span>{session.error}</span>
          </div>
        )}

        {/* Direct Embedded Live Web Frame (Interactive inside card) */}
        {isFrameOpen && (
          <div className="mt-3 pt-2.5 border-t border-slate-800">
            <div className="flex items-center justify-between pb-1.5 text-[11px] gap-1 flex-wrap">
              <span className="text-cyan-400 font-bold flex items-center gap-1">
                <Globe className="w-3.5 h-3.5" />
                <span>Live View</span>
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setShowFpVerifyPage(false);
                    setUseUnblockedProxy((p) => !p);
                  }}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold transition cursor-pointer border ${
                    !showFpVerifyPage && useUnblockedProxy
                      ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                      : 'bg-slate-800 text-slate-400 border-slate-700'
                  }`}
                  title={
                    useUnblockedProxy
                      ? 'Stealth Proxy Active: Spoofs HTTP Headers, Navigator, WebGL, Canvas, Timezone & WebRTC'
                      : 'Direct Frame (Warning: Direct iframes cannot spoof browser fingerprints)'
                  }
                >
                  {useUnblockedProxy ? 'Stealth Proxy' : 'Direct (No Spoof)'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowFpVerifyPage((v) => !v)}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold transition cursor-pointer border flex items-center gap-1 ${
                    showFpVerifyPage
                      ? 'bg-purple-600 text-white border-purple-400'
                      : 'bg-purple-950/60 hover:bg-purple-900/70 text-purple-300 border-purple-500/40'
                  }`}
                  title="Run Live Fingerprint Leak Test for this exact session"
                >
                  <Fingerprint className="w-2.5 h-2.5" />
                  <span>{showFpVerifyPage ? 'Back to Site' : 'Verify FP'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleReloadLiveTab}
                  disabled={isReloading}
                  className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-cyan-300 border border-slate-700 transition cursor-pointer flex items-center gap-1 text-[10px] font-semibold"
                  title="Reload Live Tab (Clears frame cache & re-applies stealth fingerprint)"
                >
                  <RotateCw className={`w-3 h-3 text-cyan-400 ${isReloading ? 'animate-spin' : ''}`} />
                  <span>{isReloading ? 'Reloading...' : 'Reload'}</span>
                </button>
                {isSafeExternalUrl ? (
                  <a
                    href={activeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-1.5 py-0.5 rounded bg-emerald-600/30 hover:bg-emerald-600/50 text-emerald-200 border border-emerald-500/40 text-[10px] font-bold transition cursor-pointer flex items-center gap-1"
                    title="Open in dedicated browser tab (Uses real browser — for spoofing use Stealth Proxy or Playwright script)"
                  >
                    <ExternalLink className="w-2.5 h-2.5" />
                    <span>Real Tab</span>
                  </a>
                ) : null}
              </div>
            </div>

            {/* Embedded interactive web iframe */}
            <div className="w-full h-56 bg-slate-950 rounded-lg overflow-hidden border border-slate-700 relative shadow-inner">
              {isReloading && (
                <div className="absolute inset-0 bg-slate-950/80 z-20 flex flex-col items-center justify-center gap-1.5 text-cyan-300 text-xs font-semibold backdrop-blur-xs">
                  <RotateCw className="w-5 h-5 animate-spin text-cyan-400" />
                  <span>Reloading Live Tab...</span>
                </div>
              )}
              {(() => {
                if (showFpVerifyPage) {
                  return (
                    <iframe
                      key={`fp-${frameKey}-${effectiveFootprint.userAgent}-${effectiveFootprint.gpuRenderer}`}
                      src={fpVerifyUrl}
                      title={`${session.name} Live Fingerprint Check`}
                      className="w-full h-full border-0 bg-slate-950"
                      sandbox="allow-same-origin allow-scripts"
                    />
                  );
                }

                const isSafeUrl = isSafeExternalUrl;

                if (!isSafeUrl) {
                  return (
                    <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center bg-slate-900 text-slate-300">
                      <ShieldAlert className="w-6 h-6 text-amber-400 mb-1.5" />
                      <span className="text-xs font-semibold text-slate-200">Security Restriction</span>
                      <span className="text-[11px] text-slate-400 mt-1 max-w-[220px]">
                        {urlValidation.message || 'URL failed security validation.'}
                      </span>
                    </div>
                  );
                }

                return (
                  <iframe
                    key={`${frameKey}-${useUnblockedProxy ? 'stealth' : 'direct'}-${effectiveFootprint.os}-${effectiveFootprint.gpuRenderer}-${effectiveFootprint.timezone}`}
                    src={effectiveFrameUrl}
                    title={`${session.name} Live View`}
                    className="w-full h-full border-0 bg-white"
                    sandbox="allow-same-origin allow-scripts allow-forms allow-popups allow-modals allow-presentation allow-downloads"
                    referrerPolicy="no-referrer"
                    loading="lazy"
                  />
                );
              })()}
            </div>

            <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-400 font-mono">
              {useUnblockedProxy || showFpVerifyPage ? (
                <span className="text-emerald-400 truncate max-w-[65%]" title={`Spoofing: ${effectiveFootprint.os} · ${effectiveFootprint.gpuRenderer} · ${effectiveFootprint.timezone}`}>
                  Stealth FP Active · {effectiveFootprint.os} · {effectiveFootprint.timezone}
                </span>
              ) : (
                <span className="text-amber-400 truncate max-w-[65%]">
                  Direct mode exposes real fingerprint — switch to Stealth Proxy
                </span>
              )}
              <button
                type="button"
                onClick={() => setShowFpVerifyPage((v) => !v)}
                className="text-[10px] text-purple-300 hover:text-purple-100 hover:underline cursor-pointer shrink-0"
              >
                {showFpVerifyPage ? 'Return to Site' : 'Verify Spoof'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Action Footer */}
      <div className="mt-3.5 pt-2.5 border-t border-slate-800/80 flex items-center justify-between gap-1.5 flex-wrap">
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => onTakeScreenshot(session.id)}
            disabled={session.status === 'WAITING'}
            className="px-2 py-1 rounded-md text-[11px] font-medium bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed text-slate-200 border border-slate-700/80 transition flex items-center gap-1 cursor-pointer"
            title="Capture/Refresh Screenshot"
          >
            <Camera className="w-3 h-3 text-blue-400" />
            <span>Shot</span>
          </button>

          {session.screenshot && (
            <button
              type="button"
              onClick={() => onViewScreenshot(session)}
              className="px-2 py-1 rounded-md text-[11px] font-medium bg-blue-600/20 hover:bg-blue-600/30 text-blue-300 border border-blue-500/30 transition flex items-center gap-1 cursor-pointer"
              title="View full-size screenshot preview"
            >
              <Eye className="w-3 h-3" />
              <span>Image</span>
            </button>
          )}

          {/* Direct In-Card Live Frame Toggle */}
          <button
            type="button"
            onClick={() => setShowInlineFrame((prev) => !prev)}
            className={`px-2 py-1 rounded-md text-[11px] font-medium border transition flex items-center gap-1 cursor-pointer ${
              isFrameOpen
                ? 'bg-cyan-500 text-slate-950 font-bold border-cyan-400 shadow-sm'
                : 'bg-cyan-600/20 hover:bg-cyan-600/30 text-cyan-300 border-cyan-500/30'
            }`}
            title="Toggle Direct In-Card Embedded Live Preview"
          >
            <Globe className="w-3 h-3" />
            <span>{isFrameOpen ? 'Hide Frame' : 'Live Tab'}</span>
          </button>

          {/* Quick Real Tab Launcher */}
          {isSafeExternalUrl && (
            <a
              href={activeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-2 py-1 rounded-md text-[11px] font-semibold bg-emerald-950/70 hover:bg-emerald-900 text-emerald-300 border border-emerald-600/40 transition flex items-center gap-1 cursor-pointer shadow-xs"
              title="Open Site Directly in Dedicated Browser Window (Bypasses all iframe & X-Frame-Options blocks)"
            >
              <ExternalLink className="w-3 h-3 text-emerald-400" />
              <span>Open Real Tab</span>
            </a>
          )}

          {/* Full Device Inspector Modal */}
          <button
            type="button"
            onClick={() => onOpenLivePreview?.(session)}
            className="p-1 rounded-md text-[11px] font-medium bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition flex items-center justify-center cursor-pointer"
            title="Open Full Screen Device Inspector Modal"
          >
            <ExternalLink className="w-3 h-3" />
          </button>

          {/* 🎭 Browser Footprint Inspector Button */}
          {onOpenFootprint && (
            <button
              type="button"
              onClick={() => onOpenFootprint(session)}
              className="p-1 rounded-md text-[11px] font-medium bg-purple-950/60 hover:bg-purple-900/70 text-purple-300 border border-purple-600/40 transition flex items-center justify-center cursor-pointer"
              title="Inspect & Customize Browser Footprint (OS, GPU, RAM, Cores)"
            >
              <Fingerprint className="w-3 h-3" />
            </button>
          )}

          {/* Quick Auto-Fix on failure */}
          {session.status === 'FAILED' && onAutoHealSession && (
            <button
              type="button"
              onClick={() => onAutoHealSession(session.id)}
              className="px-2 py-1 rounded-md text-[11px] font-bold bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 transition flex items-center gap-1 cursor-pointer animate-pulse shadow-sm"
              title="Auto-Fix session: Swap bad proxy & rotate stealth user-agent"
            >
              <Wrench className="w-3 h-3 text-amber-400" />
              <span>Auto-Fix</span>
            </button>
          )}
        </div>

        {isRunning && (
          <button
            type="button"
            onClick={() => onStopSession(session.id)}
            className="px-2 py-1 rounded-md text-[11px] font-medium bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 transition flex items-center gap-1 cursor-pointer"
            title="Stop this isolated browser context"
          >
            <Square className="w-3 h-3 fill-rose-400 text-rose-400" />
            <span>Stop</span>
          </button>
        )}
      </div>
    </div>
  );
};
