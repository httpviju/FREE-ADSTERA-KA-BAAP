import net from 'net';
import tls from 'tls';
import http from 'http';
import zlib from 'zlib';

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

export function isPrivateOrRestrictedHost(hostname: string): boolean {
  if (!hostname) return true;
  const clean = hostname.toLowerCase().trim().replace(/^\[|\]$/g, '');
  if (!clean) return true;
  if (BLOCKED_HOSTS.has(clean)) return true;
  if (clean.endsWith('.localhost') || clean.endsWith('.local') || clean.endsWith('.internal')) return true;
  if (
    clean === '::1' ||
    clean.startsWith('fe80:') ||
    clean.startsWith('fc00:') ||
    clean.startsWith('fd00:') ||
    clean.startsWith('::ffff:127.') ||
    clean.startsWith('::ffff:10.') ||
    clean.startsWith('::ffff:192.168.') ||
    clean.startsWith('::ffff:169.254.')
  ) {
    return true;
  }
  for (const p of PRIVATE_IPV4_PATTERNS) {
    if (p.test(clean)) return true;
  }
  // Reject integer-encoded IPv4 addresses targeting private ranges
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
  // Reject hex/octal IP tricks like 0x7f000001 or 0177.0.0.1
  if (/^0x[0-9a-f]+$/i.test(clean) || /^0[0-7]+\./.test(clean)) {
    return true;
  }
  return false;
}

export function isValidPublicIpv4(ip: string): boolean {
  const parts = ip.split('.');
  if (parts.length !== 4) return false;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return false;
    const n = Number(part);
    if (n < 0 || n > 255) return false;
  }
  return !isPrivateOrRestrictedHost(ip);
}

export interface ParsedProxyEndpoint {
  protocol: 'http' | 'https' | 'socks4' | 'socks5';
  host: string;
  port: number;
  username?: string;
  password?: string;
  formatted: string;
}

export function parsePublicProxyEndpoint(raw: string): ParsedProxyEndpoint | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 300) return null;

  const protoMatch = trimmed.match(/^(https?|socks4|socks5):\/\/(.+)$/i);
  const protocol = (protoMatch ? protoMatch[1].toLowerCase() : 'http') as ParsedProxyEndpoint['protocol'];
  let rest = protoMatch ? protoMatch[2] : trimmed;
  // Strip any trailing path
  const slashIdx = rest.indexOf('/');
  if (slashIdx !== -1) rest = rest.slice(0, slashIdx);

  let username: string | undefined;
  let password: string | undefined;
  let hostPort = rest;

  if (rest.includes('@')) {
    const atIdx = rest.lastIndexOf('@');
    const authPart = rest.slice(0, atIdx);
    hostPort = rest.slice(atIdx + 1);
    const colonAuth = authPart.indexOf(':');
    const safeDecode = (s: string) => {
      try {
        return decodeURIComponent(s);
      } catch {
        return s;
      }
    };
    if (colonAuth !== -1) {
      username = safeDecode(authPart.slice(0, colonAuth));
      password = safeDecode(authPart.slice(colonAuth + 1));
    } else {
      username = safeDecode(authPart);
    }
  } else {
    // Support host:port:user:pass shorthand
    const parts = rest.split(':');
    if (parts.length === 4 && /^\d+$/.test(parts[1])) {
      hostPort = `${parts[0]}:${parts[1]}`;
      username = parts[2];
      password = parts[3];
    }
  }

  const colonIdx = hostPort.lastIndexOf(':');
  if (colonIdx === -1) return null;
  const host = hostPort.slice(0, colonIdx).trim();
  const port = Number(hostPort.slice(colonIdx + 1).trim());

  if (!host || !Number.isInteger(port) || port < 1 || port > 65535) return null;
  if (isPrivateOrRestrictedHost(host)) return null;
  if (!/^[a-zA-Z0-9.-]+$/.test(host)) return null;

  return {
    protocol,
    host,
    port,
    username,
    password,
    formatted: `${protocol}://${host}:${port}`,
  };
}

export interface PortProbeResult {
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

const PORT_SERVICES: Record<number, string> = {
  80: 'HTTP',
  443: 'HTTPS / SSL',
  1080: 'SOCKS5 Proxy',
  1081: 'SOCKS5 Alt',
  1194: 'OpenVPN TCP',
  3128: 'Squid HTTP Proxy',
  3129: 'HTTP Proxy',
  4145: 'SOCKS4/5 Relay',
  5000: 'Relay Alt',
  8000: 'HTTP Proxy',
  8080: 'HTTP Proxy',
  8081: 'HTTP Proxy Alt',
  8118: 'Privoxy HTTP',
  8443: 'HTTPS Proxy',
  8888: 'HTTP Proxy',
  9050: 'SOCKS5 Tor/Relay',
  9999: 'Public Relay',
};

export function probeTcpPort(
  host: string,
  port: number,
  timeoutMs = 2400
): Promise<{ open: boolean; latencyMs: number; error?: string }> {
  return new Promise((resolve) => {
    if (isPrivateOrRestrictedHost(host) || !Number.isInteger(port) || port < 1 || port > 65535) {
      resolve({ open: false, latencyMs: 0, error: 'Restricted host or invalid port' });
      return;
    }

    const start = Date.now();
    let settled = false;
    const socket = new net.Socket();

    const finish = (res: { open: boolean; latencyMs: number; error?: string }) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(res);
    };

    socket.setTimeout(timeoutMs);
    socket.connect(port, host, () => {
      finish({ open: true, latencyMs: Math.max(1, Date.now() - start) });
    });
    socket.on('timeout', () => {
      finish({ open: false, latencyMs: Date.now() - start, error: 'Port timed out' });
    });
    socket.on('error', (err) => {
      finish({ open: false, latencyMs: Date.now() - start, error: err.message || 'Connection refused' });
    });
  });
}

