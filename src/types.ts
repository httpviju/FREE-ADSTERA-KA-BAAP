export type SessionStatus = 'WAITING' | 'STARTING' | 'RUNNING' | 'LOADED' | 'FAILED' | 'STOPPED';

export interface BrowserFootprint {
  id?: string;
  os: string;
  platform: string;
  browser: string;
  userAgent: string;
  viewport: { width: number; height: number };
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
}

export interface TestConfig {
  name: string;
  type: 'Desktop' | 'Mobile' | 'Tablet';
  viewport: { width: number; height: number };
  userAgent: string;
  locale: string;
  timezone: string;
  isMobile: boolean;
  footprint?: BrowserFootprint;
}

export interface RedirectConfig {
  enabled: boolean;
  waitTime: number; // in seconds to wait for JS/meta redirects
  followPopups: boolean; // follow window.open popups
  customDestination?: string; // optional override destination
}

export interface SessionData {
  id: number;
  name: string;
  status: SessionStatus;
  config: TestConfig;
  footprint?: BrowserFootprint;
  assignedProxy?: string | null;
  previousProxy?: string | null;
  ipChanged?: boolean;
  ipCycle?: number;
  vpnInfo?: {
    country: string;
    countryCode: string;
    flag: string;
    city: string;
    ping: number;
    protocol: string;
  } | null;
  httpStatus: number | null;
  loadTime: number | null;
  finalUrl: string | null;
  isRedirected?: boolean;
  redirectFrom?: string | null;
  redirectHops?: number;
  error: string | null;
  startTime: string | null;
  endTime: string | null;
  duration: number | null;
  screenshot: string | null;
}

export interface ProxyConfig {
  server: string;
  username?: string;
  password?: string;
  multiProxyList?: string;
  mode: 'single' | 'multi';
  autoFetchOnStart?: boolean;
  autoChangeIpOnStart?: boolean;
  ipChangeCycle?: number;
  vpnMode?: boolean;
  vpnCountry?: string; // 'ALL' or country code like 'US', 'DE', etc.
  vpnServerId?: string;
  vpnSameForAll?: boolean; // Lock all sessions to one single shared VPN relay
}

export interface LogEntry {
  id: number;
  time: string;
  sessionId?: number;
  message: string;
  level: 'info' | 'success' | 'warning' | 'error';
}

export interface TestSummary {
  total: number;
  running: number;
  loaded: number;
  failed: number;
  stopped: number;
  waiting: number;
  avgLoadTime: number | null;
  fastestLoad: number | null;
  slowestLoad: number | null;
}
