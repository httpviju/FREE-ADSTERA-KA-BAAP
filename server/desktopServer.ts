import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import {
  parsePublicProxyEndpoint,
  probeProxyEndpoint,
  scanHostPorts,
  runWithConcurrency,
  fetchViaProxy,
  safeDirectFetch,
  discoverLiveVpnRelays,
  checkOutboundIp,
  isPrivateOrRestrictedHost,
  isValidPublicIpv4,
} from './networkEngine';

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const STORMSIA_SOURCES: Record<string, string> = {
  all: 'https://raw.githubusercontent.com/stormsia/proxy-list/main/working_proxies.txt',
  http: 'https://raw.githubusercontent.com/stormsia/proxy-list/main/http.txt',
  socks4: 'https://raw.githubusercontent.com/stormsia/proxy-list/main/socks4.txt',
  socks5: 'https://raw.githubusercontent.com/stormsia/proxy-list/main/socks5.txt',
  json: 'https://stormsia.github.io/proxy-list/proxies.json',
};

const STORMSIA_FALLBACK_CDN: Record<string, string> = {
  all: 'https://cdn.jsdelivr.net/gh/stormsia/proxy-list@main/working_proxies.txt',
  http: 'https://cdn.jsdelivr.net/gh/stormsia/proxy-list@main/http.txt',
  socks4: 'https://cdn.jsdelivr.net/gh/stormsia/proxy-list@main/socks4.txt',
  socks5: 'https://cdn.jsdelivr.net/gh/stormsia/proxy-list@main/socks5.txt',
};

async function fetchWithTimeout(url: string, timeoutMs = 12000): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'StormsiaProxyHub/1.0',
        'Cache-Control': 'no-cache',
      },
      cache: 'no-store',
    });
    if (!response.ok) return null;
    const text = await response.text();
    return text.trim() ? text : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchStormsiaSource(key: string): Promise<{ text: string | null; usedFallback: boolean }> {
  const primaryUrl = STORMSIA_SOURCES[key];
  if (primaryUrl) {
    const primary = await fetchWithTimeout(primaryUrl, 10000);
    if (primary) return { text: primary, usedFallback: false };
  }
  const fallbackUrl = STORMSIA_FALLBACK_CDN[key];
  if (fallbackUrl) {
    const fallback = await fetchWithTimeout(fallbackUrl, 10000);
    if (fallback) return { text: fallback, usedFallback: true };
  }
  return { text: null, usedFallback: false };
}

function sanitizeProxyLine(raw: string): { line: string; ipPort: string } | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith('#')) return null;
  const protoMatch = trimmed.match(/^(https?|socks4|socks5):\/\/(.+)$/i);
  const scheme = protoMatch ? protoMatch[1].toLowerCase() : '';
  const body = protoMatch ? protoMatch[2] : trimmed;
  const hostPortPart = body.includes('@') ? body.split('@').pop() || '' : body;
  const colonIdx = hostPortPart.lastIndexOf(':');
  if (colonIdx === -1) return null;
  const host = hostPortPart.slice(0, colonIdx).trim();
  const port = Number(hostPortPart.slice(colonIdx + 1).trim());
  if (!host || !Number.isInteger(port) || port < 1 || port > 65535) return null;
  if (isPrivateOrRestrictedHost(host)) return null;
  const ipPort = `${host}:${port}`;
  return {
    line: scheme ? `${scheme}://${ipPort}` : ipPort,
    ipPort,
  };
}

interface SanitizedFootprint {
  id: string;
  os: string;
  platform: string;
  browser: string;
  userAgent: string;
  width: number;
  height: number;
  devicePixelRatio: number;
  colorDepth: number;
  cpuCores: number;
  ramGb: number;
  gpuVendor: string;
  gpuRenderer: string;
  timezone: string;
  locale: string;
  touchPoints: number;
  audioNoiseApplied: boolean;
  canvasNoiseApplied: boolean;
  webrtcShield: boolean;
  seed: number;
}

const DEFAULT_FOOTPRINT: SanitizedFootprint = {
  id: 'default-stealth',
  os: 'Windows 11 (23H2)',
  platform: 'Win32',
  browser: 'Chrome 124.0.6367.60',
  userAgent:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  width: 1920,
  height: 1080,
  devicePixelRatio: 1,
  colorDepth: 24,
  cpuCores: 16,
  ramGb: 32,
  gpuVendor: 'Google Inc. (NVIDIA)',
  gpuRenderer: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4080 Direct3D11 vs_5_0 ps_5_0, D3D11)',
  timezone: 'America/New_York',
  locale: 'en-US,en;q=0.9',
  touchPoints: 0,
  audioNoiseApplied: true,
  canvasNoiseApplied: true,
  webrtcShield: true,
  seed: 42197,
};