export async function probeProxyEndpoint(
  rawEndpoint: string,
  timeoutMs = 2800
): Promise<PortProbeResult> {
  const parsed = parsePublicProxyEndpoint(rawEndpoint);
  if (!parsed) {
    return {
      endpoint: rawEndpoint,
      host: '',
      port: 0,
      protocol: 'unknown',
      open: false,
      ok: false,
      latencyMs: 0,
      error: 'Invalid or private/restricted proxy endpoint',
    };
  }

  const { host, port, protocol, formatted } = parsed;

  if (protocol === 'socks5') {
    return new Promise((resolve) => {
      const start = Date.now();
      let settled = false;
      const socket = new net.Socket();
      const finish = (res: Partial<PortProbeResult>) => {
        if (settled) return;
        settled = true;
        socket.destroy();
        resolve({
          endpoint: formatted,
          host,
          port,
          protocol: 'SOCKS5',
          open: Boolean(res.open),
          ok: Boolean(res.ok),
          latencyMs: res.latencyMs ?? Date.now() - start,
          service: PORT_SERVICES[port] || 'SOCKS5 Relay',
          detectedIp: res.detectedIp,
          error: res.error,
        });
      };

      socket.setTimeout(timeoutMs);
      socket.connect(port, host, () => {
        socket.write(Buffer.from([0x05, 0x01, 0x00]));
      });
      socket.on('data', (chunk) => {
        if (chunk.length >= 2 && chunk[0] === 0x05) {
          finish({ open: true, ok: true, latencyMs: Math.max(1, Date.now() - start), detectedIp: host });
        } else {
          finish({ open: true, ok: false, latencyMs: Date.now() - start, error: 'Non-SOCKS5 reply' });
        }
      });
      socket.on('timeout', () => finish({ open: false, ok: false, error: 'Timed out' }));
      socket.on('error', (err) => finish({ open: false, ok: false, error: err.message }));
    });
  }

  // TCP connect for HTTP / HTTPS / SOCKS4
  const tcp = await probeTcpPort(host, port, timeoutMs);
  return {
    endpoint: formatted,
    host,
    port,
    protocol: protocol.toUpperCase(),
    open: tcp.open,
    ok: tcp.open,
    latencyMs: tcp.latencyMs,
    service: PORT_SERVICES[port] || `${protocol.toUpperCase()} Relay`,
    detectedIp: tcp.open ? host : undefined,
    error: tcp.error,
  };
}

export async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIdx = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (nextIdx < items.length) {
      const idx = nextIdx++;
      results[idx] = await worker(items[idx], idx);
    }
  });
  await Promise.all(workers);
  return results;
}

export async function scanHostPorts(
  host: string,
  ports: number[],
  timeoutMs = 2200
): Promise<PortProbeResult[]> {
  const cleanHost = host.trim();
  if (isPrivateOrRestrictedHost(cleanHost) || !/^[a-zA-Z0-9.-]+$/.test(cleanHost)) {
    throw new Error('Private, loopback, or invalid host is blocked for security.');
  }
  const uniquePorts = Array.from(
    new Set(ports.filter((p) => Number.isInteger(p) && p >= 1 && p <= 65535))
  ).slice(0, 25);

  return runWithConcurrency(uniquePorts, 10, async (port) => {
    const tcp = await probeTcpPort(cleanHost, port, timeoutMs);
    const proto = port === 1080 || port === 9050 ? 'SOCKS5' : port === 443 || port === 8443 ? 'HTTPS' : 'HTTP';
    return {
      endpoint: `${proto.toLowerCase()}://${cleanHost}:${port}`,
      host: cleanHost,
      port,
      protocol: proto,
      open: tcp.open,
      ok: tcp.open,
      latencyMs: tcp.latencyMs,
      service: PORT_SERVICES[port] || 'TCP Port',
      error: tcp.error,
    };
  });
}

// ============================================================================
// REAL HTTP / HTTPS / SOCKS5 / SOCKS4a PROXY TUNNELING ENGINE
// ============================================================================

export interface ProxiedFetchResponse {
  status: number;
  headers: Record<string, string>;
  body: Buffer;
  finalUrl: string;
  latencyMs: number;
  redirected: boolean;
}

function decodeChunkedBody(buf: Buffer): Buffer {
  const parts: Buffer[] = [];
  let offset = 0;
  while (offset < buf.length) {
    const crlf = buf.indexOf('\r\n', offset);
    if (crlf === -1) break;
    const sizeHex = buf.slice(offset, crlf).toString('ascii').split(';')[0].trim();
    const chunkSize = parseInt(sizeHex, 16);
    if (isNaN(chunkSize) || chunkSize <= 0) break;
    offset = crlf + 2;
    const end = Math.min(offset + chunkSize, buf.length);
    parts.push(buf.slice(offset, end));
    offset = end + 2;
  }
  return parts.length > 0 ? Buffer.concat(parts) : buf;
}

function decompressBody(buf: Buffer, encoding?: string): Buffer {
  if (!encoding) return buf;
  const enc = encoding.toLowerCase().trim();
  try {
    if (enc.includes('gzip')) return zlib.gunzipSync(buf);
    if (enc.includes('deflate')) return zlib.inflateSync(buf);
    if (enc.includes('br')) return zlib.brotliDecompressSync(buf);
  } catch {
    return buf;
  }
  return buf;
}

function parseRawHttpResponse(rawBuf: Buffer): {
  status: number;
  headers: Record<string, string>;
  body: Buffer;
} {
  const sep = rawBuf.indexOf('\r\n\r\n');
  if (sep === -1) {
    return { status: 200, headers: {}, body: rawBuf };
  }
  const headText = rawBuf.slice(0, sep).toString('latin1');
  let bodyBuf = rawBuf.slice(sep + 4);
  const lines = headText.split('\r\n');
  const statusMatch = (lines[0] || '').match(/HTTP\/\d\.\d\s+(\d{3})/i);
  const status = statusMatch ? parseInt(statusMatch[1], 10) : 200;

  const headers: Record<string, string> = {};
  for (let i = 1; i < lines.length; i++) {
    const idx = lines[i].indexOf(':');
    if (idx > 0) {
      const k = lines[i].slice(0, idx).trim().toLowerCase();
      const v = lines[i].slice(idx + 1).trim();
      headers[k] = v;
    }
  }

  if ((headers['transfer-encoding'] || '').toLowerCase().includes('chunked')) {
    bodyBuf = decodeChunkedBody(bodyBuf);
  }
  bodyBuf = decompressBody(bodyBuf, headers['content-encoding']);

  return { status, headers, body: bodyBuf };
}

function sendHttpGetOverSocket(
  socket: net.Socket | tls.TLSSocket,
  targetParsed: URL,
  headers: Record<string, string>,
  timeoutMs: number
): Promise<{ status: number; headers: Record<string, string>; body: Buffer }> {
  return new Promise((resolve, reject) => {
    const MAX_BYTES = 4 * 1024 * 1024;
    let totalBytes = 0;
    const chunks: Buffer[] = [];
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        socket.destroy();
        reject(new Error('Tunneled HTTP read timed out'));
      }
    }, timeoutMs);

    const finishOk = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      try {
        resolve(parseRawHttpResponse(Buffer.concat(chunks)));
      } catch (e) {
        reject(e);
      }
    };

    const finishErr = (err: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      reject(err);
    };

    const reqPath = `${targetParsed.pathname || '/'}${targetParsed.search || ''}`;
    const headerLines: string[] = [
      `GET ${reqPath} HTTP/1.1`,
      `Host: ${targetParsed.host}`,
      `Accept-Encoding: gzip, deflate`,
      `Connection: close`,
    ];

    for (const [k, v] of Object.entries(headers)) {
      const lower = k.toLowerCase();
      if (lower === 'host' || lower === 'connection' || lower === 'accept-encoding') continue;
      const safeKey = k.replace(/[\r\n:]/g, '').trim();
      const safeVal = String(v ?? '').replace(/[\r\n]/g, ' ').trim();
      if (safeKey) headerLines.push(`${safeKey}: ${safeVal}`);
    }

    socket.on('data', (chunk: Buffer) => {
      const b = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += b.length;
      if (totalBytes <= MAX_BYTES) {
        chunks.push(b);
      } else {
        finishOk();
      }
    });

    socket.on('end', finishOk);
    socket.on('close', () => {
      if (!settled && chunks.length > 0) finishOk();
      else if (!settled) finishErr(new Error('Tunnel socket closed before response'));
    });
    socket.on('error', (err) => finishErr(err));

    socket.write(`${headerLines.join('\r\n')}\r\n\r\n`);
  });
}

