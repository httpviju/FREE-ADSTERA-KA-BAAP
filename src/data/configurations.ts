import { TestConfig } from '../types';

export const MAX_SESSIONS = 100;

const BASE_CONFIGURATIONS: TestConfig[] = [
  {
    name: 'Chrome Desktop 1080p (1920x1080)',
    type: 'Desktop',
    viewport: { width: 1920, height: 1080 },
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/122.0 Safari/537.36',
    locale: 'en-US',
    timezone: 'America/New_York',
    isMobile: false,
  },
  {
    name: 'Chrome Desktop Widescreen (1440x900)',
    type: 'Desktop',
    viewport: { width: 1440, height: 900 },
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/122.0 Safari/537.36',
    locale: 'en-US',
    timezone: 'America/Los_Angeles',
    isMobile: false,
  },
  {
    name: 'Chrome Desktop Compact (1366x768)',
    type: 'Desktop',
    viewport: { width: 1366, height: 768 },
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/121.0 Safari/537.36',
    locale: 'en-GB',
    timezone: 'Europe/London',
    isMobile: false,
  },
  {
    name: 'Chrome Desktop 4K/2K (2560x1440)',
    type: 'Desktop',
    viewport: { width: 2560, height: 1440 },
    userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/122.0 Safari/537.36',
    locale: 'de-DE',
    timezone: 'Europe/Berlin',
    isMobile: false,
  },
  {
    name: 'Chrome Desktop Standard (1280x800)',
    type: 'Desktop',
    viewport: { width: 1280, height: 800 },
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0 Safari/537.36',
    locale: 'fr-FR',
    timezone: 'Europe/Paris',
    isMobile: false,
  },
  {
    name: 'Mobile Chrome - Pixel Emulation (412x915)',
    type: 'Mobile',
    viewport: { width: 412, height: 915 },
    userAgent: 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 Chrome/122.0 Mobile Safari/537.36',
    locale: 'en-US',
    timezone: 'America/Chicago',
    isMobile: true,
  },
  {
    name: 'Mobile Safari - iPhone Profile (390x844)',
    type: 'Mobile',
    viewport: { width: 390, height: 844 },
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_3 like Mac OS X) AppleWebKit/605.1.15 Version/17.2 Mobile/15E148 Safari/604.1',
    locale: 'en-US',
    timezone: 'America/New_York',
    isMobile: true,
  },
  {
    name: 'Mobile Android - Galaxy Profile (360x800)',
    type: 'Mobile',
    viewport: { width: 360, height: 800 },
    userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 Chrome/122.0 Mobile Safari/537.36',
    locale: 'en-IN',
    timezone: 'Asia/Kolkata',
    isMobile: true,
  },
  {
    name: 'Mobile Compact Viewport (375x667)',
    type: 'Mobile',
    viewport: { width: 375, height: 667 },
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 Version/16.6 Mobile Safari/604.1',
    locale: 'en-US',
    timezone: 'America/Denver',
    isMobile: true,
  },
  {
    name: 'Mobile Modern Android (393x873)',
    type: 'Mobile',
    viewport: { width: 393, height: 873 },
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/122.0 Mobile Safari/537.36',
    locale: 'ja-JP',
    timezone: 'Asia/Tokyo',
    isMobile: true,
  },
  {
    name: 'Tablet Profile - iPad Viewport (820x1180)',
    type: 'Tablet',
    viewport: { width: 820, height: 1180 },
    userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_3 like Mac OS X) AppleWebKit/605.1.15 Version/17.2 Mobile Safari/604.1',
    locale: 'en-US',
    timezone: 'America/New_York',
    isMobile: true,
  },
  {
    name: 'Tablet Android Profile (800x1280)',
    type: 'Tablet',
    viewport: { width: 800, height: 1280 },
    userAgent: 'Mozilla/5.0 (Linux; Android 12; SM-X800) AppleWebKit/537.36 Chrome/121.0 Safari/537.36',
    locale: 'en-GB',
    timezone: 'Europe/London',
    isMobile: true,
  },
  {
    name: 'Tablet Landscape Viewport (1180x820)',
    type: 'Tablet',
    viewport: { width: 1180, height: 820 },
    userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_2 like Mac OS X) AppleWebKit/605.1.15 Version/17.2 Mobile Safari/604.1',
    locale: 'en-US',
    timezone: 'America/Phoenix',
    isMobile: true,
  },
  {
    name: 'Mobile Landscape Profile (844x390)',
    type: 'Mobile',
    viewport: { width: 844, height: 390 },
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile Safari/604.1',
    locale: 'es-ES',
    timezone: 'Europe/Madrid',
    isMobile: true,
  },
  {
    name: 'Desktop Legacy 4:3 (1024x768)',
    type: 'Desktop',
    viewport: { width: 1024, height: 768 },
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/119.0 Safari/537.36',
    locale: 'en-US',
    timezone: 'UTC',
    isMobile: false,
  },
  {
    name: 'Desktop High-DPI Retina (1920x1080 @2x)',
    type: 'Desktop',
    viewport: { width: 1920, height: 1080 },
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/123.0 Safari/537.36',
    locale: 'en-CA',
    timezone: 'America/Toronto',
    isMobile: false,
  },
  {
    name: 'Multilingual APAC Profile (1920x1080)',
    type: 'Desktop',
    viewport: { width: 1920, height: 1080 },
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/122.0 Safari/537.36',
    locale: 'zh-CN',
    timezone: 'Asia/Shanghai',
    isMobile: false,
  },
  {
    name: 'Multilingual EU Profile (1440x900)',
    type: 'Desktop',
    viewport: { width: 1440, height: 900 },
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/122.0 Safari/537.36',
    locale: 'it-IT',
    timezone: 'Europe/Rome',
    isMobile: false,
  },
  {
    name: 'Mobile South Asia Profile (384x832)',
    type: 'Mobile',
    viewport: { width: 384, height: 832 },
    userAgent: 'Mozilla/5.0 (Linux; Android 14; 2201117TI) AppleWebKit/537.36 Chrome/122.0 Mobile Safari/537.36',
    locale: 'hi-IN',
    timezone: 'Asia/Kolkata',
    isMobile: true,
  },
  {
    name: 'Desktop Ultrawide Profile (3440x1440)',
    type: 'Desktop',
    viewport: { width: 3440, height: 1440 },
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:123.0) AppleWebKit/537.36 Chrome/122.0 Safari/537.36',
    locale: 'en-US',
    timezone: 'UTC',
    isMobile: false,
  },
];