function computeTimezoneOffsetMinutes(tz: string): number {
  const knownOffsets: Record<string, number> = {
    'America/New_York': 300,
    'America/Chicago': 360,
    'America/Los_Angeles': 480,
    'America/Toronto': 300,
    'Europe/London': 0,
    'Europe/Berlin': -60,
    'Europe/Paris': -60,
    'Asia/Tokyo': -540,
    'Asia/Singapore': -480,
    'Asia/Kolkata': -330,
    'Australia/Sydney': -600,
    UTC: 0,
  };
  if (tz in knownOffsets) return knownOffsets[tz];
  try {
    const now = new Date();
    const utcStr = now.toLocaleString('en-US', { timeZone: 'UTC' });
    const tzStr = now.toLocaleString('en-US', { timeZone: tz });
    return Math.round((new Date(utcStr).getTime() - new Date(tzStr).getTime()) / 60000);
  } catch {
    return 0;
  }
}

function hashStringToSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) || 1337;
}

function parseFootprintParam(rawFp: string | null, sessionIdParam: string | null): SanitizedFootprint {
  if (!rawFp || rawFp.length > 6000) {
    return { ...DEFAULT_FOOTPRINT, seed: hashStringToSeed(sessionIdParam || 'default-stealth') };
  }
  try {
    const b64 = rawFp.replace(/-/g, '+').replace(/_/g, '/');
    const raw = JSON.parse(Buffer.from(b64, 'base64').toString('utf-8'));
    const str = (v: unknown, fallback: string, maxLen = 280) =>
      typeof v === 'string' && v.trim() ? v.trim().slice(0, maxLen) : fallback;
    const num = (v: unknown, fallback: number, min: number, max: number) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
    };
    const id = str(raw?.id || sessionIdParam, 'stealth-session', 64);
    const userAgent = str(raw?.userAgent, DEFAULT_FOOTPRINT.userAgent, 360);
    const gpuRenderer = str(raw?.gpuRenderer, DEFAULT_FOOTPRINT.gpuRenderer, 220);
    const timezone = str(raw?.timezone, DEFAULT_FOOTPRINT.timezone, 64);
    return {
      id,
      os: str(raw?.os, DEFAULT_FOOTPRINT.os, 80),
      platform: str(raw?.platform, DEFAULT_FOOTPRINT.platform, 64),
      browser: str(raw?.browser, DEFAULT_FOOTPRINT.browser, 80),
      userAgent,
      width: num(raw?.viewport?.width ?? raw?.width, 1920, 320, 7680),
      height: num(raw?.viewport?.height ?? raw?.height, 1080, 320, 4320),
      devicePixelRatio: num(raw?.devicePixelRatio, 1, 1, 4),
      colorDepth: num(raw?.colorDepth, 24, 16, 32),
      cpuCores: Math.round(num(raw?.cpuCores, 8, 2, 64)),
      ramGb: num(raw?.ramGb, 16, 2, 128),
      gpuVendor: str(raw?.gpuVendor, DEFAULT_FOOTPRINT.gpuVendor, 140),
      gpuRenderer,
      timezone,
      locale: str(raw?.locale, DEFAULT_FOOTPRINT.locale, 80),
      touchPoints: Math.round(num(raw?.touchPoints, 0, 0, 10)),
      audioNoiseApplied: raw?.audioNoiseApplied !== false,
      canvasNoiseApplied: raw?.canvasNoiseApplied !== false,
      webrtcShield: raw?.webrtcShield !== false,
      seed: hashStringToSeed(`${id}|${userAgent}|${gpuRenderer}|${timezone}`),
    };
  } catch {
    return { ...DEFAULT_FOOTPRINT, seed: hashStringToSeed(sessionIdParam || 'default-stealth') };
  }
}

function buildStealthUpstreamHeaders(fp: SanitizedFootprint): Record<string, string> {
  const headers: Record<string, string> = {
    'User-Agent': fp.userAgent,
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
    'Accept-Language': fp.locale,
    'Cache-Control': 'no-cache, no-store, must-revalidate',
    Pragma: 'no-cache',
  };
  const ua = fp.userAgent;
  const isFirefox = /Firefox\//i.test(ua);
  const isSafariOnly = /Safari\//i.test(ua) && !/Chrome\//i.test(ua) && !/Edg\//i.test(ua);
  const isMobile = fp.touchPoints > 0 || /Mobile|Android|iPhone|iPad/i.test(ua);
  if (!isFirefox && !isSafariOnly) {
    const chromeMatch = ua.match(/Chrome\/(\d+)/i);
    const major = chromeMatch ? chromeMatch[1] : '124';
    const isEdge = /Edg\//i.test(ua);
    headers['Sec-CH-UA'] = isEdge
      ? `"Chromium";v="${major}", "Microsoft Edge";v="${major}", "Not-A.Brand";v="99"`
      : `"Chromium";v="${major}", "Google Chrome";v="${major}", "Not-A.Brand";v="99"`;
    headers['Sec-CH-UA-Mobile'] = isMobile ? '?1' : '?0';
    headers['Sec-CH-UA-Platform'] =
      /Windows/i.test(fp.os) || fp.platform === 'Win32'
        ? '"Windows"'
        : /macOS|Mac/i.test(fp.os) || fp.platform === 'MacIntel'
          ? '"macOS"'
          : /Android/i.test(fp.os)
            ? '"Android"'
            : /iOS|iPad/i.test(fp.os)
              ? '"iOS"'
              : '"Linux"';
  }
  return headers;
}