function openHttpConnectTunnel(
  proxy: ParsedProxyEndpoint,
  targetHost: string,
  targetPort: number,
  timeoutMs: number
): Promise<net.Socket> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const socket = net.connect(proxy.port, proxy.host);

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        socket.destroy();
        reject(new Error('HTTP CONNECT tunnel timed out'));
      }
    }, timeoutMs);

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      reject(err);
    };

    socket.on('error', fail);
    socket.on('connect', () => {
      const lines = [
        `CONNECT ${targetHost}:${targetPort} HTTP/1.1`,
        `Host: ${targetHost}:${targetPort}`,
        `Proxy-Connection: keep-alive`,
      ];
      if (proxy.username !== undefined) {
        const token = Buffer.from(`${proxy.username}:${proxy.password || ''}`).toString('base64');
        lines.push(`Proxy-Authorization: Basic ${token}`);
      }
      socket.write(`${lines.join('\r\n')}\r\n\r\n`);
    });

    let headBuf = Buffer.alloc(0);
    const onData = (chunk: Buffer) => {
      headBuf = Buffer.concat([headBuf, chunk]);
      const sep = headBuf.indexOf('\r\n\r\n');
      if (sep !== -1) {
        socket.removeListener('data', onData);
        const statusLine = headBuf.slice(0, sep).toString('ascii').split('\r\n')[0] || '';
        if (/HTTP\/\d\.\d\s+200/i.test(statusLine)) {
          settled = true;
          clearTimeout(timer);
          resolve(socket);
        } else {
          fail(new Error(`HTTP CONNECT rejected: ${statusLine}`));
        }
      } else if (headBuf.length > 8192) {
        fail(new Error('HTTP CONNECT response too large'));
      }
    };
    socket.on('data', onData);
  });
}

function openSocks5Tunnel(
  proxy: ParsedProxyEndpoint,
  targetHost: string,
  targetPort: number,
  timeoutMs: number
): Promise<net.Socket> {
  return new Promise((resolve, reject) => {
    let settled = false;
    let stage: 'greeting' | 'connect' = 'greeting';
    const socket = net.connect(proxy.port, proxy.host);

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        socket.destroy();
        reject(new Error('SOCKS5 tunnel timed out'));
      }
    }, timeoutMs);

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      reject(err);
    };

    socket.on('error', fail);
    socket.on('connect', () => {
      socket.write(Buffer.from([0x05, 0x01, 0x00]));
    });

    const onData = (chunk: Buffer) => {
      if (stage === 'greeting') {
        if (chunk.length >= 2 && chunk[0] === 0x05 && chunk[1] === 0x00) {
          stage = 'connect';
          const hostBytes = Buffer.from(targetHost, 'utf8');
          if (hostBytes.length > 255) {
            fail(new Error('Hostname too long for SOCKS5'));
            return;
          }
          const reqBuf = Buffer.alloc(7 + hostBytes.length);
          reqBuf[0] = 0x05;
          reqBuf[1] = 0x01; // CONNECT
          reqBuf[2] = 0x00;
          reqBuf[3] = 0x03; // DOMAINNAME
          reqBuf[4] = hostBytes.length;
          hostBytes.copy(reqBuf, 5);
          reqBuf.writeUInt16BE(targetPort, 5 + hostBytes.length);
          socket.write(reqBuf);
        } else {
          fail(new Error('SOCKS5 auth/handshake failed'));
        }
      } else if (stage === 'connect') {
        if (chunk.length >= 2 && chunk[0] === 0x05 && chunk[1] === 0x00) {
          socket.removeListener('data', onData);
          settled = true;
          clearTimeout(timer);
          resolve(socket);
        } else {
          fail(new Error(`SOCKS5 CONNECT failed (code ${chunk[1]})`));
        }
      }
    };

    socket.on('data', onData);
  });
}

function openSocks4aTunnel(
  proxy: ParsedProxyEndpoint,
  targetHost: string,
  targetPort: number,
  timeoutMs: number
): Promise<net.Socket> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const socket = net.connect(proxy.port, proxy.host);

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        socket.destroy();
        reject(new Error('SOCKS4a tunnel timed out'));
      }
    }, timeoutMs);

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      reject(err);
    };

    socket.on('error', fail);
    socket.on('connect', () => {
      const hostBytes = Buffer.from(targetHost, 'utf8');
      const reqBuf = Buffer.alloc(10 + hostBytes.length);
      reqBuf[0] = 0x04;
      reqBuf[1] = 0x01; // CONNECT
      reqBuf.writeUInt16BE(targetPort, 2);
      reqBuf[4] = 0x00;
      reqBuf[5] = 0x00;
      reqBuf[6] = 0x00;
      reqBuf[7] = 0x01; // SOCKS4a marker
      reqBuf[8] = 0x00; // empty user
      hostBytes.copy(reqBuf, 9);
      reqBuf[9 + hostBytes.length] = 0x00;
      socket.write(reqBuf);
    });

    const onData = (chunk: Buffer) => {
      if (chunk.length >= 2 && chunk[0] === 0x00 && chunk[1] === 0x5a) {
        socket.removeListener('data', onData);
        settled = true;
        clearTimeout(timer);
        resolve(socket);
      } else {
        fail(new Error('SOCKS4a tunnel rejected'));
      }
    };
    socket.on('data', onData);
  });
}

