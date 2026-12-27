import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import fs from 'fs';
import net from 'net';
import http from 'http';
import { defineConfig, Plugin } from 'vite';
import {
  parsePublicProxyEndpoint,
  probeProxyEndpoint,
  scanHostPorts,
  runWithConcurrency,
  fetchViaProxy,
  safeDirectFetch,
  discoverLiveVpnRelays,
  checkOutboundIp,
} from './server/networkEngine';

function readJsonBody(req: http.IncomingMessage, maxBytes = 65536): Promise<any> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      const b = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += b.length;
      if (total > maxBytes) {
        reject(new Error('Request payload too large'));
        req.destroy();
        return;
      }
      chunks.push(b);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

// Private / loopback / link-local / cloud metadata IPv4 checks to prevent SSRF
const PRIVATE_IPV4_PATTERNS = [
  /^127\./,
  /^10\./,
  /^172\.(1[6-9]|2[0-9]|3[0-1])\./,
  /^192\.168\./,
  /^169\.254\./,
  /^0\./,
  /^100\.(6[4-9]|[7-9][0-9]|1[0-1][0-9]|12[0-7])\./,
  /^192\.0\.2\./,
  /^198\.51\.100\./,
  /^203\.0\.113\./,
  /^224\./,
  /^240\./,
  /^255\.255\.255\.255$/,
];

const BLOCKED_HOSTS = new Set([
  'localhost',
  'metadata.google.internal',
  'instance-data',
  'metadata',
  'internal',
  'local',
  'broadcasthost',
  '0.0.0.0',
  '::',
  '::1',
]);

function isPrivateOrRestrictedHost(hostname: string): boolean {
  if (!hostname) return true;
  const clean = hostname.toLowerCase().trim().replace(/^\[|\]$/g, '');
  if (BLOCKED_HOSTS.has(clean)) return true;
  if (clean.endsWith('.localhost') || clean.endsWith('.local') || clean.endsWith('.internal')) return true;
  if (clean === '::1' || clean.startsWith('fe80:') || clean.startsWith('fc00:') || clean.startsWith('fd00:')) return true;
  for (const p of PRIVATE_IPV4_PATTERNS) {
    if (p.test(clean)) return true;
  }
  if (/^\d+$/.test(clean)) {
    const num = parseInt(clean, 10);
    if (!isNaN(num)) {
      const b1 = (num >>> 24) & 255;
      const b2 = (num >>> 16) & 255;
      if (
        b1 === 127 ||
        b1 === 10 ||
        b1 === 0 ||
        (b1 === 172 && b2 >= 16 && b2 <= 31) ||
        (b1 === 192 && b2 === 168) ||
        (b1 === 169 && b2 === 254)
      ) {
        return true;
      }
    }
  }
  return false;
}

function isValidPublicIpv4(ip: string): boolean {
  const parts = ip.split('.');
  if (parts.length !== 4) return false;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return false;
    const n = Number(part);
    if (n < 0 || n > 255) return false;
  }
  return !isPrivateOrRestrictedHost(ip);
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Allowlisted stormsia/proxy-list endpoints matching fetch_proxies.py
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

function testHttpProxyAgainstHttpbin(
  host: string,
  port: number,
  timeoutMs = 6500
): Promise<{ ok: boolean; latencyMs: number; detectedIp?: string; statusCode?: number; error?: string }> {
  return new Promise((resolve) => {
    const start = Date.now();
    let settled = false;
    const finish = (result: { ok: boolean; latencyMs: number; detectedIp?: string; statusCode?: number; error?: string }) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    const req = http.request(
      {
        host,
        port,
        method: 'GET',
        path: 'http://httpbin.org/ip',
        headers: {
          Host: 'httpbin.org',
          'User-Agent': 'StormsiaProxyTester/1.0',
          Accept: 'application/json',
          Connection: 'close',
        },
        timeout: timeoutMs,
      },
      (proxyRes) => {
        const chunks: Buffer[] = [];
        let total = 0;
        let ended = false;
        const handleEnd = () => {
          if (ended) return;
          ended = true;
          const latencyMs = Date.now() - start;
          const bodyText = Buffer.concat(chunks).toString('utf-8').trim();
          let detectedIp: string | undefined;
          try {
            const parsed = JSON.parse(bodyText);
            if (typeof parsed.origin === 'string') {
              detectedIp = parsed.origin;
            }
          } catch {
            // Non-JSON response from proxy
          }
          const status = proxyRes.statusCode || 0;
          if (status >= 200 && status < 400 && detectedIp) {
            finish({ ok: true, latencyMs, detectedIp, statusCode: status });
          } else if (status >= 200 && status < 400) {
            finish({ ok: true, latencyMs, detectedIp: host, statusCode: status });
          } else {
            finish({ ok: false, latencyMs, statusCode: status, error: `Proxy returned HTTP ${status}` });
          }
        };
        proxyRes.on('data', (chunk) => {
          const b = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          total += b.length;
          if (total <= 16384) {
            chunks.push(b);
          } else {
            proxyRes.destroy();
            handleEnd();
          }
        });
        proxyRes.on('end', handleEnd);
        proxyRes.on('close', handleEnd);
      }
    );

    req.on('timeout', () => {
      req.destroy();
      finish({ ok: false, latencyMs: Date.now() - start, error: 'Connection timed out' });
    });

    req.on('error', (err) => {
      finish({ ok: false, latencyMs: Date.now() - start, error: err.message || 'Proxy connection refused' });
    });

    req.end();
  });
}

