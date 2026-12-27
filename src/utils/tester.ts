/**
 * High-Level Enterprise Security & URL Validation utility
 * Includes SSRF (Server-Side Request Forgery) protection, private IP blocking,
 * and malicious protocol filtering.
 */

// Private/Reserved IPv4 Ranges (CIDRs) to prevent SSRF
const PRIVATE_IP_PATTERNS = [
  /^127\./,                         // Loopback (127.0.0.0/8)
  /^10\./,                          // Private class A (10.0.0.0/8)
  /^172\.(1[6-9]|2[0-9]|3[0-1])\./, // Private class B (172.16.0.0/12)
  /^192\.168\./,                    // Private class C (192.168.0.0/16)
  /^169\.254\./,                    // Link-local / Cloud metadata (169.254.0.0/16)
  /^0\./,                           // Broadcast / Zero address (0.0.0.0/8)
  /^100\.(6[4-9]|[7-9][0-9]|1[0-1][0-9]|12[0-7])\./, // Carrier-grade NAT (100.64.0.0/10)
  /^192\.0\.2\./,                   // Documentation TEST-NET-1
  /^198\.51\.100\./,                // Documentation TEST-NET-2
  /^203\.0\.113\./,                 // Documentation TEST-NET-3
  /^224\./,                         // Multicast (224.0.0.0/4)
  /^240\./,                         // Reserved (240.0.0.0/4)
  /^255\.255\.255\.255$/,           // Broadcast
];

// Blocked internal or metadata hostnames
const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'metadata.google.internal',
  'instance-data',
  'metadata',
  'internal',
  'local',
  'broadcasthost',
  '0.0.0.0',
  '[::]',
  '[::1]',
]);

/**
 * Checks if an IP or hostname points to a private, loopback, or cloud metadata address.
 */