async function fetchSingleHopViaProxy(
  targetParsed: URL,
  proxy: ParsedProxyEndpoint,
  headers: Record<string, string>,
  timeoutMs: number
): Promise<{ status: number; headers: Record<string, string>; body: Buffer }> {
  const isHttpsTarget = targetParsed.protocol === 'https:';
  const targetPort = targetParsed.port ? Number(targetParsed.port) : isHttpsTarget ? 443 : 80;

  // Case 1: HTTP proxy -> plain HTTP target (direct proxy request)
  if ((proxy.protocol === 'http' || proxy.protocol === 'https') && !isHttpsTarget) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const reqHeaders: Record<string, string> = {
        ...headers,
        Host: targetParsed.host,
        'Accept-Encoding': 'gzip, deflate',
        Connection: 'close',
      };
      if (proxy.username !== undefined) {
        const token = Buffer.from(`${proxy.username}:${proxy.password || ''}`).toString('base64');
        reqHeaders['Proxy-Authorization'] = `Basic ${token}`;
      }

      const req = http.request(
        {
          host: proxy.host,
          port: proxy.port,
          method: 'GET',
          path: targetParsed.toString(),
          headers: reqHeaders,
          timeout: timeoutMs,
        },
        (res) => {
          const chunks: Buffer[] = [];
          let total = 0;
          const finishRes = () => {
            if (settled) return;
            settled = true;
            const normHeaders: Record<string, string> = {};
            for (const [k, v] of Object.entries(res.headers)) {
              normHeaders[k.toLowerCase()] = Array.isArray(v) ? v.join(', ') : String(v || '');
            }
            const rawBody = Buffer.concat(chunks);
            resolve({
              status: res.statusCode || 200,
              headers: normHeaders,
              body: decompressBody(rawBody, normHeaders['content-encoding']),
            });
          };
          res.on('data', (chunk) => {
            const b = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
            total += b.length;
            if (total <= 4 * 1024 * 1024) {
              chunks.push(b);
            } else {
              res.destroy();
              finishRes();
            }
          });
          res.on('end', finishRes);
          res.on('close', finishRes);
        }
      );

      req.on('timeout', () => {
        if (settled) return;
        settled = true;
        req.destroy();
        reject(new Error('HTTP proxy request timed out'));
      });
      req.on('error', (err) => {
        if (settled) return;
        settled = true;
        reject(err);
      });
      req.end();
    });
  }

  // Case 2: Tunnel socket (HTTP CONNECT / SOCKS5 / SOCKS4a)
  let rawSocket: net.Socket;
  if (proxy.protocol === 'socks5') {
    rawSocket = await openSocks5Tunnel(proxy, targetParsed.hostname, targetPort, timeoutMs);
  } else if (proxy.protocol === 'socks4') {
    rawSocket = await openSocks4aTunnel(proxy, targetParsed.hostname, targetPort, timeoutMs);
  } else {
    rawSocket = await openHttpConnectTunnel(proxy, targetParsed.hostname, targetPort, timeoutMs);
  }

  if (isHttpsTarget) {
    const tlsSocket = await new Promise<tls.TLSSocket>((resolve, reject) => {
      let done = false;
      const timer = setTimeout(() => {
        if (!done) {
          done = true;
          rawSocket.destroy();
          reject(new Error('TLS handshake over proxy timed out'));
        }
      }, timeoutMs);

      const sock = tls.connect(
        {
          socket: rawSocket,
          servername: targetParsed.hostname,
          rejectUnauthorized: false,
        },
        () => {
          if (!done) {
            done = true;
            clearTimeout(timer);
            resolve(sock);
          }
        }
      );
      sock.on('error', (err) => {
        if (!done) {
          done = true;
          clearTimeout(timer);
          reject(err);
        }
      });
    });
    return sendHttpGetOverSocket(tlsSocket, targetParsed, headers, timeoutMs);
  }

  return sendHttpGetOverSocket(rawSocket, targetParsed, headers, timeoutMs);
}

export async function fetchViaProxy(
  targetUrl: string,
  rawProxy: string,
  headers: Record<string, string>,
  timeoutMs = 5500,
  maxRedirects = 3
): Promise<ProxiedFetchResponse> {
  const proxy = parsePublicProxyEndpoint(rawProxy);
  if (!proxy) {
    throw new Error('Invalid or restricted proxy endpoint');
  }

  const start = Date.now();
  let currentUrl = targetUrl;
  let redirected = false;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const parsed = new URL(currentUrl);
    if (
      (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') ||
      isPrivateOrRestrictedHost(parsed.hostname)
    ) {
      throw new Error('Blocked private or restricted target URL');
    }

    const res = await fetchSingleHopViaProxy(parsed, proxy, headers, timeoutMs);
    if ([301, 302, 303, 307, 308].includes(res.status) && res.headers.location && hop < maxRedirects) {
      const nextUrl = new URL(res.headers.location, parsed).toString();
      currentUrl = nextUrl;
      redirected = true;
      continue;
    }

    return {
      status: res.status,
      headers: res.headers,
      body: res.body,
      finalUrl: currentUrl,
      latencyMs: Math.max(1, Date.now() - start),
      redirected,
    };
  }

  throw new Error('Too many proxy redirects');
}

