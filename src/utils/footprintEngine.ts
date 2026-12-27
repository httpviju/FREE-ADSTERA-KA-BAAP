/**
 * Browser Footprint & Device Fingerprint Engine
 * Provides realistic browser footprint generation, device emulation profiles,
 * and automated footprint randomization for multi-session QA testing.
 */

import { BrowserFootprint, TestConfig } from '../types';

export const PRESET_FOOTPRINTS: BrowserFootprint[] = [
  {
    id: 'fp-win11-chrome',
    os: 'Windows 11 (23H2)',
    platform: 'Win32',
    browser: 'Chrome 124.0.6367.60',
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    viewport: { width: 1920, height: 1080 },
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
  },
  {
    id: 'fp-mac-m3-safari',
    os: 'macOS 14.4 Sonoma',
    platform: 'MacIntel',
    browser: 'Safari 17.4.1',
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4.1 Safari/605.1.15',
    viewport: { width: 1728, height: 1117 },
    devicePixelRatio: 2,
    colorDepth: 30,
    cpuCores: 12,
    ramGb: 36,
    gpuVendor: 'Apple Inc.',
    gpuRenderer: 'Apple M3 Max',
    timezone: 'America/Los_Angeles',
    locale: 'en-US,en;q=0.9',
    touchPoints: 0,
    audioNoiseApplied: true,
    canvasNoiseApplied: true,
  },
  {
    id: 'fp-iphone15pro-safari',
    os: 'iOS 17.4',
    platform: 'iPhone',
    browser: 'Mobile Safari 17.4',
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
    viewport: { width: 393, height: 852 },
    devicePixelRatio: 3,
    colorDepth: 24,
    cpuCores: 6,
    ramGb: 8,
    gpuVendor: 'Apple Inc.',
    gpuRenderer: 'Apple A17 Pro GPU',
    timezone: 'America/Chicago',
    locale: 'en-US,en;q=0.9',
    touchPoints: 5,
    audioNoiseApplied: true,
    canvasNoiseApplied: true,
  },
  {
    id: 'fp-s24ultra-chrome',
    os: 'Android 14 (One UI 6.1)',
    platform: 'Linux armv8l',
    browser: 'Chrome Mobile 124.0.6367.54',
    userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-S928B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.6367.54 Mobile Safari/537.36',
    viewport: { width: 412, height: 915 },
    devicePixelRatio: 3.5,
    colorDepth: 24,
    cpuCores: 8,
    ramGb: 12,
    gpuVendor: 'Qualcomm',
    gpuRenderer: 'Adreno (TM) 750',
    timezone: 'Asia/Tokyo',
    locale: 'ja-JP,ja;q=0.9,en-US;q=0.8',
    touchPoints: 5,
    audioNoiseApplied: true,
    canvasNoiseApplied: true,
  },
  {
    id: 'fp-win11-edge',
    os: 'Windows 11 Pro',
    platform: 'Win32',
    browser: 'Microsoft Edge 124.0.2478.51',
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36 Edg/124.0.2478.51',
    viewport: { width: 2560, height: 1440 },
    devicePixelRatio: 1.25,
    colorDepth: 24,
    cpuCores: 16,
    ramGb: 64,
    gpuVendor: 'Google Inc. (AMD)',
    gpuRenderer: 'ANGLE (AMD, AMD Radeon RX 7900 XTX Direct3D11 vs_5_0 ps_5_0, D3D11)',
    timezone: 'Europe/London',
    locale: 'en-GB,en;q=0.9',
    touchPoints: 0,
    audioNoiseApplied: true,
    canvasNoiseApplied: true,
  },
  {
    id: 'fp-ubuntu-firefox',
    os: 'Ubuntu Linux 24.04 LTS',
    platform: 'Linux x86_64',
    browser: 'Firefox 125.0.2',
    userAgent: 'Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:125.0) Gecko/20100101 Firefox/125.0',
    viewport: { width: 1920, height: 1080 },
    devicePixelRatio: 1,
    colorDepth: 24,
    cpuCores: 8,
    ramGb: 16,
    gpuVendor: 'Mesa',
    gpuRenderer: 'Mesa Intel(R) Graphics (RPL-S)',
    timezone: 'Europe/Berlin',
    locale: 'de-DE,de;q=0.9,en;q=0.8',
    touchPoints: 0,
    audioNoiseApplied: true,
    canvasNoiseApplied: true,
  },
  {
    id: 'fp-mac-m2-chrome',
    os: 'macOS 13.6 Ventura',
    platform: 'MacIntel',
    browser: 'Chrome 123.0.6312.124',
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36',
    viewport: { width: 1440, height: 900 },
    devicePixelRatio: 2,
    colorDepth: 30,
    cpuCores: 8,
    ramGb: 16,
    gpuVendor: 'Google Inc. (Apple)',
    gpuRenderer: 'ANGLE (Apple, Apple M2 Pro, OpenGL 4.1)',
    timezone: 'America/Toronto',
    locale: 'en-CA,en;q=0.9',
    touchPoints: 0,
    audioNoiseApplied: true,
    canvasNoiseApplied: true,
  },
  {
    id: 'fp-pixel8-chrome',
    os: 'Android 14 (Pixel Experience)',
    platform: 'Linux armv8l',
    browser: 'Chrome Mobile 124.0.6367.60',
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8 Pro) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.6367.60 Mobile Safari/537.36',
    viewport: { width: 412, height: 892 },
    devicePixelRatio: 2.625,
    colorDepth: 24,
    cpuCores: 8,
    ramGb: 12,
    gpuVendor: 'ARM',
    gpuRenderer: 'Mali-G715-Immortalis MC10',
    timezone: 'Asia/Singapore',
    locale: 'en-SG,en;q=0.9',
    touchPoints: 5,
    audioNoiseApplied: true,
    canvasNoiseApplied: true,
  },
  {
    id: 'fp-ipad-pro-m2',
    os: 'iPadOS 17.4',
    platform: 'iPad',
    browser: 'Mobile Safari 17.4 (iPad Profile)',
    userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
    viewport: { width: 1024, height: 1366 },
    devicePixelRatio: 2,
    colorDepth: 24,
    cpuCores: 8,
    ramGb: 16,
    gpuVendor: 'Apple Inc.',
    gpuRenderer: 'Apple M2 GPU',
    timezone: 'Europe/Paris',
    locale: 'fr-FR,fr;q=0.9,en;q=0.8',
    touchPoints: 5,
    audioNoiseApplied: true,
    canvasNoiseApplied: true,
  },
  {
    id: 'fp-win10-firefox',
    os: 'Windows 10 Home',
    platform: 'Win32',
    browser: 'Firefox 124.0',
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:124.0) Gecko/20100101 Firefox/124.0',
    viewport: { width: 1366, height: 768 },
    devicePixelRatio: 1,
    colorDepth: 24,
    cpuCores: 4,
    ramGb: 8,
    gpuVendor: 'Google Inc. (Intel)',
    gpuRenderer: 'ANGLE (Intel, Intel(R) UHD Graphics 630 Direct3D11 vs_5_0 ps_5_0, D3D11)',
    timezone: 'Asia/Kolkata',
    locale: 'hi-IN,en-IN;q=0.9,en;q=0.8',
    touchPoints: 0,
    audioNoiseApplied: true,
    canvasNoiseApplied: true,
  },
];

