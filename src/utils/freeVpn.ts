/**
 * Live Free VPN & Open Public Relay Network Utility
 * Connects to /api/vpn-relays, /api/probe-ports, and /api/my-ip for real TCP/protocol
 * port verification, live latency measurement, and real tunneled outbound IP verification.
 */

export interface FreeVpnServer {
  id: string;
  name: string;
  country: string;
  countryCode: string;
  flag: string;
  city: string;
  endpoint: string; // e.g., 'http://x.x.x.x:8080' or 'socks5://x.x.x.x:1080'
  ip: string;
  port: number;
  protocol: 'HTTP' | 'HTTPS' | 'SOCKS5';
  pingMs: number;
  speed: string;
  uptime: string;
  anonymity: 'Elite' | 'High';
  features: string[];
  asn?: string;
  portOpen?: boolean;
  verifiedAt?: string;
  exitIp?: string;
  verifiedTunnel?: boolean;
  supportsHttps?: boolean;
}

export interface PortProbeItem {
  endpoint: string;
  host: string;
  port: number;
  protocol: string;
  open: boolean;
  ok: boolean;
  latencyMs: number;
  service?: string;
  detectedIp?: string;
  error?: string;
}

export interface LiveOutboundIpResult {
  ok: boolean;
  ip: string;
  country: string;
  countryCode: string;
  flag: string;
  city: string;
  isp: string;
  asn: string;
  latencyMs: number;
  routedViaProxy: boolean;
  proxyEndpoint?: string;
  error?: string;
  checkedAt?: string;
}

// Initial seed list used only until live /api/vpn-relays probe completes
export const FREE_VPN_SERVERS: FreeVpnServer[] = [
  {
    id: 'seed-us-1',
    name: 'United States - Edge Relay (Pending Live Probe)',
    country: 'United States',
    countryCode: 'US',
    flag: '🇺🇸',
    city: 'New York',
    endpoint: 'http://198.23.239.134:6540',
    ip: '198.23.239.134',
    port: 6540,
    protocol: 'HTTP',
    pingMs: 0,
    speed: 'Checking...',
    uptime: '99.5%',
    anonymity: 'High',
    features: ['Syncing Live Relays...'],
    portOpen: undefined,
  },
];

// Live verified relays populated from /api/vpn-relays
let liveVpnRelaysStore: FreeVpnServer[] = [];

export function setLiveVpnRelaysStore(relays: FreeVpnServer[]): void {
  if (Array.isArray(relays) && relays.length > 0) {
    liveVpnRelaysStore = relays;
  }
}

export function getActiveVpnServers(): FreeVpnServer[] {
  return liveVpnRelaysStore.length > 0 ? liveVpnRelaysStore : FREE_VPN_SERVERS;
}

/**
 * Fetches live, server-probed VPN & Proxy relays from /api/vpn-relays
 */
export async function fetchLiveVpnRelays(forceRefresh = false): Promise<{
  relays: FreeVpnServer[];
  totalProbed: number;
  verifiedAt: string;
  cached: boolean;
}> {
  const url = `/api/vpn-relays${forceRefresh ? '?refresh=1' : ''}${forceRefresh ? '&' : '?'}_t=${Date.now()}`;
  const res = await fetch(url, { cache: 'no-store' });
  const data = await res.json();
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || `HTTP ${res.status} loading live VPN relays`);
  }
  const relays: FreeVpnServer[] = Array.isArray(data.relays) ? data.relays : [];
  if (relays.length > 0) {
    setLiveVpnRelaysStore(relays);
  }
  return {
    relays,
    totalProbed: Number(data.totalProbed || relays.length),
    verifiedAt: String(data.verifiedAt || new Date().toISOString()),
    cached: Boolean(data.cached),
  };
}

/**
 * Runs real concurrent TCP + protocol port probes via /api/probe-ports
 */
export async function probeEndpointsBatch(endpoints: string[]): Promise<{
  openCount: number;
  totalChecked: number;
  results: PortProbeItem[];
}> {
  const res = await fetch('/api/probe-ports', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ endpoints: endpoints.slice(0, 40) }),
    cache: 'no-store',
  });
  const data = await res.json();
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || `Port probe failed (HTTP ${res.status})`);
  }
  return {
    openCount: Number(data.openCount || 0),
    totalChecked: Number(data.totalChecked || 0),
    results: Array.isArray(data.results) ? data.results : [],
  };
}

/**
 * Runs a real multi-port TCP scan on a public host/IP via /api/probe-ports
 */
export async function scanHostPortsLive(
  host: string,
  ports?: number[]
): Promise<{
  host: string;
  openCount: number;
  totalChecked: number;
  results: PortProbeItem[];
}> {
  const res = await fetch('/api/probe-ports', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ host: host.trim(), ports }),
    cache: 'no-store',
  });
  const data = await res.json();
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || `Host port scan failed (HTTP ${res.status})`);
  }
  return {
    host: String(data.host || host),
    openCount: Number(data.openCount || 0),
    totalChecked: Number(data.totalChecked || 0),
    results: Array.isArray(data.results) ? data.results : [],
  };
}