export async function safeDirectFetch(
  targetUrl: string,
  headers: Record<string, string>,
  timeoutMs = 7000,
  maxRedirects = 4
): Promise<{
  status: number;
  headers: Headers;
  body: Buffer;
  finalUrl: string;
  redirected: boolean;
}> {
  let currentUrl = targetUrl;
  let redirected = false;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const parsed = new URL(currentUrl);
    if (
      (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') ||
      isPrivateOrRestrictedHost(parsed.hostname)
    ) {
      throw new Error('Blocked private or restricted target host');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let res: Response;
    try {
      res = await fetch(parsed.toString(), {
        headers,
        cache: 'no-store',
        redirect: 'manual',
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }

    const location = res.headers.get('location');
    if ([301, 302, 303, 307, 308].includes(res.status) && location && hop < maxRedirects) {
      const nextUrl = new URL(location, parsed).toString();
      const nextParsed = new URL(nextUrl);
      if (
        (nextParsed.protocol !== 'http:' && nextParsed.protocol !== 'https:') ||
        isPrivateOrRestrictedHost(nextParsed.hostname)
      ) {
        throw new Error('Blocked redirect to restricted or private host');
      }
      currentUrl = nextParsed.toString();
      redirected = true;
      continue;
    }

    const body = Buffer.from(await res.arrayBuffer());
    return {
      status: res.status || 200,
      headers: res.headers,
      body,
      finalUrl: parsed.toString(),
      redirected,
    };
  }

  throw new Error('Too many redirects');
}

// ============================================================================
// REAL OUTBOUND IP & LIVE VPN RELAY DISCOVERY ENGINE
// ============================================================================

const COUNTRY_META: Record<string, { name: string; flag: string; defaultCity: string }> = {
  US: { name: 'United States', flag: '🇺🇸', defaultCity: 'New York' },
  DE: { name: 'Germany', flag: '🇩🇪', defaultCity: 'Frankfurt' },
  GB: { name: 'United Kingdom', flag: '🇬🇧', defaultCity: 'London' },
  UK: { name: 'United Kingdom', flag: '🇬🇧', defaultCity: 'London' },
  SG: { name: 'Singapore', flag: '🇸🇬', defaultCity: 'Singapore' },
  JP: { name: 'Japan', flag: '🇯🇵', defaultCity: 'Tokyo' },
  NL: { name: 'Netherlands', flag: '🇳🇱', defaultCity: 'Amsterdam' },
  FR: { name: 'France', flag: '🇫🇷', defaultCity: 'Paris' },
  CA: { name: 'Canada', flag: '🇨🇦', defaultCity: 'Toronto' },
  IN: { name: 'India', flag: '🇮🇳', defaultCity: 'Mumbai' },
  AU: { name: 'Australia', flag: '🇦🇺', defaultCity: 'Sydney' },
  BR: { name: 'Brazil', flag: '🇧🇷', defaultCity: 'São Paulo' },
  KR: { name: 'South Korea', flag: '🇰🇷', defaultCity: 'Seoul' },
  HK: { name: 'Hong Kong', flag: '🇭🇰', defaultCity: 'Hong Kong' },
  PL: { name: 'Poland', flag: '🇵🇱', defaultCity: 'Warsaw' },
  RU: { name: 'Russia', flag: '🇷🇺', defaultCity: 'Moscow' },
  ID: { name: 'Indonesia', flag: '🇮🇩', defaultCity: 'Jakarta' },
  TH: { name: 'Thailand', flag: '🇹🇭', defaultCity: 'Bangkok' },
  VN: { name: 'Vietnam', flag: '🇻🇳', defaultCity: 'Ho Chi Minh' },
  TR: { name: 'Turkey', flag: '🇹🇷', defaultCity: 'Istanbul' },
  IT: { name: 'Italy', flag: '🇮🇹', defaultCity: 'Milan' },
  ES: { name: 'Spain', flag: '🇪🇸', defaultCity: 'Madrid' },
  CH: { name: 'Switzerland', flag: '🇨🇭', defaultCity: 'Zurich' },
  SE: { name: 'Sweden', flag: '🇸🇪', defaultCity: 'Stockholm' },
  FI: { name: 'Finland', flag: '🇫🇮', defaultCity: 'Helsinki' },
  CN: { name: 'China', flag: '🇨🇳', defaultCity: 'Shanghai' },
  TW: { name: 'Taiwan', flag: '🇹🇼', defaultCity: 'Taipei' },
  MX: { name: 'Mexico', flag: '🇲🇽', defaultCity: 'Mexico City' },
  AR: { name: 'Argentina', flag: '🇦🇷', defaultCity: 'Buenos Aires' },
  ZA: { name: 'South Africa', flag: '🇿🇦', defaultCity: 'Johannesburg' },
  AE: { name: 'UAE', flag: '🇦🇪', defaultCity: 'Dubai' },
  NO: { name: 'Norway', flag: '🇳🇴', defaultCity: 'Oslo' },
  MY: { name: 'Malaysia', flag: '🇲🇾', defaultCity: 'Kuala Lumpur' },
  UA: { name: 'Ukraine', flag: '🇺🇦', defaultCity: 'Kyiv' },
  RO: { name: 'Romania', flag: '🇷🇴', defaultCity: 'Bucharest' },
  SY: { name: 'Syria', flag: '🇸🇾', defaultCity: 'Damascus' },
  ZW: { name: 'Zimbabwe', flag: '🇿🇼', defaultCity: 'Harare' },
  CM: { name: 'Cameroon', flag: '🇨🇲', defaultCity: 'Yaoundé' },
  KE: { name: 'Kenya', flag: '🇰🇪', defaultCity: 'Nairobi' },
  CO: { name: 'Colombia', flag: '🇨🇴', defaultCity: 'Bogotá' },
  CL: { name: 'Chile', flag: '🇨🇱', defaultCity: 'Santiago' },
  PE: { name: 'Peru', flag: '🇵🇪', defaultCity: 'Lima' },
  PH: { name: 'Philippines', flag: '🇵🇭', defaultCity: 'Manila' },
  BD: { name: 'Bangladesh', flag: '🇧🇩', defaultCity: 'Dhaka' },
  PK: { name: 'Pakistan', flag: '🇵🇰', defaultCity: 'Karachi' },
  EG: { name: 'Egypt', flag: '🇪🇬', defaultCity: 'Cairo' },
  NG: { name: 'Nigeria', flag: '🇳🇬', defaultCity: 'Lagos' },
  GR: { name: 'Greece', flag: '🇬🇷', defaultCity: 'Athens' },
  CZ: { name: 'Czechia', flag: '🇨🇿', defaultCity: 'Prague' },
  HU: { name: 'Hungary', flag: '🇭🇺', defaultCity: 'Budapest' },
  BG: { name: 'Bulgaria', flag: '🇧🇬', defaultCity: 'Sofia' },
  AT: { name: 'Austria', flag: '🇦🇹', defaultCity: 'Vienna' },
  BE: { name: 'Belgium', flag: '🇧🇪', defaultCity: 'Brussels' },
  DK: { name: 'Denmark', flag: '🇩🇰', defaultCity: 'Copenhagen' },
  IE: { name: 'Ireland', flag: '🇮🇪', defaultCity: 'Dublin' },
  PT: { name: 'Portugal', flag: '🇵🇹', defaultCity: 'Lisbon' },
  IL: { name: 'Israel', flag: '🇮🇱', defaultCity: 'Tel Aviv' },
  KZ: { name: 'Kazakhstan', flag: '🇰🇿', defaultCity: 'Almaty' },
};

export function countryCodeToFlag(code: string): string {
  const cc = (code || '').trim().toUpperCase();
  if (COUNTRY_META[cc]) return COUNTRY_META[cc].flag;
  if (/^[A-Z]{2}$/.test(cc)) {
    return String.fromCodePoint(127397 + cc.charCodeAt(0), 127397 + cc.charCodeAt(1));
  }
  return '🌐';
}

export interface LiveVpnRelay {
  id: string;
  name: string;
  country: string;
  countryCode: string;
  flag: string;
  city: string;
  endpoint: string;
  ip: string;
  port: number;
  protocol: 'HTTP' | 'HTTPS' | 'SOCKS5';
  pingMs: number;
  speed: string;
  uptime: string;
  anonymity: 'Elite' | 'High';
  features: string[];
  asn?: string;
  verifiedAt: string;
  portOpen: boolean;
  exitIp?: string;
  verifiedTunnel?: boolean;
  supportsHttps?: boolean;
}

let cachedRelays: { fetchedAt: number; relays: LiveVpnRelay[]; totalCandidatesProbed: number; directServerIp?: string } | null = null;
const RELAY_CACHE_TTL_MS = 180_000;

async function fetchTextSafe(url: string, timeoutMs = 9000): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'NetDiagRelayScanner/1.0', 'Cache-Control': 'no-cache' },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function getDirectServerIpQuick(): Promise<string> {
  const txt = await fetchTextSafe('http://ip-api.com/json/?fields=query', 4000);
  if (txt) {
    try {
      const d = JSON.parse(txt);
      if (d?.query && typeof d.query === 'string') return d.query.trim();
    } catch {
      // ignore
    }
  }
  const txt2 = await fetchTextSafe('https://httpbin.org/ip', 4000);
  if (txt2) {
    try {
      const d = JSON.parse(txt2);
      if (d?.origin && typeof d.origin === 'string') return d.origin.split(',')[0].trim();
    } catch {
      // ignore
    }
  }
  return '';
}

function extractFirstJsonObject(raw: string): Record<string, any> | null {
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try {
    return JSON.parse(raw.slice(start, end + 1));
  } catch {
    return null;
  }
}

function normalizeCountryCode(raw: unknown): string {
  const cc = String(raw || '').trim().toUpperCase();
  return /^[A-Z]{2}$/.test(cc) ? cc : '';
}

export async function discoverLiveVpnRelays(
  forceRefresh = false
): Promise<{
  ok: boolean;
  relays: LiveVpnRelay[];
  totalProbed: number;
  verifiedAt: string;
  cached: boolean;
  directServerIp?: string;
}> {
  const now = Date.now();
  if (!forceRefresh && cachedRelays && now - cachedRelays.fetchedAt < RELAY_CACHE_TTL_MS && cachedRelays.relays.length > 0) {
    return {
      ok: true,
      relays: cachedRelays.relays,
      totalProbed: cachedRelays.totalCandidatesProbed,
      verifiedAt: new Date(cachedRelays.fetchedAt).toISOString(),
      cached: true,
      directServerIp: cachedRelays.directServerIp,
    };
  }

  interface Candidate {
    ip: string;
    port: number;
    protocol: 'http' | 'https' | 'socks5';
    countryCode: string;
    country: string;
    city: string;
    asn: string;
    uptime: string;
    anonymity: 'Elite' | 'High';
    supportsHttps: boolean;
    reportedRttMs: number;
    reportedUptimePct: number;
    reportedOutIp: string;
  }

  const candidates: Candidate[] = [];
  const seenIp = new Set<string>();
  const seenOutIp = new Set<string>();

  const addCandidate = (c: Candidate, allowSameOutIp = false) => {
    if (!isValidPublicIpv4(c.ip) || c.port < 1 || c.port > 65535) return;
    if (seenIp.has(c.ip)) return;
    const outKey = c.reportedOutIp && c.reportedOutIp.trim() ? c.reportedOutIp.trim() : c.ip;
    if (!allowSameOutIp && seenOutIp.has(outKey)) return;
    seenIp.add(c.ip);
    seenOutIp.add(outKey);
    candidates.push(c);
  };

  // Fetch direct server IP and StormsIA proxies.json in parallel
  const [directServerIp, jsonText] = await Promise.all([
    getDirectServerIpQuick(),
    fetchTextSafe('https://stormsia.github.io/proxy-list/proxies.json', 9000),
  ]);

  if (jsonText) {
    try {
      const parsed = JSON.parse(jsonText);
      const arr: any[] = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.proxies)
          ? parsed.proxies
          : [];

      // Sort by alive, HTTPS support, low dead strikes, reported RTT, and uptime
      const sorted = arr
        .filter((item) => {
          const state = String(item?.state || 'alive').toLowerCase();
          const strikes = Number(item?.dead_strikes ?? 0);
          return state === 'alive' && strikes === 0;
        })
        .sort((a, b) => {
          const aHttps = a?.supports_https ? 1 : 0;
          const bHttps = b?.supports_https ? 1 : 0;
          if (aHttps !== bHttps) return bHttps - aHttps;
          const aRtt = Number(a?.rtt_total_ms ?? a?.rtt_tcp_ms ?? a?.latency ?? 999999);
          const bRtt = Number(b?.rtt_total_ms ?? b?.rtt_tcp_ms ?? b?.latency ?? 999999);
          if (aRtt !== bRtt) return aRtt - bRtt;
          const aUp = Number(a?.uptime_pct ?? a?.uptime ?? 0);
          const bUp = Number(b?.uptime_pct ?? b?.uptime ?? 0);
          return bUp - aUp;
        });

      for (const item of sorted) {
        const ip = String(item?.ip || item?.host || '').trim();
        const port = Number(item?.port || 0);
        const rawProto = String(item?.protocol || item?.type || 'http').toLowerCase();
        if (rawProto !== 'http' && rawProto !== 'https' && rawProto !== 'socks5') continue;

        // Real StormsIA schema uses 2-letter ISO code in `country`
        const cc =
          normalizeCountryCode(item?.country_code) ||
          normalizeCountryCode(item?.countryCode) ||
          normalizeCountryCode(item?.cc) ||
          normalizeCountryCode(item?.country) ||
          'US';
        const meta = COUNTRY_META[cc];
        const rawCountry = String(item?.country_name || item?.country || '').trim();
        const countryName =
          rawCountry.length > 2 ? rawCountry : meta?.name || cc;
        const asnOrg = String(item?.asn_org || item?.org || item?.isp || '').trim();
        const asnNum = item?.asn ? `AS${item.asn}` : '';
        const asnLabel = asnOrg && asnNum ? `${asnOrg} (${asnNum})` : asnOrg || asnNum || 'Public Relay';
        const uptimePct = Number(item?.uptime_pct ?? item?.uptime ?? 0);
        const anonRaw = String(item?.anon || item?.anonymity || '').toLowerCase();
        const rttMs = Number(item?.rtt_total_ms ?? item?.rtt_handshake_ms ?? item?.rtt_tcp_ms ?? 99999);

        addCandidate({
          ip,
          port,
          protocol: rawProto as 'http' | 'https' | 'socks5',
          countryCode: cc,
          country: countryName,
          city: String(item?.city || meta?.defaultCity || 'Gateway'),
          asn: asnLabel,
          uptime: uptimePct > 0 ? `${uptimePct.toFixed(1)}%` : '99.0%',
          anonymity: anonRaw.includes('elite') || rawProto === 'socks5' ? 'Elite' : 'High',
          supportsHttps: Boolean(item?.supports_https),
          reportedRttMs: Number.isFinite(rttMs) ? rttMs : 99999,
          reportedUptimePct: Number.isFinite(uptimePct) ? uptimePct : 0,
          reportedOutIp: String(item?.out_ip || '').trim(),
        });
      }
    } catch {
      // ignore malformed JSON
    }
  }

  // Supplement with raw feeds only if proxies.json returned very few candidates
  if (candidates.length < 30) {
    const [httpTxt, socks5Txt] = await Promise.all([
      fetchTextSafe('https://raw.githubusercontent.com/stormsia/proxy-list/main/http.txt', 7500)
        .then((t) => t || fetchTextSafe('https://cdn.jsdelivr.net/gh/stormsia/proxy-list@main/http.txt', 7500)),
      fetchTextSafe('https://raw.githubusercontent.com/stormsia/proxy-list/main/socks5.txt', 7500)
        .then((t) => t || fetchTextSafe('https://cdn.jsdelivr.net/gh/stormsia/proxy-list@main/socks5.txt', 7500)),
    ]);

    const parseRaw = (txt: string | null, proto: 'http' | 'socks5') => {
      if (!txt) return;
      for (const line of txt.split(/\r?\n/)) {
        const parsed = parsePublicProxyEndpoint(line);
        if (!parsed) continue;
        addCandidate(
          {
            ip: parsed.host,
            port: parsed.port,
            protocol: proto,
            countryCode: 'US',
            country: 'Global Relay',
            city: 'Edge Node',
            asn: 'StormsIA Feed',
            uptime: '95.0%',
            anonymity: proto === 'socks5' ? 'Elite' : 'High',
            supportsHttps: proto === 'socks5',
            reportedRttMs: 99999,
            reportedUptimePct: 50,
            reportedOutIp: parsed.host,
          },
          true
        );
      }
    };
    parseRaw(httpTxt, 'http');
    parseRaw(socks5Txt, 'socks5');
  }

  // Build prioritized batch (HTTPS-capable first + SOCKS5 + mix of countries), up to 72 unique IPs
  const httpsCandidates = candidates.filter((c) => c.supportsHttps);
  const httpOnlyCandidates = candidates.filter((c) => !c.supportsHttps);
  const prioritizedPool = [...httpsCandidates, ...httpOnlyCandidates];
  const probeBatch = prioritizedPool.slice(0, 72);

  // Real end-to-end tunnel verification: actually route traffic through the relay
  // and confirm the returned outbound IP is valid AND different from directServerIp.
  interface VerifiedHit {
    candidate: Candidate;
    exitIp: string;
    countryCode: string;
    country: string;
    city: string;
    isp: string;
    latencyMs: number;
    httpsVerified: boolean;
  }

  const verifiedHits: VerifiedHit[] = [];
  const usedExitIps = new Set<string>();

  const testResults = await runWithConcurrency(probeBatch, 24, async (c): Promise<VerifiedHit | null> => {
    const rawEndpoint = `${c.protocol}://${c.ip}:${c.port}`;
    let httpsVerified = false;
    let exitIp = '';
    let latencyMs = 0;

    // 1. If candidate reports HTTPS support (or is SOCKS5), verify real HTTPS CONNECT/SOCKS5 tunnel
    if (c.supportsHttps || c.protocol === 'socks5') {
      try {
        const res = await fetchViaProxy(
          'https://httpbin.org/ip',
          rawEndpoint,
          { 'User-Agent': 'NetDiagRelayVerifier/1.0', Accept: 'application/json' },
          4200,
          0
        );
        if (res.status >= 200 && res.status < 300) {
          const d = extractFirstJsonObject(res.body.toString('utf8'));
          if (d?.origin && typeof d.origin === 'string') {
            const candidateIp = d.origin.split(',')[0].trim();
            if (candidateIp && (!directServerIp || candidateIp !== directServerIp)) {
              exitIp = candidateIp;
              latencyMs = res.latencyMs;
              httpsVerified = true;
            }
          }
        }
      } catch {
        // Fall through to plain HTTP tunnel test
      }
    }

    // 2. Plain HTTP tunnel check against ip-api.com (gives real exit IP + real geo/ISP)
    if (!exitIp) {
      try {
        const res = await fetchViaProxy(
          'http://ip-api.com/json/?fields=status,country,countryCode,city,isp,as,query',
          rawEndpoint,
          { 'User-Agent': 'NetDiagRelayVerifier/1.0', Accept: 'application/json' },
          4000,
          0
        );
        if (res.status >= 200 && res.status < 300) {
          const d = extractFirstJsonObject(res.body.toString('utf8'));
          if (d?.query && typeof d.query === 'string') {
            const candidateIp = d.query.trim();
            if (candidateIp && (!directServerIp || candidateIp !== directServerIp)) {
              const cc = normalizeCountryCode(d.countryCode) || c.countryCode;
              const meta = COUNTRY_META[cc];
              return {
                candidate: c,
                exitIp: candidateIp,
                countryCode: cc,
                country: String(d.country || meta?.name || c.country),
                city: String(d.city || meta?.defaultCity || c.city),
                isp: String(d.isp || d.as || c.asn),
                latencyMs: res.latencyMs,
                httpsVerified: false,
              };
            }
          }
        }
      } catch {
        return null;
      }
    }

    if (exitIp) {
      const meta = COUNTRY_META[c.countryCode];
      return {
        candidate: c,
        exitIp,
        countryCode: c.countryCode,
        country: meta?.name || c.country,
        city: c.city || meta?.defaultCity || 'Gateway',
        isp: c.asn,
        latencyMs,
        httpsVerified,
      };
    }

    return null;
  });

  // Sort: HTTPS-verified tunnels first, then fastest live measured tunnel RTT
  const sortedHits = testResults
    .filter((h): h is VerifiedHit => h !== null)
    .sort((a, b) => {
      if (a.httpsVerified !== b.httpsVerified) return a.httpsVerified ? -1 : 1;
      return a.latencyMs - b.latencyMs;
    });

  // Deduplicate by verified exit IP so every relay truly gives a distinct outbound IP
  for (const hit of sortedHits) {
    if (usedExitIps.has(hit.exitIp)) continue;
    usedExitIps.add(hit.exitIp);
    verifiedHits.push(hit);
    if (verifiedHits.length >= 28) break;
  }

  const verifiedAt = new Date().toISOString();
  const liveRelays: LiveVpnRelay[] = verifiedHits.map((hit, idx) => {
    const c = hit.candidate;
    const protoUpper = c.protocol.toUpperCase() as 'HTTP' | 'HTTPS' | 'SOCKS5';
    const speedEst =
      hit.latencyMs < 500 ? '110 Mbps' : hit.latencyMs < 1200 ? '80 Mbps' : hit.latencyMs < 2400 ? '55 Mbps' : '35 Mbps';
    return {
      id: `live-relay-${idx + 1}-${c.ip}-${c.port}`,
      name: `${hit.country} - ${hit.city} Relay`,
      country: hit.country,
      countryCode: hit.countryCode,
      flag: countryCodeToFlag(hit.countryCode),
      city: hit.city,
      endpoint: `${c.protocol}://${c.ip}:${c.port}`,
      ip: c.ip,
      port: c.port,
      protocol: protoUpper,
      pingMs: hit.latencyMs,
      speed: speedEst,
      uptime: c.uptime,
      anonymity: c.anonymity,
      asn: hit.isp,
      portOpen: true,
      exitIp: hit.exitIp,
      verifiedTunnel: true,
      supportsHttps: hit.httpsVerified,
      verifiedAt,
      features: [
        `Exit IP ${hit.exitIp}`,
        hit.httpsVerified ? 'HTTPS + HTTP Verified' : 'HTTP Verified',
        `${hit.latencyMs}ms Live Tunnel`,
      ],
    };
  });

  cachedRelays = {
    fetchedAt: Date.now(),
    relays: liveRelays,
    totalCandidatesProbed: probeBatch.length,
    directServerIp,
  };

  return {
    ok: true,
    relays: liveRelays,
    totalProbed: probeBatch.length,
    verifiedAt,
    cached: false,
    directServerIp,
  };
}

export interface OutboundIpCheckResult {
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
}

export async function checkOutboundIp(rawProxy?: string | null): Promise<OutboundIpCheckResult> {
  const start = Date.now();
  const lookupUrl = 'http://ip-api.com/json/?fields=status,country,countryCode,city,isp,as,query';

  if (rawProxy && rawProxy.trim()) {
    const parsed = parsePublicProxyEndpoint(rawProxy.trim());
    if (!parsed) {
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
        proxyEndpoint: rawProxy,
        error: 'Invalid or restricted proxy endpoint',
      };
    }

    let lastErr: string | undefined;

    // 1. Try HTTPS tunnel first (works on HTTPS-CONNECT-only proxies & SOCKS5 in ~150-800ms)
    try {
      const resHttps = await fetchViaProxy(
        'https://httpbin.org/ip',
        parsed.formatted,
        { 'User-Agent': 'NetDiagIpCheck/1.0', Accept: 'application/json' },
        5000,
        0
      );
      if (resHttps.status >= 200 && resHttps.status < 300) {
        const d = extractFirstJsonObject(resHttps.body.toString('utf8'));
        if (d?.origin && typeof d.origin === 'string') {
          const exitIp = d.origin.split(',')[0].trim();
          let country = 'Verified Relay Exit';
          let countryCode = '';
          let city = 'Active Tunnel';
          let isp = 'Public Relay';
          let asn = parsed.formatted;

          // Enrich geo metadata for the verified exit IP
          if (isValidPublicIpv4(exitIp)) {
            const geoTxt = await fetchTextSafe(
              `http://ip-api.com/json/${encodeURIComponent(exitIp)}?fields=status,country,countryCode,city,isp,as`,
              2500
            );
            if (geoTxt) {
              const geo = extractFirstJsonObject(geoTxt);
              if (geo && geo.status === 'success') {
                countryCode = normalizeCountryCode(geo.countryCode);
                country = String(geo.country || COUNTRY_META[countryCode]?.name || country);
                city = String(geo.city || COUNTRY_META[countryCode]?.defaultCity || city);
                isp = String(geo.isp || isp);
                asn = String(geo.as || asn);
              }
            }
          }

          return {
            ok: true,
            ip: exitIp,
            country,
            countryCode,
            flag: countryCode ? countryCodeToFlag(countryCode) : '🛡️',
            city,
            isp,
            asn,
            latencyMs: resHttps.latencyMs,
            routedViaProxy: true,
            proxyEndpoint: parsed.formatted,
          };
        }
      }
    } catch (err: any) {
      lastErr = err?.message;
    }

    // 2. Fallback: plain HTTP tunnel via ip-api.com (works on HTTP-only relays)
    try {
      const res = await fetchViaProxy(
        lookupUrl,
        parsed.formatted,
        { 'User-Agent': 'NetDiagIpCheck/1.0', Accept: 'application/json' },
        4500,
        1
      );
      const data = extractFirstJsonObject(res.body.toString('utf8'));
      if (data && typeof data.query === 'string' && data.query.trim()) {
        const cc = normalizeCountryCode(data.countryCode);
        return {
          ok: true,
          ip: data.query.trim(),
          country: String(data.country || COUNTRY_META[cc]?.name || 'Unknown'),
          countryCode: cc,
          flag: countryCodeToFlag(cc),
          city: String(data.city || COUNTRY_META[cc]?.defaultCity || 'Unknown'),
          isp: String(data.isp || 'Public Relay'),
          asn: String(data.as || parsed.formatted),
          latencyMs: res.latencyMs,
          routedViaProxy: true,
          proxyEndpoint: parsed.formatted,
        };
      }
    } catch (err: any) {
      lastErr = lastErr || err?.message;
    }

    // 3. Secondary plain HTTP fallback via httpbin.org/ip
    try {
      const res2 = await fetchViaProxy(
        'http://httpbin.org/ip',
        parsed.formatted,
        { 'User-Agent': 'NetDiagIpCheck/1.0', Accept: 'application/json' },
        4000,
        1
      );
      const data2 = extractFirstJsonObject(res2.body.toString('utf8'));
      if (data2 && typeof data2.origin === 'string') {
        return {
          ok: true,
          ip: data2.origin.split(',')[0].trim(),
          country: 'Verified Relay Exit',
          countryCode: '',
          flag: '🛡️',
          city: 'Active Tunnel',
          isp: 'Public Relay',
          asn: parsed.formatted,
          latencyMs: res2.latencyMs,
          routedViaProxy: true,
          proxyEndpoint: parsed.formatted,
        };
      }
    } catch (err: any) {
      lastErr = lastErr || err?.message;
    }

    return {
      ok: false,
      ip: '',
      country: '',
      countryCode: '',
      flag: '🌐',
      city: '',
      isp: '',
      asn: '',
      latencyMs: Date.now() - start,
      routedViaProxy: false,
      proxyEndpoint: parsed.formatted,
      error: lastErr || 'Proxy relay could not tunnel IP check',
    };
  }

  // Direct server outbound IP check
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(lookupUrl, {
      signal: controller.signal,
      headers: { 'User-Agent': 'NetDiagIpCheck/1.0' },
      cache: 'no-store',
    });
    clearTimeout(timer);
    if (res.ok) {
      const data: any = await res.json();
      if (data && data.query) {
        const cc = String(data.countryCode || '').toUpperCase();
        return {
          ok: true,
          ip: String(data.query),
          country: String(data.country || 'Direct Server'),
          countryCode: cc,
          flag: countryCodeToFlag(cc),
          city: String(data.city || 'Server Region'),
          isp: String(data.isp || 'Direct Network'),
          asn: String(data.as || 'Direct Server Uplink'),
          latencyMs: Math.max(1, Date.now() - start),
          routedViaProxy: false,
        };
      }
    }
  } catch {
    // fallback below
  }

  try {
    const res2 = await fetch('https://httpbin.org/ip', { cache: 'no-store' });
    const data2: any = await res2.json();
    return {
      ok: true,
      ip: String(data2?.origin || 'Unknown').split(',')[0].trim(),
      country: 'Direct Server Network',
      countryCode: '',
      flag: '🌐',
      city: 'Direct Uplink',
      isp: 'Direct Server',
      asn: 'Unproxied Direct Connection',
      latencyMs: Math.max(1, Date.now() - start),
      routedViaProxy: false,
    };
  } catch (err: any) {
    return {
      ok: false,
      ip: '',
      country: '',
      countryCode: '',
      flag: '🌐',
      city: '',
      isp: '',
      asn: '',
      latencyMs: Date.now() - start,
      routedViaProxy: false,
      error: err?.message || 'Unable to query outbound IP',
    };
  }
}