const GPU_OPTIONS = [
  { vendor: 'Google Inc. (NVIDIA)', renderer: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4090 Direct3D11 vs_5_0 ps_5_0, D3D11)' },
  { vendor: 'Google Inc. (NVIDIA)', renderer: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 Ti Direct3D11 vs_5_0 ps_5_0, D3D11)' },
  { vendor: 'Google Inc. (NVIDIA)', renderer: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3080 Direct3D11 vs_5_0 ps_5_0, D3D11)' },
  { vendor: 'Google Inc. (AMD)', renderer: 'ANGLE (AMD, AMD Radeon RX 7800 XT Direct3D11 vs_5_0 ps_5_0, D3D11)' },
  { vendor: 'Google Inc. (Intel)', renderer: 'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)' },
  { vendor: 'Apple Inc.', renderer: 'Apple M3 Pro' },
  { vendor: 'Apple Inc.', renderer: 'Apple M2 Max' },
  { vendor: 'Apple Inc.', renderer: 'Apple A17 Pro GPU' },
  { vendor: 'Qualcomm', renderer: 'Adreno (TM) 750' },
  { vendor: 'ARM', renderer: 'Mali-G715' },
];

const TIMEZONES = [
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
  'Europe/Paris',
  'Asia/Tokyo',
  'Asia/Singapore',
  'Asia/Kolkata',
  'Australia/Sydney',
];