function buildStealthInjectionScript(fp: SanitizedFootprint): string {
  const tzOffsetMinutes = computeTimezoneOffsetMinutes(fp.timezone);
  const languages = fp.locale
    .split(',')
    .map((p) => p.split(';')[0].trim())
    .filter(Boolean);
  if (languages.length === 0) languages.push('en-US', 'en');
  const isFirefox = /Firefox\//i.test(fp.userAgent);
  const isSafariOnly = /Safari\//i.test(fp.userAgent) && !/Chrome\//i.test(fp.userAgent) && !/Edg\//i.test(fp.userAgent);
  const payload = {
    ...fp,
    languages,
    primaryLanguage: languages[0],
    vendor: isSafariOnly ? 'Apple Computer, Inc.' : isFirefox ? '' : 'Google Inc.',
    appVersion: fp.userAgent.replace(/^Mozilla\//i, ''),
    tzOffsetMinutes,
    isChromium: !isFirefox && !isSafariOnly,
  };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
  return `<script data-stealth-engine="active">(function(){'use strict';var FP=${safeJson};function def(p,k,g){try{Object.defineProperty(p,k,{get:g,enumerable:true,configurable:true});}catch(e){}}var np=window.Navigator&&window.Navigator.prototype;if(np){var fl=Object.freeze(FP.languages.slice());def(np,'userAgent',function(){return FP.userAgent;});def(np,'appVersion',function(){return FP.appVersion;});def(np,'platform',function(){return FP.platform;});def(np,'vendor',function(){return FP.vendor;});def(np,'language',function(){return FP.primaryLanguage;});def(np,'languages',function(){return fl;});def(np,'hardwareConcurrency',function(){return FP.cpuCores;});def(np,'deviceMemory',function(){return FP.ramGb;});def(np,'maxTouchPoints',function(){return FP.touchPoints;});def(np,'webdriver',function(){return false;});}if(window.Screen&&window.Screen.prototype){def(window.Screen.prototype,'width',function(){return FP.width;});def(window.Screen.prototype,'height',function(){return FP.height;});def(window.Screen.prototype,'colorDepth',function(){return FP.colorDepth;});}def(window,'devicePixelRatio',function(){return FP.devicePixelRatio;});function pw(C){if(!C||!C.prototype||!C.prototype.getParameter)return;var o=C.prototype.getParameter;C.prototype.getParameter=function(x){if(x===37445)return FP.gpuVendor;if(x===37446)return FP.gpuRenderer;return o.apply(this,arguments);};}pw(window.WebGLRenderingContext);pw(window.WebGL2RenderingContext);if(window.Intl&&Intl.DateTimeFormat&&Intl.DateTimeFormat.prototype){var oro=Intl.DateTimeFormat.prototype.resolvedOptions;Intl.DateTimeFormat.prototype.resolvedOptions=function(){var r=oro.apply(this,arguments);try{r.timeZone=FP.timezone;r.locale=FP.primaryLanguage;}catch(e){}return r;};}if(Date&&Date.prototype){Date.prototype.getTimezoneOffset=function(){return FP.tzOffsetMinutes;};}if(FP.webrtcShield){var OR=window.RTCPeerConnection||window.webkitRTCPeerConnection;if(OR){var SR=function(c,k){var sc=c?Object.assign({},c):{};sc.iceServers=[];return new OR(sc,k);};SR.prototype=OR.prototype;try{window.RTCPeerConnection=SR;}catch(e){}}}})();</script>`;
}

function buildNetworkTunnelScript(baseUrl: string, proxyEndpoint: string, fpParam: string, sidParam: string): string {
  const cfg = JSON.stringify({ baseUrl, proxy: proxyEndpoint || '', fp: fpParam || '', sid: sidParam || '' }).replace(/</g, '\\u003c');
  return `<script>(function(){var cfg=${cfg};var selfOrigin='';try{selfOrigin=window.location.origin;}catch(e){}function toAbs(raw){if(!raw||typeof raw!=='string')return null;if(/^(data|blob|about|javascript|mailto|tel):/i.test(raw))return null;if(raw.indexOf('/api/proxy-')===0)return null;try{var u=new URL(raw,cfg.baseUrl);if(selfOrigin&&u.origin===selfOrigin&&u.pathname.indexOf('/api/')===0)return null;if(u.protocol!=='http:'&&u.protocol!=='https:')return null;return u.toString();}catch(e){return null;}}function pf(abs){var q='/api/proxy-fetch?url='+encodeURIComponent(abs);if(cfg.proxy)q+='&proxy='+encodeURIComponent(cfg.proxy);if(cfg.fp)q+='&fp='+encodeURIComponent(cfg.fp);if(cfg.sid)q+='&sid='+encodeURIComponent(cfg.sid);return q;}var of=window.fetch;if(typeof of==='function'){try{Object.defineProperty(window,'fetch',{value:function(inp,ini){try{var m=((ini&&ini.method)||(inp&&inp.method)||'GET').toUpperCase();if(m==='GET'||m==='HEAD'){var raw=typeof inp==='string'?inp:(inp&&inp.url?inp.url:'');var abs=toAbs(raw);if(abs)return of.call(window,pf(abs),{method:'GET',credentials:'omit'});}}catch(e){}return of.apply(window,arguments);},writable:true,configurable:true});}catch(e){}}if(window.XMLHttpRequest&&XMLHttpRequest.prototype){var oo=XMLHttpRequest.prototype.open;XMLHttpRequest.prototype.open=function(m,u){try{var mm=String(m||'GET').toUpperCase();if(mm==='GET'||mm==='HEAD'){var abs=toAbs(typeof u==='string'?u:String(u||''));if(abs){var a=Array.prototype.slice.call(arguments);a[1]=pf(abs);return oo.apply(this,a);}}}catch(e){}return oo.apply(this,arguments);};}document.addEventListener('click',function(ev){try{var el=ev.target;while(el&&el.tagName!=='A')el=el.parentElement;if(!el||!el.getAttribute)return;var h=el.getAttribute('href');if(!h||h.charAt(0)==='#')return;if((el.getAttribute('target')||'').toLowerCase()==='_blank')return;var abs=toAbs(h);if(!abs)return;ev.preventDefault();var n='/api/proxy-web?url='+encodeURIComponent(abs);if(cfg.proxy)n+='&proxy='+encodeURIComponent(cfg.proxy);if(cfg.fp)n+='&fp='+encodeURIComponent(cfg.fp);if(cfg.sid)n+='&sid='+encodeURIComponent(cfg.sid);window.location.href=n+'&_t='+Date.now();}catch(e){}},true);})();</script>`;
}

const app = express();
app.use(express.json({ limit: '128kb' }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, mode: 'desktop-standalone' });
});