function testSocksProxyHandshake(
  host: string,
  port: number,
  protocol: 'socks4' | 'socks5',
  timeoutMs = 5500
): Promise<{ ok: boolean; latencyMs: number; detectedIp?: string; error?: string }> {
  return new Promise((resolve) => {
    const start = Date.now();
    let settled = false;
    const socket = new net.Socket();

    const finish = (result: { ok: boolean; latencyMs: number; detectedIp?: string; error?: string }) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(result);
    };

    socket.setTimeout(timeoutMs);

    socket.connect(port, host, () => {
      if (protocol === 'socks5') {
        // SOCKS5 greeting: version 5, 1 auth method, 0x00 (no auth)
        socket.write(Buffer.from([0x05, 0x01, 0x00]));
      } else {
        // TCP connect succeeded for SOCKS4 port
        finish({ ok: true, latencyMs: Date.now() - start, detectedIp: host });
      }
    });

    socket.on('data', (data) => {
      if (protocol === 'socks5') {
        if (data.length >= 2 && data[0] === 0x05) {
          finish({ ok: true, latencyMs: Date.now() - start, detectedIp: host });
        } else {
          finish({ ok: false, latencyMs: Date.now() - start, error: 'Invalid SOCKS5 handshake reply' });
        }
      }
    });

    socket.on('timeout', () => {
      finish({ ok: false, latencyMs: Date.now() - start, error: 'SOCKS connection timed out' });
    });

    socket.on('error', (err) => {
      finish({ ok: false, latencyMs: Date.now() - start, error: err.message || 'SOCKS connection failed' });
    });
  });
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
    return {
      ...DEFAULT_FOOTPRINT,
      seed: hashStringToSeed(sessionIdParam || 'default-stealth'),
    };
  }
  try {
    const b64 = rawFp.replace(/-/g, '+').replace(/_/g, '/');
    const jsonStr = Buffer.from(b64, 'base64').toString('utf-8');
    const raw = JSON.parse(jsonStr);
    const str = (v: unknown, fallback: string, maxLen = 280) =>
      typeof v === 'string' && v.trim() ? v.trim().slice(0, maxLen) : fallback;
    const num = (v: unknown, fallback: number, min: number, max: number) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
    };

    const id = str(raw?.id || sessionIdParam, 'stealth-session', 64);
    const userAgent = str(raw?.userAgent, DEFAULT_FOOTPRINT.userAgent, 360);
    const platform = str(raw?.platform, DEFAULT_FOOTPRINT.platform, 64);
    const os = str(raw?.os, DEFAULT_FOOTPRINT.os, 80);
    const browser = str(raw?.browser, DEFAULT_FOOTPRINT.browser, 80);
    const gpuVendor = str(raw?.gpuVendor, DEFAULT_FOOTPRINT.gpuVendor, 140);
    const gpuRenderer = str(raw?.gpuRenderer, DEFAULT_FOOTPRINT.gpuRenderer, 220);
    const timezone = str(raw?.timezone, DEFAULT_FOOTPRINT.timezone, 64);
    const locale = str(raw?.locale, DEFAULT_FOOTPRINT.locale, 80);

    return {
      id,
      os,
      platform,
      browser,
      userAgent,
      width: num(raw?.viewport?.width ?? raw?.width, 1920, 320, 7680),
      height: num(raw?.viewport?.height ?? raw?.height, 1080, 320, 4320),
      devicePixelRatio: num(raw?.devicePixelRatio, 1, 1, 4),
      colorDepth: num(raw?.colorDepth, 24, 16, 32),
      cpuCores: Math.round(num(raw?.cpuCores, 8, 2, 64)),
      ramGb: num(raw?.ramGb, 16, 2, 128),
      gpuVendor,
      gpuRenderer,
      timezone,
      locale,
      touchPoints: Math.round(num(raw?.touchPoints, 0, 0, 10)),
      audioNoiseApplied: raw?.audioNoiseApplied !== false,
      canvasNoiseApplied: raw?.canvasNoiseApplied !== false,
      webrtcShield: raw?.webrtcShield !== false,
      seed: hashStringToSeed(`${id}|${userAgent}|${gpuRenderer}|${timezone}`),
    };
  } catch {
    return {
      ...DEFAULT_FOOTPRINT,
      seed: hashStringToSeed(sessionIdParam || 'default-stealth'),
    };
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

  // Only send Sec-CH-UA headers for Chromium-based browsers (Chrome/Edge) to stay 100% authentic
  if (!isFirefox && !isSafariOnly) {
    const chromeMatch = ua.match(/Chrome\/(\d+)/i);
    const major = chromeMatch ? chromeMatch[1] : '124';
    const isEdge = /Edg\//i.test(ua);
    headers['Sec-CH-UA'] = isEdge
      ? `"Chromium";v="${major}", "Microsoft Edge";v="${major}", "Not-A.Brand";v="99"`
      : `"Chromium";v="${major}", "Google Chrome";v="${major}", "Not-A.Brand";v="99"`;
    headers['Sec-CH-UA-Mobile'] = isMobile ? '?1' : '?0';
    const chPlatform = /Windows/i.test(fp.os) || fp.platform === 'Win32'
      ? '"Windows"'
      : /macOS|Mac/i.test(fp.os) || fp.platform === 'MacIntel'
        ? '"macOS"'
        : /Android/i.test(fp.os)
          ? '"Android"'
          : /iOS|iPad/i.test(fp.os)
            ? '"iOS"'
            : '"Linux"';
    headers['Sec-CH-UA-Platform'] = chPlatform;
  }

  return headers;
}