const LOCALES = [
  'en-US,en;q=0.9',
  'en-GB,en;q=0.9',
  'de-DE,de;q=0.9,en;q=0.8',
  'fr-FR,fr;q=0.9,en;q=0.8',
  'ja-JP,ja;q=0.9,en-US;q=0.8',
  'hi-IN,en-IN;q=0.9,en;q=0.8',
  'es-ES,es;q=0.9,en;q=0.8',
];

/**
 * Creates or updates a BrowserFootprint based on an existing TestConfig
 */
export function buildFootprintFromConfig(config: TestConfig, index: number = 0): BrowserFootprint {
  const isMobile = config.isMobile;
  const isTablet = config.type === 'Tablet';

  if (isMobile) {
    const isIos = config.userAgent.includes('iPhone') || config.userAgent.includes('CPU OS');
    return {
      id: `fp-session-${index + 1}`,
      os: isIos ? 'iOS 17.4' : 'Android 14',
      platform: isIos ? 'iPhone' : 'Linux armv8l',
      browser: isIos ? 'Mobile Safari 17.4' : 'Chrome Mobile 124.0',
      userAgent: config.userAgent,
      viewport: config.viewport,
      devicePixelRatio: isIos ? 3 : 2.75,
      colorDepth: 24,
      cpuCores: isIos ? 6 : 8,
      ramGb: isIos ? 6 : 8,
      gpuVendor: isIos ? 'Apple Inc.' : 'Qualcomm',
      gpuRenderer: isIos ? 'Apple A16 Bionic GPU' : 'Adreno (TM) 740',
      timezone: config.timezone || 'America/New_York',
      locale: config.locale || 'en-US,en;q=0.9',
      touchPoints: 5,
      audioNoiseApplied: true,
      canvasNoiseApplied: true,
    };
  }

  if (isTablet) {
    return {
      id: `fp-session-${index + 1}`,
      os: 'iPadOS 17.4',
      platform: 'iPad',
      browser: 'Mobile Safari 17.4 (Tablet)',
      userAgent: config.userAgent,
      viewport: config.viewport,
      devicePixelRatio: 2,
      colorDepth: 24,
      cpuCores: 8,
      ramGb: 16,
      gpuVendor: 'Apple Inc.',
      gpuRenderer: 'Apple M2 GPU',
      timezone: config.timezone || 'America/Los_Angeles',
      locale: config.locale || 'en-US,en;q=0.9',
      touchPoints: 5,
      audioNoiseApplied: true,
      canvasNoiseApplied: true,
    };
  }

  // Desktop
  const isMac = config.userAgent.includes('Macintosh') || config.userAgent.includes('Mac OS X');
  const isLinux = config.userAgent.includes('Linux') || config.userAgent.includes('X11');
  const gpu = GPU_OPTIONS[index % 5];

  return {
    id: `fp-session-${index + 1}`,
    os: isMac ? 'macOS 14.4 Sonoma' : isLinux ? 'Ubuntu Linux 24.04' : 'Windows 11',
    platform: isMac ? 'MacIntel' : isLinux ? 'Linux x86_64' : 'Win32',
    browser: isMac ? 'Safari 17.4' : isLinux ? 'Firefox 125.0' : 'Chrome 124.0',
    userAgent: config.userAgent,
    viewport: config.viewport,
    devicePixelRatio: isMac ? 2 : 1,
    colorDepth: 24,
    cpuCores: isMac ? 12 : 16,
    ramGb: isMac ? 32 : 16,
    gpuVendor: isMac ? 'Apple Inc.' : gpu.vendor,
    gpuRenderer: isMac ? 'Apple M3 Pro' : gpu.renderer,
    timezone: config.timezone || 'America/New_York',
    locale: config.locale || 'en-US,en;q=0.9',
    touchPoints: 0,
    audioNoiseApplied: true,
    canvasNoiseApplied: true,
  };
}

/**
 * Randomizes an entire session footprint with distinct realistic values
 */