app.get('/api/fingerprint-check', (req, res) => {
  const fp = parseFootprintParam(
    typeof req.query.fp === 'string' ? req.query.fp : null,
    typeof req.query.sid === 'string' ? req.query.sid : null
  );
  const stealth = buildStealthInjectionScript(fp);
  const headersJson = escapeHtml(JSON.stringify(buildStealthUpstreamHeaders(fp), null, 2));
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.send(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Live Fingerprint Verification</title>${stealth}<style>body{font-family:system-ui,sans-serif;background:#090d16;color:#e2e8f0;padding:24px;margin:0}h1{font-size:18px;color:#38bdf8}.card{background:#111827;border:1px solid #1f2937;border-radius:10px;padding:12px 14px;margin:10px 0;font-family:monospace;font-size:12px}pre{white-space:pre-wrap;color:#93c5fd}</style></head><body><h1>Live Spoofed Fingerprint Check (${escapeHtml(fp.os)} · ${escapeHtml(fp.browser)})</h1><div id="out"></div><div class="card"><strong>Upstream Headers</strong><pre>${headersJson}</pre></div><script>(function(){var o=document.getElementById('out');[['User-Agent',navigator.userAgent],['Platform',navigator.platform],['CPU / RAM',navigator.hardwareConcurrency+' cores / '+navigator.deviceMemory+' GB'],['Timezone',Intl.DateTimeFormat().resolvedOptions().timeZone],['Screen',screen.width+'x'+screen.height+' (DPR '+devicePixelRatio+')']].forEach(function(r){var d=document.createElement('div');d.className='card';d.textContent=r[0]+': '+r[1];o.appendChild(d);});})();</script></body></html>`);
});

app.get('/api/stormsia-proxies', async (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const [allRes, httpRes, socks4Res, socks5Res, jsonRes] = await Promise.all([
      fetchStormsiaSource('all'),
      fetchStormsiaSource('http'),
      fetchStormsiaSource('socks4'),
      fetchStormsiaSource('socks5'),
      fetchStormsiaSource('json'),
    ]);
    const uniqueIpPorts = new Set<string>();
    const parseList = (text: string | null): string[] => {
      if (!text) return [];
      const result: string[] = [];
      const seen = new Set<string>();
      for (const rawLine of text.split(/\r?\n/)) {
        const parsed = sanitizeProxyLine(rawLine);
        if (parsed) {
          uniqueIpPorts.add(parsed.ipPort);
          if (!seen.has(parsed.line)) {
            seen.add(parsed.line);
            result.push(parsed.line);
          }
        }
      }
      return result;
    };
    const lists = {
      all: parseList(allRes.text),
      http: parseList(httpRes.text),
      socks4: parseList(socks4Res.text),
      socks5: parseList(socks5Res.text),
      ipPortOnly: Array.from(uniqueIpPorts).sort(),
    };
    let detailed: any[] = [];
    if (jsonRes.text) {
      try {
        const parsedJson = JSON.parse(jsonRes.text);
        const rawArr = Array.isArray(parsedJson) ? parsedJson : Array.isArray(parsedJson?.proxies) ? parsedJson.proxies : [];
        detailed = rawArr
          .map((item: any, idx: number) => {
            const ip = String(item?.ip || item?.host || '').trim();
            const port = Number(item?.port || 0);
            if (!ip || !port || !Number.isInteger(port) || port < 1 || port > 65535 || isPrivateOrRestrictedHost(ip)) return null;
            const rawProto = String(item?.protocol || item?.type || 'http').toLowerCase();
            const protocol = ['http', 'https', 'socks4', 'socks5'].includes(rawProto) ? rawProto : 'http';
            const ipPort = `${ip}:${port}`;
            uniqueIpPorts.add(ipPort);
            const rawCc = String(item?.country_code || item?.countryCode || item?.cc || item?.country || '').trim().toUpperCase();
            const countryCode = /^[A-Z]{2}$/.test(rawCc) ? rawCc : '';
            const rttVal = Number(item?.rtt_total_ms ?? item?.rtt_handshake_ms ?? item?.rtt_tcp_ms ?? item?.latency ?? 0);
            const uptimeVal = Number(item?.uptime_pct ?? item?.uptime ?? 0);
            const asnOrg = String(item?.asn_org || item?.org || item?.isp || '').trim();
            return {
              id: `stormsia-${idx}-${ipPort}`,
              proxy: `${protocol}://${ipPort}`,
              ip,
              port,
              ipPort,
              protocol,
              country: String(item?.country_name || item?.country || countryCode || 'Unknown'),
              countryCode,
              city: String(item?.city || ''),
              latencyMs: rttVal > 0 ? Math.round(rttVal) : null,
              asn: asnOrg || (item?.asn ? `AS${item.asn}` : ''),
              uptime: uptimeVal > 0 ? `${uptimeVal.toFixed(1)}%` : '',
              anonymity: String(item?.anon || item?.anonymity || ''),
              supportsHttps: Boolean(item?.supports_https),
              outIp: String(item?.out_ip || ''),
            };
          })
          .filter(Boolean);
      } catch {
        detailed = [];
      }
    }
    lists.ipPortOnly = Array.from(uniqueIpPorts).sort();
    const now = new Date();
    res.json({
      ok: true,
      updatedAt: now.toISOString(),
      formattedTime: now.toLocaleString('en-US'),
      usedFallbackCdn: allRes.usedFallback || httpRes.usedFallback || socks4Res.usedFallback || socks5Res.usedFallback,
      stats: {
        all: lists.all.length,
        http: lists.http.length,
        socks4: lists.socks4.length,
        socks5: lists.socks5.length,
        uniqueIpPort: lists.ipPortOnly.length,
        jsonCount: detailed.length,
      },
      lists,
      detailed,
    });
  } catch (err: any) {
    res.status(502).json({ ok: false, error: err?.message || 'Failed to fetch proxies' });
  }
});

app.get('/api/test-proxy', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const rawProxy = String(req.query.proxy || '').trim();
  if (!rawProxy) {
    res.status(400).json({ ok: false, error: 'Missing proxy parameter' });
    return;
  }
  const protoMatch = rawProxy.match(/^(https?|socks4|socks5):\/\/(.+)$/i);
  const protocol = (protoMatch ? protoMatch[1].toLowerCase() : 'http') as 'http' | 'https' | 'socks4' | 'socks5';
  const body = protoMatch ? protoMatch[2] : rawProxy;
  const hostPortPart = body.includes('@') ? body.split('@').pop() || '' : body;
  const colonIdx = hostPortPart.lastIndexOf(':');
  if (colonIdx === -1) {
    res.status(400).json({ ok: false, error: 'Invalid proxy format. Expected host:port' });
    return;
  }
  const host = hostPortPart.slice(0, colonIdx).trim();
  const port = Number(hostPortPart.slice(colonIdx + 1).trim());
  if (!isValidPublicIpv4(host) || !Number.isInteger(port) || port < 1 || port > 65535) {
    res.status(400).json({ ok: false, error: 'Proxy must use a valid public IPv4 address and port.' });
    return;
  }
  const formatted = `${protocol}://${host}:${port}`;
  const ipCheck = await checkOutboundIp(formatted);
  res.json({
    ok: ipCheck.ok,
    latencyMs: ipCheck.latencyMs,
    detectedIp: ipCheck.ok ? ipCheck.ip : undefined,
    country: ipCheck.country,
    countryCode: ipCheck.countryCode,
    city: ipCheck.city,
    isp: ipCheck.isp,
    routedViaProxy: ipCheck.ok,
    error: ipCheck.ok ? undefined : ipCheck.error || 'Proxy could not tunnel traffic',
    proxy: formatted,
    protocol,
    host,
    port,
    checkedAt: new Date().toISOString(),
  });
});