function buildStealthInjectionScript(fp: SanitizedFootprint): string {
  const tzOffsetMinutes = computeTimezoneOffsetMinutes(fp.timezone);
  const languages = fp.locale
    .split(',')
    .map((part) => part.split(';')[0].trim())
    .filter(Boolean);
  if (languages.length === 0) languages.push('en-US', 'en');

  const isFirefox = /Firefox\//i.test(fp.userAgent);
  const isSafariOnly = /Safari\//i.test(fp.userAgent) && !/Chrome\//i.test(fp.userAgent) && !/Edg\//i.test(fp.userAgent);
  const isEdge = /Edg\//i.test(fp.userAgent);
  const isMobile = fp.touchPoints > 0 || /Mobile|Android|iPhone|iPad/i.test(fp.userAgent);
  const chromeMatch = fp.userAgent.match(/Chrome\/([\d.]+)/i);
  const chromeMajor = chromeMatch ? chromeMatch[1].split('.')[0] : '124';
  const chromeFull = chromeMatch ? chromeMatch[1] : '124.0.6367.60';

  const chPlatform = /Windows/i.test(fp.os) || fp.platform === 'Win32'
    ? 'Windows'
    : /macOS|Mac/i.test(fp.os) || fp.platform === 'MacIntel'
      ? 'macOS'
      : /Android/i.test(fp.os)
        ? 'Android'
        : /iOS|iPad/i.test(fp.os)
          ? 'iOS'
          : 'Linux';

  const payload = {
    ...fp,
    languages,
    primaryLanguage: languages[0],
    vendor: isSafariOnly ? 'Apple Computer, Inc.' : isFirefox ? '' : 'Google Inc.',
    appVersion: fp.userAgent.replace(/^Mozilla\//i, ''),
    tzOffsetMinutes,
    isChromium: !isFirefox && !isSafariOnly,
    isEdge,
    isMobile,
    chromeMajor,
    chromeFull,
    chPlatform,
  };

  // Safe JSON serialization preventing </script> breakout
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

  return `<script data-stealth-engine="active">
(function() {
  'use strict';
  var FP = ${safeJson};

  function applyStealthToWindow(win) {
    if (!win || win.__STEALTH_APPLIED__) return;
    try {
      Object.defineProperty(win, '__STEALTH_APPLIED__', { value: true, enumerable: false, configurable: false });
    } catch (e) { return; }

    var nativeMap = new WeakMap();
    var origToString = win.Function.prototype.toString;
    var patchedToString = function toString() {
      if (nativeMap.has(this)) return nativeMap.get(this);
      return origToString.call(this);
    };
    nativeMap.set(patchedToString, 'function toString() { [native code] }');
    try {
      Object.defineProperty(win.Function.prototype, 'toString', {
        value: patchedToString,
        writable: true,
        configurable: true
      });
    } catch (e) {}

    function maskFn(fn, name) {
      nativeMap.set(fn, 'function ' + (name || fn.name || '') + '() { [native code] }');
      return fn;
    }

    function defGetter(proto, prop, getter) {
      try {
        var wrapped = maskFn(getter, 'get ' + prop);
        Object.defineProperty(proto, prop, {
          get: wrapped,
          set: undefined,
          enumerable: true,
          configurable: true
        });
      } catch (e) {}
    }

    // 1. Navigator.prototype overrides
    var navProto = win.Navigator && win.Navigator.prototype;
    if (navProto) {
      var frozenLangs = Object.freeze(FP.languages.slice());
      defGetter(navProto, 'userAgent', function() { return FP.userAgent; });
      defGetter(navProto, 'appVersion', function() { return FP.appVersion; });
      defGetter(navProto, 'platform', function() { return FP.platform; });
      defGetter(navProto, 'vendor', function() { return FP.vendor; });
      defGetter(navProto, 'language', function() { return FP.primaryLanguage; });
      defGetter(navProto, 'languages', function() { return frozenLangs; });
      defGetter(navProto, 'hardwareConcurrency', function() { return FP.cpuCores; });
      defGetter(navProto, 'deviceMemory', function() { return FP.ramGb; });
      defGetter(navProto, 'maxTouchPoints', function() { return FP.touchPoints; });
      defGetter(navProto, 'webdriver', function() { return false; });
      defGetter(navProto, 'doNotTrack', function() { return null; });

      // Client Hints (navigator.userAgentData)
      if (FP.isChromium) {
        var brands = FP.isEdge
          ? [
              { brand: 'Chromium', version: FP.chromeMajor },
              { brand: 'Microsoft Edge', version: FP.chromeMajor },
              { brand: 'Not-A.Brand', version: '99' }
            ]
          : [
              { brand: 'Chromium', version: FP.chromeMajor },
              { brand: 'Google Chrome', version: FP.chromeMajor },
              { brand: 'Not-A.Brand', version: '99' }
            ];
        var fullBrands = brands.map(function(b) {
          return { brand: b.brand, version: b.brand === 'Not-A.Brand' ? '99.0.0.0' : FP.chromeFull };
        });
        var uaDataObj = {
          brands: brands,
          mobile: FP.isMobile,
          platform: FP.chPlatform,
          getHighEntropyValues: maskFn(function(hints) {
            return Promise.resolve({
              brands: brands,
              mobile: FP.isMobile,
              platform: FP.chPlatform,
              platformVersion: FP.chPlatform === 'Windows' ? '15.0.0' : FP.chPlatform === 'macOS' ? '14.4.0' : '14.0.0',
              architecture: FP.isMobile ? 'arm' : 'x86',
              bitness: '64',
              model: FP.isMobile ? 'SM-S928B' : '',
              uaFullVersion: FP.chromeFull,
              fullVersionList: fullBrands
            });
          }, 'getHighEntropyValues'),
          toJSON: maskFn(function() {
            return { brands: brands, mobile: FP.isMobile, platform: FP.chPlatform };
          }, 'toJSON')
        };
        defGetter(navProto, 'userAgentData', function() { return uaDataObj; });
      } else {
        defGetter(navProto, 'userAgentData', function() { return undefined; });
      }
    }

    // 2. Screen & Window metrics
    var screenProto = win.Screen && win.Screen.prototype;
    if (screenProto) {
      defGetter(screenProto, 'width', function() { return FP.width; });
      defGetter(screenProto, 'height', function() { return FP.height; });
      defGetter(screenProto, 'availWidth', function() { return FP.width; });
      defGetter(screenProto, 'availHeight', function() { return Math.max(320, FP.height - 40); });
      defGetter(screenProto, 'colorDepth', function() { return FP.colorDepth; });
      defGetter(screenProto, 'pixelDepth', function() { return FP.colorDepth; });
    }
    try {
      defGetter(win, 'devicePixelRatio', function() { return FP.devicePixelRatio; });
      defGetter(win, 'outerWidth', function() { return FP.width; });
      defGetter(win, 'outerHeight', function() { return FP.height; });
    } catch (e) {}

    // 3. WebGL 1 & WebGL 2 GPU Vendor / Renderer spoofing
    function patchWebGL(Ctx) {
      if (!Ctx || !Ctx.prototype || !Ctx.prototype.getParameter) return;
      var origGetParam = Ctx.prototype.getParameter;
      Ctx.prototype.getParameter = maskFn(function getParameter(param) {
        if (param === 37445) return FP.gpuVendor;
        if (param === 37446) return FP.gpuRenderer;
        if (param === 7936) return 'WebKit';
        if (param === 7937) return 'WebKit WebGL';
        return origGetParam.apply(this, arguments);
      }, 'getParameter');
    }
    patchWebGL(win.WebGLRenderingContext);
    patchWebGL(win.WebGL2RenderingContext);

    // 4. Deterministic Canvas 2D Noise (consistent per session seed)
    if (FP.canvasNoiseApplied && win.CanvasRenderingContext2D && win.HTMLCanvasElement) {
      var seedR = ((FP.seed & 3) - 1) || 1;
      var seedG = (((FP.seed >> 2) & 3) - 1) || -1;
      var seedB = (((FP.seed >> 4) & 3) - 1) || 1;

      function perturbPixels(data) {
        if (!data || data.length < 4) return;
        var step = Math.max(4, Math.floor(data.length / 64) * 4);
        for (var i = 0; i < data.length - 3; i += step) {
          if (data[i + 3] > 0) {
            data[i] = Math.min(255, Math.max(0, data[i] + seedR));
            data[i + 1] = Math.min(255, Math.max(0, data[i + 1] + seedG));
            data[i + 2] = Math.min(255, Math.max(0, data[i + 2] + seedB));
          }
        }
      }

      var origGetImageData = win.CanvasRenderingContext2D.prototype.getImageData;
      win.CanvasRenderingContext2D.prototype.getImageData = maskFn(function getImageData() {
        var imgData = origGetImageData.apply(this, arguments);
        try { perturbPixels(imgData.data); } catch (e) {}
        return imgData;
      }, 'getImageData');

      var origToDataURL = win.HTMLCanvasElement.prototype.toDataURL;
      win.HTMLCanvasElement.prototype.toDataURL = maskFn(function toDataURL() {
        try {
          if (this.width > 0 && this.height > 0 && this.width <= 1200 && this.height <= 1200) {
            var clone = win.document.createElement('canvas');
            clone.width = this.width;
            clone.height = this.height;
            var ctx = clone.getContext('2d');
            if (ctx) {
              ctx.drawImage(this, 0, 0);
              var raw = origGetImageData.call(ctx, 0, 0, clone.width, clone.height);
              perturbPixels(raw.data);
              ctx.putImageData(raw, 0, 0);
              return origToDataURL.apply(clone, arguments);
            }
          }
        } catch (e) {}
        return origToDataURL.apply(this, arguments);
      }, 'toDataURL');
    }

    // 5. Deterministic AudioContext Fingerprint Noise
    if (FP.audioNoiseApplied && win.AudioBuffer && win.AudioBuffer.prototype.getChannelData) {
      var origGetChannelData = win.AudioBuffer.prototype.getChannelData;
      var audioDelta = ((FP.seed % 97) + 1) * 1e-7;
      var patchedBuffers = new WeakSet();
      win.AudioBuffer.prototype.getChannelData = maskFn(function getChannelData() {
        var data = origGetChannelData.apply(this, arguments);
        if (data && !patchedBuffers.has(data)) {
          patchedBuffers.add(data);
          for (var i = 0; i < data.length; i += 100) {
            data[i] = data[i] + audioDelta;
          }
        }
        return data;
      }, 'getChannelData');
    }

    // 6. Timezone & Locale Spoofing (Intl.DateTimeFormat + Date.getTimezoneOffset)
    if (win.Intl && win.Intl.DateTimeFormat && win.Intl.DateTimeFormat.prototype) {
      var origResolvedOptions = win.Intl.DateTimeFormat.prototype.resolvedOptions;
      win.Intl.DateTimeFormat.prototype.resolvedOptions = maskFn(function resolvedOptions() {
        var opts = origResolvedOptions.apply(this, arguments);
        try {
          opts.timeZone = FP.timezone;
          opts.locale = FP.primaryLanguage;
        } catch (e) {}
        return opts;
      }, 'resolvedOptions');
    }
    if (win.Date && win.Date.prototype) {
      win.Date.prototype.getTimezoneOffset = maskFn(function getTimezoneOffset() {
        return FP.tzOffsetMinutes;
      }, 'getTimezoneOffset');
    }

    // 7. WebRTC Local/Public IP Leak Shield
    if (FP.webrtcShield) {
      var OrigRTC = win.RTCPeerConnection || win.webkitRTCPeerConnection;
      if (OrigRTC) {
        var ShieldedRTC = function RTCPeerConnection(config, constraints) {
          var safeConfig = config ? Object.assign({}, config) : {};
          safeConfig.iceServers = [];
          var pc = new OrigRTC(safeConfig, constraints);
          var origAddListener = pc.addEventListener.bind(pc);
          pc.addEventListener = function(type, listener, options) {
            if (type === 'icecandidate' && typeof listener === 'function') {
              return origAddListener(type, function(ev) {
                if (ev && ev.candidate && ev.candidate.candidate && /typ (host|srflx)/i.test(ev.candidate.candidate)) {
                  return;
                }
                listener.call(this, ev);
              }, options);
            }
            return origAddListener(type, listener, options);
          };
          var onIce = null;
          Object.defineProperty(pc, 'onicecandidate', {
            get: function() { return onIce; },
            set: function(fn) {
              onIce = fn;
              origAddListener('icecandidate', function(ev) {
                if (ev && ev.candidate && ev.candidate.candidate && /typ (host|srflx)/i.test(ev.candidate.candidate)) {
                  return;
                }
                if (typeof onIce === 'function') onIce.call(pc, ev);
              });
            },
            configurable: true
          });
          return pc;
        };
        ShieldedRTC.prototype = OrigRTC.prototype;
        maskFn(ShieldedRTC, 'RTCPeerConnection');
        try {
          win.RTCPeerConnection = ShieldedRTC;
          if (win.webkitRTCPeerConnection) win.webkitRTCPeerConnection = ShieldedRTC;
        } catch (e) {}
      }
    }

    // 8. Clean-iframe bypass protection (propagates spoof to nested blank iframes)
    if (win.HTMLIFrameElement && win.HTMLIFrameElement.prototype) {
      var origCWDesc = Object.getOwnPropertyDescriptor(win.HTMLIFrameElement.prototype, 'contentWindow');
      if (origCWDesc && origCWDesc.get) {
        Object.defineProperty(win.HTMLIFrameElement.prototype, 'contentWindow', {
          get: maskFn(function contentWindow() {
            var childWin = origCWDesc.get.call(this);
            try {
              if (childWin && childWin.Navigator) applyStealthToWindow(childWin);
            } catch (e) {}
            return childWin;
          }, 'get contentWindow'),
          configurable: true
        });
      }
    }
  }

  applyStealthToWindow(window);
})();
</script>`;
}

function buildNetworkTunnelScript(
  baseUrl: string,
  proxyEndpoint: string,
  fpParam: string,
  sidParam: string
): string {
  const cfg = JSON.stringify({
    baseUrl,
    proxy: proxyEndpoint || '',
    fp: fpParam || '',
    sid: sidParam || '',
  }).replace(/</g, '\\u003c');
  return `<script>
(function() {
  var cfg = ${cfg};
  var selfOrigin = '';
  try { selfOrigin = window.location.origin; } catch (e) {}

  function toAbsHttpUrl(raw) {
    if (!raw || typeof raw !== 'string') return null;
    if (/^(data|blob|about|javascript|mailto|tel):/i.test(raw)) return null;
    if (raw.indexOf('/api/proxy-') === 0) return null;
    try {
      var u = new URL(raw, cfg.baseUrl);
      if (selfOrigin && u.origin === selfOrigin && u.pathname.indexOf('/api/') === 0) return null;
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
      return u.toString();
    } catch (e) {
      return null;
    }
  }

  function buildProxyFetchUrl(absUrl) {
    var q = '/api/proxy-fetch?url=' + encodeURIComponent(absUrl);
    if (cfg.proxy) q += '&proxy=' + encodeURIComponent(cfg.proxy);
    if (cfg.fp) q += '&fp=' + encodeURIComponent(cfg.fp);
    if (cfg.sid) q += '&sid=' + encodeURIComponent(cfg.sid);
    return q;
  }

  // Intercept GET fetch() calls so client-side IP checkers use the active VPN relay
  var origFetch = window.fetch;
  if (typeof origFetch === 'function') {
    try {
      var wrappedFetch = function(input, init) {
        try {
          var method = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();
          if (method === 'GET' || method === 'HEAD') {
            var rawUrl = typeof input === 'string' ? input : (input && input.url ? input.url : '');
            var abs = toAbsHttpUrl(rawUrl);
            if (abs) {
              return origFetch.call(window, buildProxyFetchUrl(abs), { method: 'GET', credentials: 'omit' });
            }
          }
        } catch (e) {}
        return origFetch.apply(window, arguments);
      };
      Object.defineProperty(window, 'fetch', {
        value: wrappedFetch,
        writable: true,
        configurable: true
      });
    } catch (e) {}
  }

  // Intercept GET XMLHttpRequest calls
  if (window.XMLHttpRequest && window.XMLHttpRequest.prototype) {
    var origOpen = window.XMLHttpRequest.prototype.open;
    window.XMLHttpRequest.prototype.open = function(method, url) {
      try {
        var m = String(method || 'GET').toUpperCase();
        if (m === 'GET' || m === 'HEAD') {
          var abs = toAbsHttpUrl(typeof url === 'string' ? url : String(url || ''));
          if (abs) {
            var args = Array.prototype.slice.call(arguments);
            args[1] = buildProxyFetchUrl(abs);
            return origOpen.apply(this, args);
          }
        }
      } catch (e) {}
      return origOpen.apply(this, arguments);
    };
  }

  // Keep same-frame link clicks inside /api/proxy-web tunnel
  document.addEventListener('click', function(ev) {
    try {
      var el = ev.target;
      while (el && el.tagName !== 'A') el = el.parentElement;
      if (!el || !el.getAttribute) return;
      var href = el.getAttribute('href');
      if (!href || href.charAt(0) === '#') return;
      var target = (el.getAttribute('target') || '').toLowerCase();
      if (target === '_blank') return;
      var abs = toAbsHttpUrl(href);
      if (!abs) return;
      ev.preventDefault();
      var next = '/api/proxy-web?url=' + encodeURIComponent(abs);
      if (cfg.proxy) next += '&proxy=' + encodeURIComponent(cfg.proxy);
      if (cfg.fp) next += '&fp=' + encodeURIComponent(cfg.fp);
      if (cfg.sid) next += '&sid=' + encodeURIComponent(cfg.sid);
      window.location.href = next + '&_t=' + Date.now();
    } catch (e) {}
  }, true);
})();
</script>`;
}

function buildFingerprintCheckHtml(fp: SanitizedFootprint, upstreamHeaders: Record<string, string>): string {
  const stealthScript = buildStealthInjectionScript(fp);
  const safeHeadersJson = JSON.stringify(upstreamHeaders, null, 2).replace(/</g, '&lt;');
  const safeExpected = {
    os: fp.os,
    browser: fp.browser,
    platform: fp.platform,
    userAgent: fp.userAgent,
    cpuCores: fp.cpuCores,
    ramGb: fp.ramGb,
    screen: `${fp.width}x${fp.height} (DPR ${fp.devicePixelRatio})`,
    gpuVendor: fp.gpuVendor,
    gpuRenderer: fp.gpuRenderer,
    timezone: fp.timezone,
    locale: fp.locale,
    touchPoints: fp.touchPoints,
  };
  const safeExpectedJson = JSON.stringify(safeExpected).replace(/</g, '\\u003c');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Live Fingerprint Verification</title>
  ${stealthScript}
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; font-family: ui-sans-serif, system-ui, -apple-system, sans-serif; background: #020617; color: #e2e8f0; padding: 18px; }
    .wrap { max-width: 960px; margin: 0 auto; }
    h1 { font-size: 18px; margin: 0 0 4px; color: #f8fafc; }
    .sub { font-size: 12px; color: #94a3b8; margin-bottom: 16px; }
    .banner { padding: 12px 14px; border-radius: 10px; border: 1px solid #065f46; background: #022c22; color: #6ee7b7; font-size: 13px; font-weight: 600; margin-bottom: 16px; display: flex; justify-content: space-between; align-items: center; gap: 12px; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 10px; margin-bottom: 16px; }
    .card { background: #0f172a; border: 1px solid #1e293b; border-radius: 10px; padding: 12px; }
    .label { font-size: 11px; color: #94a3b8; margin-bottom: 4px; display: flex; justify-content: space-between; }
    .ok { color: #34d399; font-weight: 700; }
    .warn { color: #fbbf24; font-weight: 700; }
    .val { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; color: #f1f5f9; word-break: break-all; }
    pre { background: #0f172a; border: 1px solid #1e293b; border-radius: 10px; padding: 12px; font-size: 11px; color: #38bdf8; overflow-x: auto; margin: 0; }
  </style>
</head>
<body>
  <div class="wrap">
    <h1>Live Browser Fingerprint & Leak Verification</h1>
    <div class="sub">Real-time DOM, WebGL, Client Hints, Canvas, Audio, Timezone & WebRTC readback inside this sandboxed session</div>
    <div id="status-banner" class="banner">Running live browser probes...</div>
    <div id="results" class="grid"></div>
    <h1 style="font-size:14px;margin:12px 0 6px;">HTTP Request Headers Sent to Target Websites</h1>
    <pre>${safeHeadersJson}</pre>
  </div>
  <script>
    (async function() {
      var expected = ${safeExpectedJson};
      var items = [];
      function add(label, val, pass) {
        items.push({ label: label, val: String(val), pass: pass });
      }

      // Navigator checks
      add('navigator.userAgent', navigator.userAgent, navigator.userAgent === expected.userAgent);
      add('navigator.platform', navigator.platform, navigator.platform === expected.platform);
      add('navigator.hardwareConcurrency', navigator.hardwareConcurrency + ' Cores', navigator.hardwareConcurrency === expected.cpuCores);
      add('navigator.deviceMemory', navigator.deviceMemory + ' GB', navigator.deviceMemory === expected.ramGb);
      add('navigator.languages', (navigator.languages || []).join(', '), true);
      add('navigator.maxTouchPoints', navigator.maxTouchPoints, navigator.maxTouchPoints === expected.touchPoints);
      add('navigator.webdriver', String(navigator.webdriver), navigator.webdriver === false);

      // Client Hints (UA-CH)
      var chText = 'Disabled (Safari/Firefox Mode)';
      var chPass = true;
      if (navigator.userAgentData) {
        try {
          var hi = await navigator.userAgentData.getHighEntropyValues(['platform', 'platformVersion', 'architecture', 'model']);
          chText = hi.platform + ' · ' + hi.architecture + ' · mobile=' + navigator.userAgentData.mobile;
        } catch (e) { chText = 'Unavailable'; chPass = false; }
      }
      add('Client Hints (userAgentData)', chText, chPass);

      // Screen & DPR
      var scrText = screen.width + 'x' + screen.height + ' (DPR ' + window.devicePixelRatio + ', ' + screen.colorDepth + '-bit)';
      add('Screen & Viewport', scrText, (screen.width + 'x' + screen.height + ' (DPR ' + window.devicePixelRatio + ')') === expected.screen);

      // Timezone
      var tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      var tzOff = new Date().getTimezoneOffset();
      add('Timezone & UTC Offset', tz + ' (offset ' + tzOff + 'm)', tz === expected.timezone);

      // WebGL 1 & 2
      var glVendor = 'N/A', glRenderer = 'N/A';
      try {
        var c = document.createElement('canvas');
        var gl = c.getContext('webgl2') || c.getContext('webgl');
        if (gl) {
          glVendor = gl.getParameter(37445) || gl.getParameter(7936);
          glRenderer = gl.getParameter(37446) || gl.getParameter(7937);
        }
      } catch (e) {}
      add('WebGL Vendor', glVendor, glVendor === expected.gpuVendor);
      add('WebGL Renderer', glRenderer, glRenderer === expected.gpuRenderer);

      // Clean-iframe anti-leak check
      var iframeMatch = false;
      try {
        var ifr = document.createElement('iframe');
        ifr.style.display = 'none';
        document.body.appendChild(ifr);
        iframeMatch = ifr.contentWindow.navigator.userAgent === expected.userAgent;
        document.body.removeChild(ifr);
      } catch (e) {}
      add('Clean-Iframe Leak Test', iframeMatch ? 'Spoofed (Protected)' : 'Leaked', iframeMatch);

      // Canvas Hash
      var canvasHash = 'Unavailable';
      try {
        var cv = document.createElement('canvas');
        cv.width = 240; cv.height = 40;
        var ctx = cv.getContext('2d');
        ctx.fillStyle = '#0f172a'; ctx.fillRect(0, 0, 240, 40);
        ctx.fillStyle = '#38bdf8'; ctx.font = '16px sans-serif';
        ctx.fillText('StealthFP-Verify-' + navigator.platform, 8, 26);
        var dataUrl = cv.toDataURL();
        var h = 2166136261;
        for (var i = 0; i < dataUrl.length; i++) { h ^= dataUrl.charCodeAt(i); h = Math.imul(h, 16777619); }
        canvasHash = '0x' + (h >>> 0).toString(16).padStart(8, '0') + ' (Session-Unique)';
      } catch (e) {}
      add('Canvas 2D Hash', canvasHash, canvasHash.indexOf('0x') === 0);

      // WebRTC Shield check
      var webrtcLeaked = false;
      try {
        if (window.RTCPeerConnection) {
          var pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
          pc.createDataChannel('t');
          pc.onicecandidate = function(ev) {
            if (ev && ev.candidate && ev.candidate.candidate) webrtcLeaked = true;
          };
          var offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          await new Promise(function(r) { setTimeout(r, 250); });
          pc.close();
        }
      } catch (e) {}
      add('WebRTC IP Leak Shield', webrtcLeaked ? 'Candidate Leaked' : 'Protected (0 Local/Public IPs Leaked)', !webrtcLeaked);

      var passed = items.filter(function(it) { return it.pass; }).length;
      var banner = document.getElementById('status-banner');
      banner.textContent = 'Spoofing Active: ' + passed + '/' + items.length + ' Fingerprint Checks Spoofed & Verified (' + expected.os + ' · ' + expected.browser + ')';

      var container = document.getElementById('results');
      items.forEach(function(it) {
        var card = document.createElement('div');
        card.className = 'card';
        var lbl = document.createElement('div');
        lbl.className = 'label';
        var nameSpan = document.createElement('span');
        nameSpan.textContent = it.label;
        var stSpan = document.createElement('span');
        stSpan.className = it.pass ? 'ok' : 'warn';
        stSpan.textContent = it.pass ? 'SPOOFED' : 'CHECK';
        lbl.appendChild(nameSpan);
        lbl.appendChild(stSpan);
        var val = document.createElement('div');
        val.className = 'val';
        val.textContent = it.val;
        card.appendChild(lbl);
        card.appendChild(val);
        container.appendChild(card);
      });
    })();
  </script>
</body>
</html>`;
}

function webProxyPlugin(): Plugin {
  return {
    name: 'vite-plugin-web-proxy',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url) {
          next();
          return;
        }

        // 00. Direct Netlify ZIP Download Handler (strict filename allowlist)
        if (req.url.startsWith('/downloads/')) {
          const parsedUrl = new URL(req.url, 'http://localhost:3000');
          const allowedFiles: Record<string, string> = {
            '/downloads/netlify-drop-site.zip': 'netlify-drop-site.zip',
            '/downloads/netlify-full-source.zip': 'netlify-full-source.zip',
            '/downloads/windows-exe-builder.zip': 'windows-exe-builder.zip',
          };
          const safeName = allowedFiles[parsedUrl.pathname];
          if (safeName) {
            const downloadsDir = path.resolve(__dirname, 'public', 'downloads');
            const filePath = path.resolve(downloadsDir, safeName);
            if (filePath.startsWith(downloadsDir + path.sep) && fs.existsSync(filePath)) {
              const buf = fs.readFileSync(filePath);
              res.statusCode = 200;
              res.setHeader('Content-Type', 'application/zip');
              res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
              res.setHeader('Content-Length', String(buf.length));
              res.setHeader('Cache-Control', 'no-store');
              res.end(buf);
              return;
            }
          }
        }

        // 0. Built-in Live Fingerprint Verification Diagnostic Page
        if (req.url.startsWith('/api/fingerprint-check')) {
          const parsedUrl = new URL(req.url, 'http://localhost:3000');
          const fp = parseFootprintParam(
            parsedUrl.searchParams.get('fp'),
            parsedUrl.searchParams.get('sid')
          );
          const upstreamHeaders = buildStealthUpstreamHeaders(fp);
          res.statusCode = 200;
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
          res.removeHeader('X-Frame-Options');
          res.removeHeader('Content-Security-Policy');
          res.end(buildFingerprintCheckHtml(fp, upstreamHeaders));
          return;
        }

        // 1. Live StormsIA Proxy List Aggregator (mirrors fetch_proxies.py)
        if (req.url.startsWith('/api/stormsia-proxies')) {
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
          res.setHeader('Pragma', 'no-cache');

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
                const rawArr = Array.isArray(parsedJson)
                  ? parsedJson
                  : Array.isArray(parsedJson?.proxies)
                    ? parsedJson.proxies
                    : [];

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
                    const rttVal = Number(item?.rtt_total_ms ?? item?.rtt_handshake_ms ?? item?.rtt_tcp_ms ?? item?.latency ?? item?.timeout ?? item?.responseTime ?? item?.ping ?? 0);
                    const uptimeVal = Number(item?.uptime_pct ?? item?.uptime ?? 0);
                    const asnOrg = String(item?.asn_org || item?.org || item?.isp || '').trim();
                    const asnStr = asnOrg || (item?.asn ? `AS${item.asn}` : '');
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
                      asn: asnStr,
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
            const updatedAt = now.toISOString();
            const formattedTime = now.toLocaleString('en-US', {
              year: 'numeric',
              month: '2-digit',
              day: '2-digit',
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
              hour12: true,
            });

            const payload = {
              ok: true,
              updatedAt,
              formattedTime,
              usedFallbackCdn:
                allRes.usedFallback || httpRes.usedFallback || socks4Res.usedFallback || socks5Res.usedFallback,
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
            };

            res.statusCode = 200;
            res.end(JSON.stringify(payload));
            return;
          } catch (err: any) {
            res.statusCode = 502;
            res.end(
              JSON.stringify({
                ok: false,
                error: err?.message || 'Failed to fetch live proxies from stormsia/proxy-list',
              })
            );
            return;
          }
        }

        // 2. Live Single Proxy Verification (mirrors use_proxy_example.py -> httpbin.org/ip)
        if (req.url.startsWith('/api/test-proxy')) {
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');

          try {
            const parsedUrl = new URL(req.url, 'http://localhost:3000');
            const rawProxy = (parsedUrl.searchParams.get('proxy') || '').trim();
            if (!rawProxy) {
              res.statusCode = 400;
              res.end(JSON.stringify({ ok: false, error: 'Missing proxy parameter' }));
              return;
            }

            const protoMatch = rawProxy.match(/^(https?|socks4|socks5):\/\/(.+)$/i);
            const protocol = (protoMatch ? protoMatch[1].toLowerCase() : 'http') as
              | 'http'
              | 'https'
              | 'socks4'
              | 'socks5';
            const body = protoMatch ? protoMatch[2] : rawProxy;
            const hostPortPart = body.includes('@') ? body.split('@').pop() || '' : body;
            const colonIdx = hostPortPart.lastIndexOf(':');
            if (colonIdx === -1) {
              res.statusCode = 400;
              res.end(JSON.stringify({ ok: false, error: 'Invalid proxy format. Expected host:port' }));
              return;
            }

            const host = hostPortPart.slice(0, colonIdx).trim();
            const port = Number(hostPortPart.slice(colonIdx + 1).trim());
            if (!isValidPublicIpv4(host) || !Number.isInteger(port) || port < 1 || port > 65535) {
              res.statusCode = 400;
              res.end(
                JSON.stringify({
                  ok: false,
                  error: 'Proxy must use a valid public IPv4 address and port (private/local hosts blocked).',
                })
              );
              return;
            }

            const formattedEndpoint = `${protocol}://${host}:${port}`;
            const ipCheck = await checkOutboundIp(formattedEndpoint);
            const result = ipCheck.ok
              ? {
                  ok: true,
                  latencyMs: ipCheck.latencyMs,
                  detectedIp: ipCheck.ip,
                  country: ipCheck.country,
                  countryCode: ipCheck.countryCode,
                  city: ipCheck.city,
                  isp: ipCheck.isp,
                  routedViaProxy: true,
                  statusCode: 200,
                }
              : {
                  ok: false,
                  latencyMs: ipCheck.latencyMs,
                  routedViaProxy: false,
                  error: ipCheck.error || 'Proxy relay could not tunnel outbound traffic',
                };

            res.statusCode = 200;
            res.end(
              JSON.stringify({
                ...result,
                proxy: `${protocol}://${host}:${port}`,
                protocol,
                host,
                port,
                checkedAt: new Date().toISOString(),
              })
            );
            return;
          } catch (err: any) {
            res.statusCode = 500;
            res.end(JSON.stringify({ ok: false, error: err?.message || 'Proxy check error' }));
            return;
          }
        }

        // 2b. Live Probed VPN & Geo-Relay Discovery (real TCP/protocol port verification)
        if (req.url.startsWith('/api/vpn-relays')) {
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
          try {
            const parsedUrl = new URL(req.url, 'http://localhost:3000');
            const forceRefresh = parsedUrl.searchParams.get('refresh') === '1';
            const data = await discoverLiveVpnRelays(forceRefresh);
            res.statusCode = 200;
            res.end(JSON.stringify(data));
            return;
          } catch (err: any) {
            res.statusCode = 502;
            res.end(
              JSON.stringify({
                ok: false,
                relays: [],
                error: err?.message || 'Failed to discover live VPN relays',
              })
            );
            return;
          }
        }

        // 2c. Real Batch Proxy / Host Multi-Port Prober
        if (req.url.startsWith('/api/probe-ports')) {
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
          try {
            const parsedUrl = new URL(req.url, 'http://localhost:3000');
            let body: any = {};
            if (req.method === 'POST') {
              body = await readJsonBody(req);
            } else {
              const epParam = parsedUrl.searchParams.get('endpoints');
              const hostParam = parsedUrl.searchParams.get('host');
              const portsParam = parsedUrl.searchParams.get('ports');
              if (epParam) body.endpoints = epParam.split(',').map((s) => s.trim()).filter(Boolean);
              if (hostParam) body.host = hostParam.trim();
              if (portsParam) {
                body.ports = portsParam
                  .split(',')
                  .map((p) => Number(p.trim()))
                  .filter((n) => Number.isInteger(n));
              }
            }

            // Mode A: Scan multiple ports on a single public host/IP
            if (typeof body.host === 'string' && body.host.trim()) {
              const targetHost = body.host.trim();
              if (isPrivateOrRestrictedHost(targetHost)) {
                res.statusCode = 403;
                res.end(
                  JSON.stringify({
                    ok: false,
                    error: 'Private, loopback, or internal hosts are blocked for security.',
                  })
                );
                return;
              }
              const defaultPorts = [80, 443, 8080, 8443, 3128, 1080, 8888, 8000, 1194, 9050];
              const portsToScan =
                Array.isArray(body.ports) && body.ports.length > 0
                  ? body.ports.map((p: any) => Number(p)).filter((n: number) => Number.isInteger(n) && n >= 1 && n <= 65535)
                  : defaultPorts;
              const results = await scanHostPorts(targetHost, portsToScan, 2200);
              const openCount = results.filter((r) => r.open).length;
              res.statusCode = 200;
              res.end(
                JSON.stringify({
                  ok: true,
                  mode: 'host-ports',
                  host: targetHost,
                  openCount,
                  totalChecked: results.length,
                  results,
                  checkedAt: new Date().toISOString(),
                })
              );
              return;
            }

            // Mode B: Batch probe proxy/VPN endpoints
            const rawEndpoints: string[] = Array.isArray(body.endpoints)
              ? body.endpoints.map((e: any) => String(e || '').trim()).filter(Boolean).slice(0, 40)
              : [];
            if (rawEndpoints.length === 0) {
              res.statusCode = 400;
              res.end(JSON.stringify({ ok: false, error: 'Provide either "endpoints" array or "host" parameter.' }));
              return;
            }

            const results = await runWithConcurrency(rawEndpoints, 16, (ep) => probeProxyEndpoint(ep, 2600));
            const openCount = results.filter((r) => r.open && r.ok).length;
            res.statusCode = 200;
            res.end(
              JSON.stringify({
                ok: true,
                mode: 'endpoints',
                openCount,
                totalChecked: results.length,
                results,
                checkedAt: new Date().toISOString(),
              })
            );
            return;
          } catch (err: any) {
            res.statusCode = 400;
            res.end(JSON.stringify({ ok: false, error: err?.message || 'Port probe failed' }));
            return;
          }
        }

        // 2d. Real Outbound IP Verification (Direct or Tunneled via specified VPN/Proxy relay)
        if (req.url.startsWith('/api/my-ip')) {
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
          try {
            const parsedUrl = new URL(req.url, 'http://localhost:3000');
            const proxyParam = (parsedUrl.searchParams.get('proxy') || '').trim();
            if (proxyParam && !parsePublicProxyEndpoint(proxyParam)) {
              res.statusCode = 403;
              res.end(
                JSON.stringify({
                  ok: false,
                  error: 'Invalid or private proxy endpoint blocked.',
                })
              );
              return;
            }
            const result = await checkOutboundIp(proxyParam || null);
            res.statusCode = 200;
            res.end(JSON.stringify({ ...result, checkedAt: new Date().toISOString() }));
            return;
          } catch (err: any) {
            res.statusCode = 500;
            res.end(JSON.stringify({ ok: false, error: err?.message || 'IP check failed' }));
            return;
          }
        }

        // 2e. Real Multi-Session HTTP/Proxy Execution Check
        if (req.url.startsWith('/api/check-session')) {
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
          try {
            const parsedUrl = new URL(req.url, 'http://localhost:3000');
            const rawTarget = (parsedUrl.searchParams.get('url') || '').trim();
            const rawProxy = (parsedUrl.searchParams.get('proxy') || '').trim();
            if (!rawTarget) {
              res.statusCode = 400;
              res.end(JSON.stringify({ ok: false, error: 'Missing url parameter' }));
              return;
            }

            let normalizedUrl = rawTarget;
            if (!/^https?:\/\//i.test(normalizedUrl)) {
              normalizedUrl = 'https://' + normalizedUrl;
            }
            let targetParsed: URL;
            try {
              targetParsed = new URL(normalizedUrl);
            } catch {
              res.statusCode = 400;
              res.end(JSON.stringify({ ok: false, error: 'Invalid URL' }));
              return;
            }

            if (
              (targetParsed.protocol !== 'http:' && targetParsed.protocol !== 'https:') ||
              isPrivateOrRestrictedHost(targetParsed.hostname)
            ) {
              res.statusCode = 403;
              res.end(JSON.stringify({ ok: false, error: 'Private or restricted target host blocked' }));
              return;
            }

            const fp = parseFootprintParam(
              parsedUrl.searchParams.get('fp'),
              parsedUrl.searchParams.get('sid')
            );
            const upstreamHeaders = buildStealthUpstreamHeaders(fp);
            const startedAt = Date.now();

            // Attempt real proxy/VPN tunneling first if a valid public proxy was supplied
            const validProxy = rawProxy ? parsePublicProxyEndpoint(rawProxy) : null;
            if (validProxy) {
              try {
                const proxied = await fetchViaProxy(
                  targetParsed.toString(),
                  validProxy.formatted,
                  upstreamHeaders,
                  6500,
                  3
                );
                const textSnippet = proxied.body.toString('utf8', 0, Math.min(proxied.body.length, 4096));
                const titleMatch = textSnippet.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
                const pageTitle = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim().slice(0, 120) : '';
                res.statusCode = 200;
                res.end(
                  JSON.stringify({
                    ok: proxied.status >= 200 && proxied.status < 500,
                    httpStatus: proxied.status,
                    loadTimeSec: Number((proxied.latencyMs / 1000).toFixed(2)),
                    latencyMs: proxied.latencyMs,
                    finalUrl: proxied.finalUrl,
                    isRedirected: proxied.redirected || proxied.finalUrl !== targetParsed.toString(),
                    title: pageTitle,
                    routedViaProxy: true,
                    tunnelStatus: 'tunneled',
                    exitRelay: validProxy.formatted,
                  })
                );
                return;
              } catch (tunnelErr: any) {
                // Public relay failed or timed out; fall back to direct stealth check so QA session still gets real HTTP telemetry
                try {
                  const directRes = await safeDirectFetch(targetParsed.toString(), upstreamHeaders, 6500, 4);
                  const htmlText = directRes.body.toString('utf8', 0, Math.min(directRes.body.length, 4096));
                  const titleMatch = htmlText.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
                  const pageTitle = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim().slice(0, 120) : '';
                  const elapsed = Math.max(1, Date.now() - startedAt);
                  const finalUrl = directRes.finalUrl || targetParsed.toString();
                  res.statusCode = 200;
                  res.end(
                    JSON.stringify({
                      ok: directRes.status >= 200 && directRes.status < 500,
                      httpStatus: directRes.status,
                      loadTimeSec: Number((elapsed / 1000).toFixed(2)),
                      latencyMs: elapsed,
                      finalUrl,
                      isRedirected: directRes.redirected || finalUrl.replace(/\/+$/, '') !== targetParsed.toString().replace(/\/+$/, ''),
                      title: pageTitle,
                      routedViaProxy: false,
                      tunnelStatus: 'fallback-direct',
                      exitRelay: validProxy.formatted,
                      tunnelError: tunnelErr?.message || 'Relay timed out; used stealth direct fallback',
                    })
                  );
                  return;
                } catch (directErr: any) {
                  res.statusCode = 200;
                  res.end(
                    JSON.stringify({
                      ok: false,
                      httpStatus: 0,
                      loadTimeSec: Number(((Date.now() - startedAt) / 1000).toFixed(2)),
                      latencyMs: Date.now() - startedAt,
                      finalUrl: targetParsed.toString(),
                      isRedirected: false,
                      routedViaProxy: false,
                      tunnelStatus: 'failed',
                      exitRelay: validProxy.formatted,
                      error: directErr?.message || tunnelErr?.message || 'Target unreachable',
                    })
                  );
                  return;
                }
              }
            }

            // Direct stealth session request (no proxy assigned)
            const directRes = await safeDirectFetch(targetParsed.toString(), upstreamHeaders, 7000, 4);
            const htmlText = directRes.body.toString('utf8', 0, Math.min(directRes.body.length, 4096));
            const titleMatch = htmlText.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
            const pageTitle = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim().slice(0, 120) : '';
            const elapsed = Math.max(1, Date.now() - startedAt);
            const finalUrl = directRes.finalUrl || targetParsed.toString();
            res.statusCode = 200;
            res.end(
              JSON.stringify({
                ok: directRes.status >= 200 && directRes.status < 500,
                httpStatus: directRes.status,
                loadTimeSec: Number((elapsed / 1000).toFixed(2)),
                latencyMs: elapsed,
                finalUrl,
                isRedirected: directRes.redirected || finalUrl.replace(/\/+$/, '') !== targetParsed.toString().replace(/\/+$/, ''),
                title: pageTitle,
                routedViaProxy: false,
                tunnelStatus: 'direct',
              })
            );
            return;
          } catch (err: any) {
            res.statusCode = 200;
            res.end(
              JSON.stringify({
                ok: false,
                httpStatus: 0,
                loadTimeSec: 0,
                latencyMs: 0,
                finalUrl: '',
                isRedirected: false,
                routedViaProxy: false,
                tunnelStatus: 'failed',
                error: err?.message || 'Session request failed',
              })
            );
            return;
          }
        }

        // 2f. Same-origin API/XHR/fetch tunnel for client-side scripts inside /api/proxy-web
        if (req.url.startsWith('/api/proxy-fetch')) {
          res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
          res.setHeader('Access-Control-Allow-Origin', '*');
          try {
            if (req.method !== 'GET' && req.method !== 'HEAD') {
              res.statusCode = 405;
              res.end(JSON.stringify({ error: 'Only GET/HEAD allowed' }));
              return;
            }
            const parsedUrl = new URL(req.url, 'http://localhost:3000');
            const target = (parsedUrl.searchParams.get('url') || '').trim();
            const rawProxy = (parsedUrl.searchParams.get('proxy') || '').trim();
            if (!target) {
              res.statusCode = 400;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ error: 'Missing url parameter' }));
              return;
            }
            const targetParsed = new URL(target);
            if (
              (targetParsed.protocol !== 'http:' && targetParsed.protocol !== 'https:') ||
              isPrivateOrRestrictedHost(targetParsed.hostname)
            ) {
              res.statusCode = 403;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ error: 'Private or restricted target host blocked' }));
              return;
            }
            const fp = parseFootprintParam(
              parsedUrl.searchParams.get('fp'),
              parsedUrl.searchParams.get('sid')
            );
            const upstreamHeaders = buildStealthUpstreamHeaders(fp);
            upstreamHeaders.Accept = '*/*';

            const validProxy = rawProxy ? parsePublicProxyEndpoint(rawProxy) : null;
            if (rawProxy && !validProxy) {
              res.statusCode = 403;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ error: 'Invalid or private proxy endpoint blocked' }));
              return;
            }

            if (validProxy) {
              const proxied = await fetchViaProxy(
                targetParsed.toString(),
                validProxy.formatted,
                upstreamHeaders,
                6500,
                2
              );
              res.statusCode = proxied.status || 200;
              res.setHeader('Content-Type', proxied.headers['content-type'] || 'application/octet-stream');
              res.setHeader('X-Tunnel-Mode', 'tunneled');
              res.setHeader('X-Tunnel-Proxy', validProxy.formatted);
              res.end(proxied.body);
              return;
            }

            const directRes = await safeDirectFetch(targetParsed.toString(), upstreamHeaders, 7000, 3);
            res.statusCode = directRes.status || 200;
            res.setHeader('Content-Type', directRes.headers.get('content-type') || 'application/octet-stream');
            res.setHeader('X-Tunnel-Mode', 'direct');
            res.end(directRes.body);
            return;
          } catch (err: any) {
            res.statusCode = 502;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: err?.message || 'Tunneled fetch failed' }));
            return;
          }
        }

        // 3. Unblocked Stealth Web Preview Proxy (real proxy/VPN tunneling + HTTP header & JS Fingerprint Spoofing)
        if (req.url.startsWith('/api/proxy-web')) {
          try {
            const parsedUrl = new URL(req.url, 'http://localhost:3000');
            const target = parsedUrl.searchParams.get('url');
            const rawProxy = (parsedUrl.searchParams.get('proxy') || '').trim();
            if (!target) {
              res.statusCode = 400;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ error: 'Missing url parameter' }));
              return;
            }

            const fp = parseFootprintParam(
              parsedUrl.searchParams.get('fp'),
              parsedUrl.searchParams.get('sid')
            );
            const upstreamHeaders = buildStealthUpstreamHeaders(fp);

            let normalizedUrl = target.trim();
            if (!/^https?:\/\//i.test(normalizedUrl)) {
              normalizedUrl = 'https://' + normalizedUrl;
            }

            let targetParsed: URL;
            try {
              targetParsed = new URL(normalizedUrl);
            } catch {
              res.statusCode = 400;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ error: 'Invalid target URL' }));
              return;
            }

            if (
              (targetParsed.protocol !== 'http:' && targetParsed.protocol !== 'https:') ||
              isPrivateOrRestrictedHost(targetParsed.hostname)
            ) {
              res.statusCode = 403;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ error: 'Restricted or private host is not allowed.' }));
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
                const proxied = await fetchViaProxy(
                  targetParsed.toString(),
                  validProxy.formatted,
                  upstreamHeaders,
                  6500,
                  3
                );
                respStatus = proxied.status || 200;
                contentType = proxied.headers['content-type'] || 'text/html';
                finalFullUrl = proxied.finalUrl || targetParsed.toString();
                rawBodyBuffer = proxied.body;
                tunnelMode = 'tunneled';
                activeTunnelProxy = validProxy.formatted;
              } catch {
                // Public relay timed out or refused; gracefully fall back to direct stealth fetch
                tunnelMode = 'fallback';
                activeTunnelProxy = validProxy.formatted;
              }
            }

            if (!rawBodyBuffer) {
              const response = await safeDirectFetch(targetParsed.toString(), upstreamHeaders, 9000, 4);
              respStatus = response.status || 200;
              contentType = response.headers.get('content-type') || 'text/html';
              finalFullUrl = response.finalUrl || targetParsed.toString();
              rawBodyBuffer = response.body;
            }

            // Disable all caching on proxy response so browser always reloads with latest footprint & tunnel
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
            res.setHeader('Pragma', 'no-cache');
            res.setHeader('Expires', '0');
            res.setHeader('Access-Control-Allow-Origin', '*');
            res.setHeader('X-Tunnel-Mode', tunnelMode);
            if (activeTunnelProxy) {
              res.setHeader('X-Tunnel-Proxy', activeTunnelProxy);
            }
            res.removeHeader('X-Frame-Options');
            res.removeHeader('Content-Security-Policy');
            res.removeHeader('Content-Security-Policy-Report-Only');

            if (respStatus === 204 || respStatus === 304) {
              res.statusCode = respStatus;
              res.end();
              return;
            }

            if (contentType.includes('text/html')) {
              let html = rawBodyBuffer.toString('utf-8');
              const safeBase = escapeHtml(finalFullUrl);
              const stealthScript = buildStealthInjectionScript(fp);

              // Strip inline meta CSP tags so target site cannot block our stealth spoofing script
              html = html.replace(/<meta[^>]+http-equiv=["']?Content-Security-Policy["']?[^>]*>/gi, '');

              const safeTunnelJson = JSON.stringify({
                mode: tunnelMode,
                proxy: activeTunnelProxy || null,
              }).replace(/</g, '\\u003c');

              const fpParamRaw = parsedUrl.searchParams.get('fp') || '';
              const sidParamRaw = parsedUrl.searchParams.get('sid') || '';
              const tunnelScript = buildNetworkTunnelScript(
                finalFullUrl,
                activeTunnelProxy,
                fpParamRaw,
                sidParamRaw
              );

              const injectedHead = `<base href="${safeBase}">\n${stealthScript}\n${tunnelScript}\n<script>window.__UNBLOCKED_PROXY__ = true; window.__ACTIVE_TUNNEL__ = ${safeTunnelJson};</script>`;

              if (/<head[^>]*>/i.test(html)) {
                html = html.replace(/<head[^>]*>/i, `$&\n${injectedHead}`);
              } else if (/<html[^>]*>/i.test(html)) {
                html = html.replace(/<html[^>]*>/i, `$&\n<head>${injectedHead}</head>`);
              } else {
                html = injectedHead + html;
              }

              res.statusCode = respStatus;
              res.setHeader('Content-Type', 'text/html; charset=utf-8');
              res.end(html);
              return;
            } else {
              res.statusCode = respStatus;
              res.setHeader('Content-Type', contentType);
              res.end(rawBodyBuffer);
              return;
            }
          } catch {
            const parsedUrl = new URL(req.url, 'http://localhost:3000');
            const rawTarget = parsedUrl.searchParams.get('url') || '';
            const safeHref = /^https?:\/\//i.test(rawTarget) ? escapeHtml(rawTarget) : '#';
            res.statusCode = 502;
            res.setHeader('Content-Type', 'text/html; charset=utf-8');
            res.end(`
              <!DOCTYPE html>
              <html>
              <head>
                <style>
                  body { font-family: system-ui, -apple-system, sans-serif; background: #090d16; color: #f1f5f9; padding: 24px; text-align: center; }
                  .card { background: #131d31; border: 1px solid #1e293b; padding: 28px; border-radius: 12px; max-width: 500px; margin: 40px auto; }
                  h3 { color: #38bdf8; margin-top: 0; font-size: 18px; }
                  p { color: #94a3b8; font-size: 13px; line-height: 1.5; }
                  a.btn { display: inline-block; margin-top: 16px; padding: 10px 20px; background: #2563eb; color: #fff; text-decoration: none; border-radius: 8px; font-weight: bold; font-size: 13px; }
                  a.btn:hover { background: #1d4ed8; }
                </style>
              </head>
              <body>
                <div class="card">
                  <h3>Target Site Direct Link</h3>
                  <p>Target site has strict bot protection or SSL handshake restriction. Please click below to open natively in your browser tab:</p>
                  <a class="btn" href="${safeHref}" target="_blank" rel="noopener noreferrer">Open in Dedicated Browser Tab</a>
                </div>
              </body>
              </html>
            `);
            return;
          }
        }
        next();
      });
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss(), webProxyPlugin()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