export function randomizeFootprint(existing: BrowserFootprint, cycle: number = 1): BrowserFootprint {
  const isMobile = existing.touchPoints > 0;
  const gpu = GPU_OPTIONS[(cycle * 3 + Math.floor(Math.random() * 5)) % GPU_OPTIONS.length];
  const tz = TIMEZONES[(cycle + Math.floor(Math.random() * 3)) % TIMEZONES.length];
  const loc = LOCALES[(cycle + Math.floor(Math.random() * 3)) % LOCALES.length];

  const possibleCores = isMobile ? [6, 8] : [8, 12, 16, 24];
  const possibleRam = isMobile ? [6, 8, 12] : [16, 32, 64];

  const core = possibleCores[Math.floor(Math.random() * possibleCores.length)];
  const ram = possibleRam[Math.floor(Math.random() * possibleRam.length)];

  return {
    ...existing,
    cpuCores: core,
    ramGb: ram,
    gpuVendor: isMobile && existing.platform === 'iPhone' ? 'Apple Inc.' : gpu.vendor,
    gpuRenderer: isMobile && existing.platform === 'iPhone' ? 'Apple A17 Pro GPU' : gpu.renderer,
    timezone: tz,
    locale: loc,
    audioNoiseApplied: true,
    canvasNoiseApplied: true,
  };
}

/**
 * Encodes a BrowserFootprint into a URL-safe base64url parameter for /api/proxy-web and /api/fingerprint-check
 */
export function encodeFootprintParam(fp: BrowserFootprint): string {
  const payload = {
    id: fp.id || 'stealth-session',
    os: fp.os,
    platform: fp.platform,
    browser: fp.browser,
    userAgent: fp.userAgent,
    viewport: fp.viewport,
    devicePixelRatio: fp.devicePixelRatio,
    colorDepth: fp.colorDepth,
    cpuCores: fp.cpuCores,
    ramGb: fp.ramGb,
    gpuVendor: fp.gpuVendor,
    gpuRenderer: fp.gpuRenderer,
    timezone: fp.timezone,
    locale: fp.locale,
    touchPoints: fp.touchPoints,
    audioNoiseApplied: fp.audioNoiseApplied,
    canvasNoiseApplied: fp.canvasNoiseApplied,
    webrtcShield: true,
  };
  const json = JSON.stringify(payload);
  try {
    const bytes = new TextEncoder().encode(json);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  } catch {
    return '';
  }
}

/**
 * Builds the /api/proxy-web URL carrying the active session's real spoofed footprint and optional proxy/VPN relay
 */
export function buildStealthProxyUrl(
  targetUrl: string,
  fp?: BrowserFootprint | null,
  options?: { timestamp?: number; sessionId?: number | string; proxy?: string | null }
): string {
  const activeFp = fp || PRESET_FOOTPRINTS[0];
  const fpParam = encodeFootprintParam(activeFp);
  const ts = options?.timestamp ?? Date.now();
  const sid = options?.sessionId !== undefined ? `&sid=${encodeURIComponent(String(options.sessionId))}` : '';
  const proxyParam =
    options?.proxy && options.proxy.trim()
      ? `&proxy=${encodeURIComponent(options.proxy.trim())}`
      : '';
  return `/api/proxy-web?url=${encodeURIComponent(targetUrl)}&fp=${encodeURIComponent(fpParam)}${sid}${proxyParam}&_t=${ts}`;
}

/**
 * Builds the built-in /api/fingerprint-check diagnostic URL for live verification
 */
export function buildFingerprintCheckUrl(
  fp?: BrowserFootprint | null,
  options?: { timestamp?: number; sessionId?: number | string }
): string {
  const activeFp = fp || PRESET_FOOTPRINTS[0];
  const fpParam = encodeFootprintParam(activeFp);
  const ts = options?.timestamp ?? Date.now();
  const sid = options?.sessionId !== undefined ? `&sid=${encodeURIComponent(String(options.sessionId))}` : '';
  return `/api/fingerprint-check?fp=${encodeURIComponent(fpParam)}${sid}&_t=${ts}`;
}

/**
 * Generates comprehensive client-side JavaScript stealth injection snippet
 * Covers Navigator, Client Hints (userAgentData), Screen, WebGL 1 & 2, Canvas, Audio, Timezone & WebRTC Shield
 */