app.get('/api/vpn-relays', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const data = await discoverLiveVpnRelays(req.query.refresh === '1');
    res.json(data);
  } catch (err: any) {
    res.status(502).json({ ok: false, relays: [], error: err?.message || 'Failed to discover live VPN relays' });
  }
});

async function handleProbePorts(req: express.Request, res: express.Response) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const body: any = req.method === 'POST' ? req.body || {} : {};
    if (req.method !== 'POST') {
      if (typeof req.query.endpoints === 'string') {
        body.endpoints = req.query.endpoints.split(',').map((s) => s.trim()).filter(Boolean);
      }
      if (typeof req.query.host === 'string') body.host = req.query.host.trim();
      if (typeof req.query.ports === 'string') {
        body.ports = req.query.ports.split(',').map((p) => Number(p.trim())).filter((n) => Number.isInteger(n));
      }
    }
    if (typeof body.host === 'string' && body.host.trim()) {
      const targetHost = body.host.trim();
      if (isPrivateOrRestrictedHost(targetHost)) {
        res.status(403).json({ ok: false, error: 'Private or internal hosts are blocked.' });
        return;
      }
      const defaultPorts = [80, 443, 8080, 8443, 3128, 1080, 8888, 8000, 1194, 9050];
      const ports = Array.isArray(body.ports) && body.ports.length > 0
        ? body.ports.map((p: any) => Number(p)).filter((n: number) => Number.isInteger(n) && n >= 1 && n <= 65535)
        : defaultPorts;
      const results = await scanHostPorts(targetHost, ports, 2200);
      res.json({
        ok: true,
        mode: 'host-ports',
        host: targetHost,
        openCount: results.filter((r) => r.open).length,
        totalChecked: results.length,
        results,
        checkedAt: new Date().toISOString(),
      });
      return;
    }
    const rawEndpoints: string[] = Array.isArray(body.endpoints)
      ? body.endpoints.map((e: any) => String(e || '').trim()).filter(Boolean).slice(0, 40)
      : [];
    if (rawEndpoints.length === 0) {
      res.status(400).json({ ok: false, error: 'Provide either "endpoints" array or "host" parameter.' });
      return;
    }
    const results = await runWithConcurrency(rawEndpoints, 16, (ep) => probeProxyEndpoint(ep, 2600));
    res.json({
      ok: true,
      mode: 'endpoints',
      openCount: results.filter((r) => r.open && r.ok).length,
      totalChecked: results.length,
      results,
      checkedAt: new Date().toISOString(),
    });
  } catch (err: any) {
    res.status(400).json({ ok: false, error: err?.message || 'Port probe failed' });
  }
}
app.get('/api/probe-ports', handleProbePorts);
app.post('/api/probe-ports', handleProbePorts);