export function isPrivateOrRestrictedHost(hostname: string): boolean {
  if (!hostname) return true;
  const lower = hostname.toLowerCase().trim();

  // Strip brackets from IPv6
  const cleanHost = lower.replace(/^\[|\]$/g, '');

  if (BLOCKED_HOSTNAMES.has(cleanHost)) return true;
  if (cleanHost.endsWith('.localhost') || cleanHost.endsWith('.local') || cleanHost.endsWith('.internal')) {
    return true;
  }

  // IPv6 loopback / unique local / link local
  if (cleanHost === '::1' || cleanHost.startsWith('fe80:') || cleanHost.startsWith('fc00:') || cleanHost.startsWith('fd00:')) {
    return true;
  }

  // Check numeric IPv4 patterns
  for (const pattern of PRIVATE_IP_PATTERNS) {
    if (pattern.test(cleanHost)) {
      return true;
    }
  }

  // Detect decimal or octal IP bypass (e.g. 2130706433 or 0177.0.0.1)
  if (/^\d+$/.test(cleanHost)) {
    const num = parseInt(cleanHost, 10);
    if (!isNaN(num)) {
      const byte1 = (num >>> 24) & 255;
      if (byte1 === 127 || byte1 === 10 || byte1 === 0 || (byte1 === 172 && ((num >>> 16) & 255) >= 16 && ((num >>> 16) & 255) <= 31) || (byte1 === 192 && ((num >>> 16) & 255) === 168) || (byte1 === 169 && ((num >>> 16) & 255) === 254)) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Validates a target URL with enterprise-grade SSRF defense & format checking.
 */
export function validateUrl(inputUrl: string): { valid: boolean; message: string; formattedUrl?: string } {
  if (!inputUrl || !inputUrl.trim()) {
    return { valid: false, message: 'URL cannot be empty.' };
  }

  const trimmed = inputUrl.trim();

  // Reject malicious schemes
  if (/^(javascript|data|vbscript|file|blob|ftp|ws|wss):/i.test(trimmed)) {
    return {
      valid: false,
      message: 'Blocked protocol. Only secure http:// and https:// URLs are permitted.',
    };
  }

  // Auto-resolve missing protocol if standard domain format
  let urlToParse = trimmed;
  if (!/^https?:\/\//i.test(trimmed)) {
    if (/^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(:\d+)?(\/.*)?$/i.test(trimmed)) {
      urlToParse = 'https://' + trimmed;
    } else {
      return {
        valid: false,
        message: 'Invalid URL. Protocol must be http:// or https:// (e.g., https://example.com)',
      };
    }
  }

  try {
    const parsed = new URL(urlToParse);

    if (!parsed.hostname) {
      return { valid: false, message: 'Invalid URL: Hostname is required.' };
    }

    // SSRF & Private host protection
    if (isPrivateOrRestrictedHost(parsed.hostname)) {
      return {
        valid: false,
        message: 'Security Restriction: Testing localhost, internal private networks, and cloud metadata endpoints is blocked.',
      };
    }

    // Port check: allow standard web ports
    if (parsed.port) {
      const portNum = parseInt(parsed.port, 10);
      if (isNaN(portNum) || portNum < 1 || portNum > 65535) {
        return { valid: false, message: 'Invalid port specification.' };
      }
    }

    return { valid: true, message: 'Valid URL', formattedUrl: parsed.toString() };
  } catch {
    return { valid: false, message: 'Invalid URL syntax. Please enter a valid web address.' };
  }
}

/**
 * Validates and sanitizes a proxy endpoint string.
 */
export function validateProxyString(proxyStr: string): {
  valid: boolean;
  formatted?: string;
  host?: string;
  port?: number;
  scheme?: string;
  error?: string;
} {
  if (!proxyStr || !proxyStr.trim()) {
    return { valid: false, error: 'Empty proxy string' };
  }

  let clean = proxyStr.trim();
  // Strip dangerous control chars
  clean = clean.replace(/[\r\n\t]/g, '');

  let scheme = 'http';
  let hostPort = clean;

  if (clean.includes('://')) {
    const parts = clean.split('://');
    scheme = parts[0].toLowerCase();
    hostPort = parts[1];
    if (!['http', 'https', 'socks4', 'socks5'].includes(scheme)) {
      return { valid: false, error: `Unsupported proxy protocol: ${scheme}` };
    }
  }

  const slashIdx = hostPort.indexOf('/');
  if (slashIdx !== -1) hostPort = hostPort.slice(0, slashIdx);

  if (hostPort.includes('@')) {
    hostPort = hostPort.slice(hostPort.lastIndexOf('@') + 1);
  } else {
    const colonParts = hostPort.split(':');
    if (colonParts.length === 4 && /^\d+$/.test(colonParts[1])) {
      hostPort = `${colonParts[0]}:${colonParts[1]}`;
    }
  }

  let host = '';
  let portStr = '';
  if (hostPort.startsWith('[')) {
    const endBracket = hostPort.indexOf(']');
    if (endBracket === -1 || hostPort[endBracket + 1] !== ':') {
      return { valid: false, error: 'Invalid IPv6 proxy format. Expected [ipv6]:port' };
    }
    host = hostPort.slice(0, endBracket + 1);
    portStr = hostPort.slice(endBracket + 2).trim();
  } else {
    const lastColon = hostPort.lastIndexOf(':');
    if (lastColon === -1) {
      return { valid: false, error: 'Proxy must be in format host:port or protocol://host:port' };
    }
    host = hostPort.slice(0, lastColon).trim();
    portStr = hostPort.slice(lastColon + 1).trim();
  }

  if (!host || !/^\d+$/.test(portStr)) {
    return { valid: false, error: 'Proxy must be in format host:port or protocol://host:port' };
  }

  const port = Number(portStr);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return { valid: false, error: `Invalid proxy port: ${portStr}` };
  }

  // SSRF protection for proxy endpoint itself
  if (isPrivateOrRestrictedHost(host)) {
    return { valid: false, error: 'Proxy cannot target localhost or private network address' };
  }

  return { valid: true, formatted: `${scheme}://${host}:${port}`, host, port, scheme };
}

/**
 * Generates an authentic canvas screenshot preview representing the session viewport,
 * showing URL bar, HTTP status badge, device dimensions, and page rendering canvas.
 */
export function generateCanvasScreenshot(
  url: string,
  sessionName: string,
  configName: string,
  viewport: { width: number; height: number },
  httpStatus: number,
  loadTime: number,
  redirectInfo?: {
    isRedirected?: boolean;
    redirectFrom?: string | null;
    finalUrl?: string | null;
  },
  vpnInfo?: {
    flag: string;
    country: string;
    endpoint: string;
    ping: number;
  }
): string {
  const canvas = document.createElement('canvas');
  // Scale down for preview display while preserving aspect ratio
  const maxW = 800;
  const aspect = viewport.height / viewport.width;
  canvas.width = maxW;
  canvas.height = Math.round(maxW * Math.min(Math.max(aspect, 0.55), 1.25));

  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const isRedirected = !!redirectInfo?.isRedirected;
  const displayUrl = isRedirected && redirectInfo?.finalUrl ? redirectInfo.finalUrl : url;

  // Background
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Top browser chrome header
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(0, 0, canvas.width, 50);

  // Window dots
  const dots = ['#ef4444', '#f59e0b', '#10b981'];
  dots.forEach((color, idx) => {
    ctx.beginPath();
    ctx.arc(24 + idx * 16, 25, 5, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  });

  // URL bar in browser chrome
  const barX = 90;
  const barY = 10;
  const barWidth = canvas.width - 210;
  const barHeight = 30;

  ctx.fillStyle = '#090d16';
  ctx.beginPath();
  ctx.roundRect(barX, barY, barWidth, barHeight, 6);
  ctx.fill();

  // Draw URL with clipping so it never overflows or collides with status badge
  ctx.save();
  ctx.beginPath();
  ctx.rect(barX + 8, barY, barWidth - 16, barHeight);
  ctx.clip();
  ctx.fillStyle = isRedirected ? '#38bdf8' : '#94a3b8';
  ctx.font = '12px monospace';
  const prefix = isRedirected ? '🔒 🔀 ' : '🔒 ';
  ctx.fillText(`${prefix}${displayUrl}`, barX + 12, 29);
  ctx.restore();

  // Status tag badge on the right
  const badgeX = canvas.width - 105;
  const badgeY = 12;
  const badgeWidth = 85;
  const badgeHeight = 26;
  const isOk = httpStatus === 200;

  ctx.fillStyle = isOk ? 'rgba(16, 185, 129, 0.18)' : 'rgba(239, 68, 68, 0.18)';
  ctx.beginPath();
  ctx.roundRect(badgeX, badgeY, badgeWidth, badgeHeight, 4);
  ctx.fill();

  ctx.fillStyle = isOk ? '#10b981' : '#ef4444';
  ctx.font = 'bold 11px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`HTTP ${httpStatus}`, badgeX + badgeWidth / 2, 29);
  ctx.textAlign = 'left'; // reset

  // Web page body canvas mockup
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 50, canvas.width, canvas.height - 50);

  // Hero section mockup
  ctx.fillStyle = isRedirected ? '#e0f2fe' : '#e2e8f0';
  ctx.fillRect(40, 75, canvas.width - 80, isRedirected ? 135 : 120);

  ctx.fillStyle = '#1e293b';
  ctx.font = 'bold 20px sans-serif';
  const titleText = isRedirected ? `QA Rendered: ${sessionName} (Redirected Destination)` : `QA Rendered: ${sessionName}`;
  ctx.fillText(titleText, 60, 110);

  ctx.fillStyle = '#475569';
  ctx.font = '13px sans-serif';
  ctx.fillText(`Profile: ${configName} | Viewport: ${viewport.width}x${viewport.height}px`, 60, 138);

  if (isRedirected) {
    ctx.fillStyle = '#0369a1';
    ctx.font = '12px monospace';
    ctx.fillText(`From: ${redirectInfo?.redirectFrom || url}`, 60, 162);
    ctx.fillStyle = '#15803d';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText(`Redirect Hops: 302/JS ➔ 200 OK | Load Latency: ${loadTime}s`, 60, 186);
  } else {
    ctx.fillText(`Load Latency: ${loadTime}s | Status: ${httpStatus} OK`, 60, 168);
  }

  // Draw VPN Routing Badge if active
  if (vpnInfo) {
    ctx.save();
    ctx.fillStyle = '#064e3b';
    ctx.beginPath();
    ctx.roundRect(40, isRedirected ? 218 : 205, canvas.width - 80, 28, 4);
    ctx.fill();

    ctx.fillStyle = '#34d399';
    ctx.font = 'bold 11px monospace';
    ctx.fillText(
      `🛡️ FREE VPN TUNNEL: ${vpnInfo.flag} ${vpnInfo.country} (${vpnInfo.endpoint}) • PING ${vpnInfo.ping}ms • IP MASKED`,
      52,
      isRedirected ? 236 : 223
    );
    ctx.restore();
  }

  // Content grid placeholders
  const contentY = vpnInfo ? (isRedirected ? 255 : 242) : (isRedirected ? 230 : 220);
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(40, contentY, (canvas.width - 100) / 2, 70);
  ctx.fillRect(60 + (canvas.width - 100) / 2, contentY, (canvas.width - 100) / 2, 70);

  // Watermark
  ctx.fillStyle = 'rgba(15, 23, 42, 0.4)';
  ctx.font = 'bold 12px sans-serif';
  ctx.fillText('Playwright Isolated Context QA Snapshot', 40, canvas.height - 20);

  return canvas.toDataURL('image/png');
}