const REGIONAL_VARIANTS: Array<{ locale: string; timezone: string; chromeVer: number }> = [
  { locale: 'en-US', timezone: 'America/New_York', chromeVer: 124 },
  { locale: 'en-GB', timezone: 'Europe/London', chromeVer: 125 },
  { locale: 'de-DE', timezone: 'Europe/Berlin', chromeVer: 126 },
  { locale: 'en-IN', timezone: 'Asia/Kolkata', chromeVer: 127 },
  { locale: 'ja-JP', timezone: 'Asia/Tokyo', chromeVer: 128 },
  { locale: 'fr-FR', timezone: 'Europe/Paris', chromeVer: 129 },
  { locale: 'en-AU', timezone: 'Australia/Sydney', chromeVer: 130 },
  { locale: 'en-CA', timezone: 'America/Toronto', chromeVer: 131 },
  { locale: 'nl-NL', timezone: 'Europe/Amsterdam', chromeVer: 132 },
  { locale: 'en-SG', timezone: 'Asia/Singapore', chromeVer: 133 },
];

function buildConfigurations(total: number): TestConfig[] {
  const result: TestConfig[] = [];
  for (let i = 0; i < total; i++) {
    const base = BASE_CONFIGURATIONS[i % BASE_CONFIGURATIONS.length];
    const wave = Math.floor(i / BASE_CONFIGURATIONS.length);
    if (wave === 0) {
      result.push(base);
    } else {
      const variant = REGIONAL_VARIANTS[(i + wave * 3) % REGIONAL_VARIANTS.length];
      const ua = base.userAgent.replace(/Chrome\/\d+\.0/, `Chrome/${variant.chromeVer}.0`);
      result.push({
        ...base,
        name: `${base.name} #${wave + 1}`,
        userAgent: ua,
        locale: variant.locale,
        timezone: variant.timezone,
      });
    }
  }
  return result;
}

export const TEST_CONFIGURATIONS: TestConfig[] = buildConfigurations(MAX_SESSIONS);