app.get('/api/my-ip', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const proxyParam = String(req.query.proxy || '').trim();
  if (proxyParam && !parsePublicProxyEndpoint(proxyParam)) {
    res.status(403).json({ ok: false, error: 'Invalid or private proxy endpoint blocked.' });
    return;
  }
  const result = await checkOutboundIp(proxyParam || null);
  res.json({ ...result, checkedAt: new Date().toISOString() });
});

app.get('/api/check-session', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const rawTarget = String(req.query.url || '').trim();
  const rawProxy = String(req.query.proxy || '').trim();
  if (!rawTarget) {
    res.status(400).json({ ok: false, error: 'Missing url parameter' });
    return;
  }
  const normalizedUrl = /^https?:\/\//i.test(rawTarget) ? rawTarget : `https://${rawTarget}`;
  let targetParsed: URL;
  try {
    targetParsed = new URL(normalizedUrl);
  } catch {
    res.status(400).json({ ok: false, error: 'Invalid URL' });
    return;
  }
  if ((targetParsed.protocol !== 'http:' && targetParsed.protocol !== 'https:') || isPrivateOrRestrictedHost(targetParsed.hostname)) {
    res.status(403).json({ ok: false, error: 'Private or restricted target host blocked' });
    return;
  }
  const fp = parseFootprintParam(typeof req.query.fp === 'string' ? req.query.fp : null, typeof req.query.sid === 'string' ? req.query.sid : null);
  const headers = buildStealthUpstreamHeaders(fp);
  const startedAt = Date.now();
  const validProxy = rawProxy ? parsePublicProxyEndpoint(rawProxy) : null;
  if (validProxy) {
    try {
      const proxied = await fetchViaProxy(targetParsed.toString(), validProxy.formatted, headers, 6500, 3);
      const snippet = proxied.body.toString('utf8', 0, Math.min(proxied.body.length, 4096));
      const m = snippet.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      res.json({
        ok: proxied.status >= 200 && proxied.status < 500,
        httpStatus: proxied.status,
        loadTimeSec: Number((proxied.latencyMs / 1000).toFixed(2)),
        latencyMs: proxied.latencyMs,
        finalUrl: proxied.finalUrl,
        isRedirected: proxied.redirected || proxied.finalUrl !== targetParsed.toString(),
        title: m ? m[1].replace(/\s+/g, ' ').trim().slice(0, 120) : '',
        routedViaProxy: true,
        tunnelStatus: 'tunneled',
        exitRelay: validProxy.formatted,
      });
      return;
    } catch (tunnelErr: any) {
      try {
        const directRes = await safeDirectFetch(targetParsed.toString(), headers, 6500, 4);
        const elapsed = Math.max(1, Date.now() - startedAt);
        res.json({
          ok: directRes.status >= 200 && directRes.status < 500,
          httpStatus: directRes.status,
          loadTimeSec: Number((elapsed / 1000).toFixed(2)),
          latencyMs: elapsed,
          finalUrl: directRes.finalUrl,
          isRedirected: directRes.redirected,
          routedViaProxy: false,
          tunnelStatus: 'fallback-direct',
          exitRelay: validProxy.formatted,
          tunnelError: tunnelErr?.message || 'Relay timed out',
        });
        return;
      } catch (directErr: any) {
        res.json({ ok: false, httpStatus: 0, tunnelStatus: 'failed', error: directErr?.message || tunnelErr?.message });
        return;
      }
    }
  }
  try {
    const directRes = await safeDirectFetch(targetParsed.toString(), headers, 7000, 4);
    const elapsed = Math.max(1, Date.now() - startedAt);
    res.json({
      ok: directRes.status >= 200 && directRes.status < 500,
      httpStatus: directRes.status,
      loadTimeSec: Number((elapsed / 1000).toFixed(2)),
      latencyMs: elapsed,
      finalUrl: directRes.finalUrl,
      isRedirected: directRes.redirected,
      routedViaProxy: false,
      tunnelStatus: 'direct',
    });
  } catch (err: any) {
    res.json({ ok: false, httpStatus: 0, tunnelStatus: 'failed', error: err?.message || 'Request failed' });
  }
});

