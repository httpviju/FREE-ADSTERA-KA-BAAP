import React from 'react';
import { Terminal, Shield, Globe, ShieldCheck, Zap, Wrench, RefreshCw, Fingerprint, Server, Download } from 'lucide-react';

interface TopBarProps {
  onOpenWebPreview?: () => void;
  onOpenFreeVpn?: () => void;
  onOpenAutoFinder?: () => void;
  onOpenAutoBugFixer?: () => void;
  onOpenFootprintChanger?: () => void;
  onOpenStormsiaHub?: () => void;
  stormsiaCount?: number;
  stormsiaDaemonActive?: boolean;
  stormsiaCountdown?: string;
  liveVpnCount?: number;
  isVpnActive?: boolean;
  vpnCountry?: string;
  hasIssues?: boolean;
  autoChangeIpOnStart?: boolean;
  ipChangeCycle?: number;
  onManualRotateIps?: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  onOpenWebPreview,
  onOpenFreeVpn,
  onOpenAutoFinder,
  onOpenAutoBugFixer,
  onOpenFootprintChanger,
  onOpenStormsiaHub,
  stormsiaCount = 0,
  stormsiaDaemonActive = true,
  stormsiaCountdown = '10:00',
  liveVpnCount = 0,
  isVpnActive,
  vpnCountry,
  hasIssues,
  autoChangeIpOnStart = true,
  ipChangeCycle = 1,
  onManualRotateIps,
}) => {
  return (
    <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 mb-6 border-b border-slate-800">
      <div>
        <div className="flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-lg bg-blue-600/20 border border-blue-500/30 flex items-center justify-center text-blue-400">
            <Terminal className="w-4 h-4" />
          </div>
          <h1 className="text-xl md:text-2xl font-bold tracking-tight text-slate-100">
            WEBSITE MULTI-SESSION TESTER
          </h1>
          <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
            <Shield className="w-3 h-3" /> Live VPN & Port Engine
          </span>
        </div>
        <p className="text-xs md:text-sm text-slate-400 mt-1">
          Live multi-session web diagnostics with real HTTP/HTTPS/SOCKS5 VPN tunneling, TCP port probing & fingerprint spoofing
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {onOpenFreeVpn && (
          <button
            id="btn-open-free-vpn"
            type="button"
            onClick={onOpenFreeVpn}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer border whitespace-nowrap shrink-0 ${
              isVpnActive
                ? 'bg-emerald-600/20 text-emerald-300 border-emerald-500/40'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
            }`}
            title="Open Live VPN Relays, TCP Port Scanner & Real Exit IP Verifier"
          >
            <ShieldCheck className={`w-3.5 h-3.5 ${isVpnActive ? 'text-emerald-400' : 'text-slate-400'}`} />
            <span>{isVpnActive ? `VPN & Ports (${vpnCountry || 'Global'})` : 'VPN & Ports'}</span>
            {liveVpnCount > 0 && (
              <span className="font-mono tabular-nums text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-bold">
                {liveVpnCount} LIVE
              </span>
            )}
          </button>
        )}

        {onOpenStormsiaHub && (
          <button
            id="btn-topbar-stormsia-hub"
            type="button"
            onClick={onOpenStormsiaHub}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-950/60 hover:bg-emerald-900/70 text-emerald-300 border border-emerald-600/50 transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            title="Open StormsIA Live Proxy Pool, 10-min Auto-Refresh Daemon & Live Proxy Tester"
          >
            <Server className="w-3.5 h-3.5 text-emerald-400" />
            <span>Proxy Pool</span>
            <span className="font-mono tabular-nums text-emerald-200">
              {stormsiaCount > 0 ? stormsiaCount.toLocaleString() : 'Live'}
              {stormsiaDaemonActive ? ` · ${stormsiaCountdown}` : ''}
            </span>
          </button>
        )}

        {autoChangeIpOnStart && (
          <button
            id="btn-topbar-auto-ip"
            type="button"
            onClick={onManualRotateIps}
            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-cyan-950/60 hover:bg-cyan-900/70 text-cyan-300 border border-cyan-700/60 transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            title="Rotate live VPN/proxy IPs across all sessions immediately"
          >
            <RefreshCw className="w-3.5 h-3.5 text-cyan-400" />
            <span className="font-mono tabular-nums">Rotate IP #{ipChangeCycle || 1}</span>
          </button>
        )}

        {onOpenAutoFinder && (
          <button
            id="btn-topbar-auto-finder"
            type="button"
            onClick={onOpenAutoFinder}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-cyan-600/20 hover:bg-cyan-600/30 text-cyan-300 border border-cyan-500/40 transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            title="Scan and probe open-port VPN relays and proxies in real time"
          >
            <Zap className="w-3.5 h-3.5 text-cyan-400" />
            <span>Auto Finder</span>
          </button>
        )}

        {onOpenFootprintChanger && (
          <button
            id="btn-open-footprint-changer"
            type="button"
            onClick={onOpenFootprintChanger}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-purple-950/60 hover:bg-purple-900/70 text-purple-200 border border-purple-600/40 transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            title="Inspect and spoof Browser Fingerprint (User-Agent, Client Hints, WebGL, Canvas, Timezone, WebRTC)"
          >
            <Fingerprint className="w-3.5 h-3.5 text-purple-400" />
            <span>Fingerprint Lab</span>
          </button>
        )}

        {onOpenAutoBugFixer && (
          <button
            id="btn-topbar-auto-bug-fixer"
            type="button"
            onClick={onOpenAutoBugFixer}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer border whitespace-nowrap shrink-0 ${
              hasIssues
                ? 'bg-amber-600/20 text-amber-300 border-amber-500/50'
                : 'bg-emerald-600/15 text-emerald-300 border-emerald-500/30 hover:bg-emerald-600/25'
            }`}
            title="Run 1-Click diagnostics and repair session settings"
          >
            <Wrench className={`w-3.5 h-3.5 ${hasIssues ? 'text-amber-400' : 'text-emerald-400'}`} />
            <span>{hasIssues ? 'Fix Issues' : 'Diagnostics'}</span>
          </button>
        )}

        {onOpenWebPreview && (
          <button
            id="btn-open-web-preview"
            type="button"
            onClick={onOpenWebPreview}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-500 text-white transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            title="Open Interactive Stealth Live Preview & Device Inspector"
          >
            <Globe className="w-3.5 h-3.5" />
            <span>Live Preview</span>
          </button>
        )}

        <a
          id="btn-download-netlify-zip"
          href="/downloads/netlify-drop-site.zip"
          download="netlify-drop-site.zip"
          className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-teal-600/20 hover:bg-teal-600/35 text-teal-300 border border-teal-500/40 transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          title="Download ready-to-upload Netlify Drop ZIP bundle"
        >
          <Download className="w-3.5 h-3.5 text-teal-400" />
          <span>Netlify ZIP</span>
        </a>
      </div>
    </header>
  );
};