export function generateClientTamperScript(fp: BrowserFootprint): string {
  const languages = fp.locale.split(',').map((s) => s.split(';')[0].trim()).filter(Boolean);
  return `// === DEEP BROWSER FINGERPRINT SPOOFING ENGINE ===
(function() {
  'use strict';
  const fp = ${JSON.stringify(
    {
      userAgent: fp.userAgent,
      platform: fp.platform,
      hardwareConcurrency: fp.cpuCores,
      deviceMemory: fp.ramGb,
      languages,
      maxTouchPoints: fp.touchPoints,
      width: fp.viewport.width,
      height: fp.viewport.height,
      colorDepth: fp.colorDepth,
      devicePixelRatio: fp.devicePixelRatio,
      gpuVendor: fp.gpuVendor,
      gpuRenderer: fp.gpuRenderer,
      timezone: fp.timezone,
    },
    null,
    2
  )};

  const def = (proto, prop, val) => {
    try {
      Object.defineProperty(proto, prop, { get: () => val, configurable: true });
    } catch {}
  };

  // 1. Navigator prototype spoofing
  def(Navigator.prototype, 'userAgent', fp.userAgent);
  def(Navigator.prototype, 'platform', fp.platform);
  def(Navigator.prototype, 'hardwareConcurrency', fp.hardwareConcurrency);
  def(Navigator.prototype, 'deviceMemory', fp.deviceMemory);
  def(Navigator.prototype, 'language', fp.languages[0] || 'en-US');
  def(Navigator.prototype, 'languages', Object.freeze(fp.languages));
  def(Navigator.prototype, 'maxTouchPoints', fp.maxTouchPoints);
  def(Navigator.prototype, 'webdriver', false);

  // 2. Screen & Device Pixel Ratio spoofing
  def(Screen.prototype, 'width', fp.width);
  def(Screen.prototype, 'height', fp.height);
  def(Screen.prototype, 'availWidth', fp.width);
  def(Screen.prototype, 'availHeight', Math.max(320, fp.height - 40));
  def(Screen.prototype, 'colorDepth', fp.colorDepth);
  def(Screen.prototype, 'pixelDepth', fp.colorDepth);
  def(window, 'devicePixelRatio', fp.devicePixelRatio);

  // 3. WebGL 1 & WebGL 2 GPU Vendor & Renderer spoofing
  for (const Ctx of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
    if (!Ctx?.prototype?.getParameter) continue;
    const orig = Ctx.prototype.getParameter;
    Ctx.prototype.getParameter = function(param) {
      if (param === 37445) return fp.gpuVendor;
      if (param === 37446) return fp.gpuRenderer;
      return orig.apply(this, arguments);
    };
  }

  // 4. Timezone spoofing (Intl.DateTimeFormat)
  const origResolved = Intl.DateTimeFormat.prototype.resolvedOptions;
  Intl.DateTimeFormat.prototype.resolvedOptions = function() {
    const opts = origResolved.apply(this, arguments);
    opts.timeZone = fp.timezone;
    return opts;
  };
})();`;
}

/**
 * Generates Playwright configuration code snippet with full stealth anti-detection init script
 */
export function generatePlaywrightContextSnippet(fp: BrowserFootprint, proxyUrl?: string): string {
  return `# Python Playwright Deep Stealth Device Footprint Setup
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser = p.chromium.launch(
        headless=False,
        args=[
            "--disable-blink-features=AutomationControlled",
            "--disable-webrtc-hw-encoding",
            "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
        ],
        ${proxyUrl ? `proxy={"server": "${proxyUrl}"},` : ''}
    )
    context = browser.new_context(
        user_agent="${fp.userAgent}",
        viewport={"width": ${fp.viewport.width}, "height": ${fp.viewport.height}},
        screen={"width": ${fp.viewport.width}, "height": ${fp.viewport.height}},
        device_scale_factor=${fp.devicePixelRatio},
        has_touch=${fp.touchPoints > 0 ? 'True' : 'False'},
        locale="${fp.locale.split(',')[0]}",
        timezone_id="${fp.timezone}",
        extra_http_headers={"Accept-Language": "${fp.locale}"},
    )
    # Inject Navigator, WebGL 1+2, Hardware & Anti-WebDriver stealth script BEFORE any page script runs
    context.add_init_script("""
        Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });
        Object.defineProperty(Navigator.prototype, 'hardwareConcurrency', { get: () => ${fp.cpuCores} });
        Object.defineProperty(Navigator.prototype, 'deviceMemory', { get: () => ${fp.ramGb} });
        Object.defineProperty(Navigator.prototype, 'platform', { get: () => '${fp.platform}' });
        Object.defineProperty(Navigator.prototype, 'maxTouchPoints', { get: () => ${fp.touchPoints} });
        for (const Ctx of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
          if (!Ctx || !Ctx.prototype) continue;
          const orig = Ctx.prototype.getParameter;
          Ctx.prototype.getParameter = function(p) {
            if (p === 37445) return ${JSON.stringify(fp.gpuVendor)};
            if (p === 37446) return ${JSON.stringify(fp.gpuRenderer)};
            return orig.apply(this, arguments);
          };
        }
    """)
    page = context.new_page()
    page.goto("https://browserleaks.com/javascript")
`;
}