app.get('/api/proxy-fetch', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Access-Control-Allow-Origin', '*');
  const target = String(req.query.url || '').trim();
  const rawProxy = String(req.query.proxy || '').trim();
  if (!target) {
    res.status(400).json({ error: 'Missing url parameter' });
    return;
  }
  try {
    const targetParsed = new URL(target);
    if ((targetParsed.protocol !== 'http:' && targetParsed.protocol !== 'https:') || isPrivateOrRestrictedHost(targetParsed.hostname)) {
      res.status(403).json({ error: 'Private or restricted target host blocked' });
      return;
    }
    const fp = parseFootprintParam(typeof req.query.fp === 'string' ? req.query.fp : null, typeof req.query.sid === 'string' ? req.query.sid : null);
    const headers = buildStealthUpstreamHeaders(fp);
    headers.Accept = '*/*';
    const validProxy = rawProxy ? parsePublicProxyEndpoint(rawProxy) : null;
    if (rawProxy && !validProxy) {
      res.status(403).json({ error: 'Invalid or private proxy endpoint blocked' });
      return;
    }
    if (validProxy) {
      const proxied = await fetchViaProxy(targetParsed.toString(), validProxy.formatted, headers, 6500, 2);
      res.status(proxied.status || 200);
      res.setHeader('Content-Type', proxied.headers['content-type'] || 'application/octet-stream');
      res.setHeader('X-Tunnel-Mode', 'tunneled');
      res.setHeader('X-Tunnel-Proxy', validProxy.formatted);
      res.send(proxied.body);
      return;
    }
    const directRes = await safeDirectFetch(targetParsed.toString(), headers, 7000, 3);
    res.status(directRes.status || 200);
    res.setHeader('Content-Type', directRes.headers.get('content-type') || 'application/octet-stream');
    res.setHeader('X-Tunnel-Mode', 'direct');
    res.send(directRes.body);
  } catch (err: any) {
    res.status(502).json({ error: err?.message || 'Tunneled fetch failed' });
  }
});