/**
 * Verifies real outbound IP either directly or tunneled through a specific VPN/proxy endpoint
 */
export async function checkLiveOutboundIp(proxyEndpoint?: string | null): Promise<LiveOutboundIpResult> {
  const qp = proxyEndpoint && proxyEndpoint.trim()
    ? `?proxy=${encodeURIComponent(proxyEndpoint.trim())}&_t=${Date.now()}`
    : `?_t=${Date.now()}`;
  const res = await fetch(`/api/my-ip${qp}`, { cache: 'no-store' });
  const data = await res.json();
  if (!res.ok) {
    return {
      ok: false,
      ip: '',
      country: '',
      countryCode: '',
      flag: '🌐',
      city: '',
      isp: '',
      asn: '',
      latencyMs: 0,
      routedViaProxy: false,
      proxyEndpoint: proxyEndpoint || undefined,
      error: data?.error || `HTTP ${res.status}`,
    };
  }
  return data as LiveOutboundIpResult;
}

/**
 * Returns available VPN countries with flags and server counts from the live pool
 */
export function getAvailableVpnCountries(
  customPool?: FreeVpnServer[]
): { code: string; name: string; flag: string; count: number }[] {
  const pool = customPool && customPool.length > 0 ? customPool : getActiveVpnServers();
  const map = new Map<string, { code: string; name: string; flag: string; count: number }>();

  for (const s of pool) {
    if (!map.has(s.countryCode)) {
      map.set(s.countryCode, {
        code: s.countryCode,
        name: s.country,
        flag: s.flag,
        count: 1,
      });
    } else {
      map.get(s.countryCode)!.count += 1;
    }
  }

  return Array.from(map.values()).sort((a, b) => b.count - a.count);
}

/**
 * Filters VPN servers by country or returns all
 */
export function getVpnServersByCountry(
  countryCode: string = 'ALL',
  customPool?: FreeVpnServer[]
): FreeVpnServer[] {
  const pool = customPool && customPool.length > 0 ? customPool : getActiveVpnServers();
  if (!countryCode || countryCode === 'ALL') {
    return pool;
  }
  return pool.filter((s) => s.countryCode === countryCode);
}

/**
 * Picks ONE single verified VPN relay to be shared identically across all sessions.
 */
export function getSharedVpnServer(
  countryCode: string = 'ALL',
  vpnServerId?: string,
  rotationOffset: number = 0,
  customPool?: FreeVpnServer[]
): FreeVpnServer {
  const pool = customPool && customPool.length > 0 ? customPool : getActiveVpnServers();
  if (vpnServerId) {
    const exact = pool.find((s) => s.id === vpnServerId);
    if (exact) return exact;
  }
  const list = getVpnServersByCountry(countryCode, pool);
  if (list.length === 0) {
    return pool[0] || FREE_VPN_SERVERS[0];
  }
  const index = Math.abs(rotationOffset % list.length);
  return list[index];
}

/**
 * Maps a specific session index (0-based) to an assigned live VPN Relay node, with optional rotationOffset
 */
export function getVpnForSession(
  sessionIndex: number,
  countryCode: string = 'ALL',
  rotationOffset: number = 0,
  customPool?: FreeVpnServer[]
): FreeVpnServer {
  const pool = customPool && customPool.length > 0 ? customPool : getActiveVpnServers();
  const list = getVpnServersByCountry(countryCode, pool);
  if (list.length === 0) {
    return pool[0] || FREE_VPN_SERVERS[0];
  }
  const index = Math.abs((sessionIndex + rotationOffset) % list.length);
  return list[index];
}

/**
 * Generates an OpenVPN (.ovpn) compatible profile configuration string for a given server
 */
export function generateOpenVpnProfile(server: FreeVpnServer): string {
  return `# ==============================================================================
# OpenVPN Client Configuration - Live Verified VPN Relay Node
# Server: ${server.name} (${server.country} ${server.flag})
# City: ${server.city} | IP: ${server.ip} | Port: ${server.port} | Protocol: ${server.protocol}
# Measured RTT: ${server.pingMs}ms | Anonymity: ${server.anonymity}
# ==============================================================================
client
dev tun
proto tcp
remote ${server.ip} ${server.port}
resolv-retry infinite
nobind
persist-key
persist-tun
remote-cert-tls server
cipher AES-256-GCM
auth SHA256
key-direction 1
verb 3
mute 20
redirect-gateway def1
dhcp-option DNS 1.1.1.1
dhcp-option DNS 8.8.8.8
`;
}