app.get('/api/proxy-web', async (req, res) => {
  const target = String(req.query.url || '').trim();
  const rawProxy = String(req.query.proxy || '').trim();
  if (!target) {
    res.status(400).json({ error: 'Missing url parameter' });
    return;
  }
  const fpParam = typeof req.query.fp === 'string' ? req.query.fp : '';
  const sidParam = typeof req.query.sid === 'string' ? req.query.sid : '';
  const fp = parseFootprintParam(fpParam || null, sidParam || null);
  const headers = buildStealthUpstreamHeaders(fp);
  const normalizedUrl = /^https?:\/\//i.test(target) ? target : `https://${target}`;
  let targetParsed: URL;
  try {
    targetParsed = new URL(normalizedUrl);
  } catch {
    res.status(400).json({ error: 'Invalid target URL' });
    return;
  }
  if ((targetParsed.protocol !== 'http:' && targetParsed.protocol !== 'https:') || isPrivateOrRestrictedHost(targetParsed.hostname)) {
    res.status(403).json({ error: 'Restricted or private host is not allowed.' });
    return;
  }
  let respStatus = 200;
  let contentType = 'text/html';
  let finalFullUrl = targetParsed.toString();
  let rawBodyBuffer: Buffer | null = null;
  let tunnelMode: 'tunneled' | 'fallback' | 'direct' = 'direct';
  let activeTunnelProxy = '';
  const validProxy = rawProxy ? parsePublicProxyEndpoint(rawProxy) : null;
  if (validProxy) {
    try {
      const proxied = await fetchViaProxy(targetParsed.toString(), validProxy.formatted, headers, 6500, 3);
      respStatus = proxied.status || 200;
      contentType = proxied.headers['content-type'] || 'text/html';
      finalFullUrl = proxied.finalUrl || targetParsed.toString();
      rawBodyBuffer = proxied.body;
      tunnelMode = 'tunneled';
      activeTunnelProxy = validProxy.formatted;
    } catch {
      tunnelMode = 'fallback';
      activeTunnelProxy = validProxy.formatted;
    }
  }
  if (!rawBodyBuffer) {
    try {
      const response = await safeDirectFetch(targetParsed.toString(), headers, 9000, 4);
      respStatus = response.status || 200;
      contentType = response.headers.get('content-type') || 'text/html';
      finalFullUrl = response.finalUrl || targetParsed.toString();
      rawBodyBuffer = response.body;
    } catch {
      res.status(502).send('Failed to load target website.');
      return;
    }
  }
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Tunnel-Mode', tunnelMode);
  if (activeTunnelProxy) res.setHeader('X-Tunnel-Proxy', activeTunnelProxy);
  if (contentType.includes('text/html')) {
    let html = rawBodyBuffer.toString('utf-8').replace(/<meta[^>]+http-equiv=["']?Content-Security-Policy["']?[^>]*>/gi, '');
    const injected = `<base href="${escapeHtml(finalFullUrl)}">\n${buildStealthInjectionScript(fp)}\n${buildNetworkTunnelScript(finalFullUrl, activeTunnelProxy, fpParam, sidParam)}`;
    if (/<head[^>]*>/i.test(html)) html = html.replace(/<head[^>]*>/i, `$&\n${injected}`);
    else html = injected + html;
    res.status(respStatus).setHeader('Content-Type', 'text/html; charset=utf-8').send(html);
    return;
  }
  res.status(respStatus).setHeader('Content-Type', contentType).send(rawBodyBuffer);
});

// Resolve built frontend dist directory (works from source or packaged Electron app)
function resolveDistDir(customDistDir?: string): string {
  const candidates = [
    customDistDir || '',
    process.env.DIST_DIR || '',
    typeof __dirname !== 'undefined' ? path.resolve(__dirname, '..', 'dist') : '',
    path.resolve(process.cwd(), 'dist'),
  ].filter(Boolean);
  return candidates.find((d) => fs.existsSync(path.join(d, 'index.html'))) || candidates[0] || path.resolve(process.cwd(), 'dist');
}

export function startDesktopServer(options?: {
  port?: number;
  distDir?: string;
}): Promise<{ server: http.Server; port: number; distDir: string }> {
  const distDir = resolveDistDir(options?.distDir);
  app.use(express.static(distDir, { index: false }));
  app.get('*', (_req, res) => {
    const indexHtml = path.join(distDir, 'index.html');
    if (fs.existsSync(indexHtml)) {
      res.sendFile(indexHtml);
    } else {
      res.status(404).send('Frontend build not found. Run npm run build first.');
    }
  });

  const requestedPort = Number(options?.port ?? process.env.PORT ?? 0);
  const host = '127.0.0.1';
  const server = http.createServer(app);

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(requestedPort, host, () => {
      const addr = server.address();
      const actualPort = typeof addr === 'object' && addr ? addr.port : requestedPort;
      console.log(`READY_PORT:${actualPort}`);
      resolve({ server, port: actualPort, distDir });
    });
  });
}

// Auto-start when invoked directly from CLI (e.g. node desktop-server/server.cjs)
if (typeof require !== 'undefined' && require.main === module) {
  startDesktopServer({ port: Number(process.env.PORT ?? 3000) })
    .then(({ server }) => {
      process.on('SIGTERM', () => server.close(() => process.exit(0)));
      process.on('SIGINT', () => server.close(() => process.exit(0)));
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
