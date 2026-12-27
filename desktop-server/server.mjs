// server/desktopServer.ts
import express from "express";
import http2 from "http";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";

// server/networkEngine.ts
import net from "net";
import tls from "tls";
import http from "http";
import zlib from "zlib";
var PRIVATE_IPV4_PATTERNS = [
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
  /^255\.255\.255\.255$/
];
var BLOCKED_HOSTS = /* @__PURE__ */ new Set([
  "localhost",
  "metadata.google.internal",
  "instance-data",
  "metadata",
  "internal",
  "local",
  "broadcasthost",
  "0.0.0.0",
  "::",
  "::1"
]);
function isPrivateOrRestrictedHost(hostname) {
  if (!hostname) return true;
  const clean = hostname.toLowerCase().trim().replace(/^\[|\]$/g, "");
  if (!clean) return true;
  if (BLOCKED_HOSTS.has(clean)) return true;
  if (clean.endsWith(".localhost") || clean.endsWith(".local") || clean.endsWith(".internal")) return true;
  if (clean === "::1" || clean.startsWith("fe80:") || clean.startsWith("fc00:") || clean.startsWith("fd00:") || clean.startsWith("::ffff:127.") || clean.startsWith("::ffff:10.") || clean.startsWith("::ffff:192.168.") || clean.startsWith("::ffff:169.254.")) {
    return true;
  }
  for (const p of PRIVATE_IPV4_PATTERNS) {
    if (p.test(clean)) return true;
  }
  if (/^\d+$/.test(clean)) {
    const num = parseInt(clean, 10);
    if (!isNaN(num)) {
      const b1 = num >>> 24 & 255;
      const b2 = num >>> 16 & 255;
      if (b1 === 127 || b1 === 10 || b1 === 0 || b1 === 172 && b2 >= 16 && b2 <= 31 || b1 === 192 && b2 === 168 || b1 === 169 && b2 === 254) {
        return true;
      }
    }
  }
  if (/^0x[0-9a-f]+$/i.test(clean) || /^0[0-7]+\./.test(clean)) {
    return true;
  }
  return false;
}
function isValidPublicIpv4(ip) {
  const parts = ip.split(".");
  if (parts.length !== 4) return false;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return false;
    const n = Number(part);
    if (n < 0 || n > 255) return false;
  }
  return !isPrivateOrRestrictedHost(ip);
}
function parsePublicProxyEndpoint(raw) {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 300) return null;
  const protoMatch = trimmed.match(/^(https?|socks4|socks5):\/\/(.+)$/i);
  const protocol = protoMatch ? protoMatch[1].toLowerCase() : "http";
  let rest = protoMatch ? protoMatch[2] : trimmed;
  const slashIdx = rest.indexOf("/");
  if (slashIdx !== -1) rest = rest.slice(0, slashIdx);
  let username;
  let password;
  let hostPort = rest;
  if (rest.includes("@")) {
    const atIdx = rest.lastIndexOf("@");
    const authPart = rest.slice(0, atIdx);
    hostPort = rest.slice(atIdx + 1);
    const colonAuth = authPart.indexOf(":");
    const safeDecode = (s) => {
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
    const parts = rest.split(":");
    if (parts.length === 4 && /^\d+$/.test(parts[1])) {
      hostPort = `${parts[0]}:${parts[1]}`;
      username = parts[2];
      password = parts[3];
    }
  }
  const colonIdx = hostPort.lastIndexOf(":");
  if (colonIdx === -1) return null;
  const host2 = hostPort.slice(0, colonIdx).trim();
  const port = Number(hostPort.slice(colonIdx + 1).trim());
  if (!host2 || !Number.isInteger(port) || port < 1 || port > 65535) return null;
  if (isPrivateOrRestrictedHost(host2)) return null;
  if (!/^[a-zA-Z0-9.-]+$/.test(host2)) return null;
  return {
    protocol,
    host: host2,
    port,
    username,
    password,
    formatted: `${protocol}://${host2}:${port}`
  };
}
var PORT_SERVICES = {
  80: "HTTP",
  443: "HTTPS / SSL",
  1080: "SOCKS5 Proxy",
  1081: "SOCKS5 Alt",
  1194: "OpenVPN TCP",
  3128: "Squid HTTP Proxy",
  3129: "HTTP Proxy",
  4145: "SOCKS4/5 Relay",
  5e3: "Relay Alt",
  8e3: "HTTP Proxy",
  8080: "HTTP Proxy",
  8081: "HTTP Proxy Alt",
  8118: "Privoxy HTTP",
  8443: "HTTPS Proxy",
  8888: "HTTP Proxy",
  9050: "SOCKS5 Tor/Relay",
  9999: "Public Relay"
};
function probeTcpPort(host2, port, timeoutMs = 2400) {
  return new Promise((resolve) => {
    if (isPrivateOrRestrictedHost(host2) || !Number.isInteger(port) || port < 1 || port > 65535) {
      resolve({ open: false, latencyMs: 0, error: "Restricted host or invalid port" });
      return;
    }
    const start = Date.now();
    let settled = false;
    const socket = new net.Socket();
    const finish = (res) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(res);
    };
    socket.setTimeout(timeoutMs);
    socket.connect(port, host2, () => {
      finish({ open: true, latencyMs: Math.max(1, Date.now() - start) });
    });
    socket.on("timeout", () => {
      finish({ open: false, latencyMs: Date.now() - start, error: "Port timed out" });
    });
    socket.on("error", (err) => {
      finish({ open: false, latencyMs: Date.now() - start, error: err.message || "Connection refused" });
    });
  });
}
async function probeProxyEndpoint(rawEndpoint, timeoutMs = 2800) {
  const parsed = parsePublicProxyEndpoint(rawEndpoint);
  if (!parsed) {
    return {
      endpoint: rawEndpoint,
      host: "",
      port: 0,
      protocol: "unknown",
      open: false,
      ok: false,
      latencyMs: 0,
      error: "Invalid or private/restricted proxy endpoint"
    };
  }
  const { host: host2, port, protocol, formatted } = parsed;
  if (protocol === "socks5") {
    return new Promise((resolve) => {
      const start = Date.now();
      let settled = false;
      const socket = new net.Socket();
      const finish = (res) => {
        if (settled) return;
        settled = true;
        socket.destroy();
        resolve({
          endpoint: formatted,
          host: host2,
          port,
          protocol: "SOCKS5",
          open: Boolean(res.open),
          ok: Boolean(res.ok),
          latencyMs: res.latencyMs ?? Date.now() - start,
          service: PORT_SERVICES[port] || "SOCKS5 Relay",
          detectedIp: res.detectedIp,
          error: res.error
        });
      };
      socket.setTimeout(timeoutMs);
      socket.connect(port, host2, () => {
        socket.write(Buffer.from([5, 1, 0]));
      });
      socket.on("data", (chunk) => {
        if (chunk.length >= 2 && chunk[0] === 5) {
          finish({ open: true, ok: true, latencyMs: Math.max(1, Date.now() - start), detectedIp: host2 });
        } else {
          finish({ open: true, ok: false, latencyMs: Date.now() - start, error: "Non-SOCKS5 reply" });
        }
      });
      socket.on("timeout", () => finish({ open: false, ok: false, error: "Timed out" }));
      socket.on("error", (err) => finish({ open: false, ok: false, error: err.message }));
    });
  }
  const tcp = await probeTcpPort(host2, port, timeoutMs);
  return {
    endpoint: formatted,
    host: host2,
    port,
    protocol: protocol.toUpperCase(),
    open: tcp.open,
    ok: tcp.open,
    latencyMs: tcp.latencyMs,
    service: PORT_SERVICES[port] || `${protocol.toUpperCase()} Relay`,
    detectedIp: tcp.open ? host2 : void 0,
    error: tcp.error
  };
}
async function runWithConcurrency(items, limit, worker) {
  const results = new Array(items.length);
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
async function scanHostPorts(host2, ports, timeoutMs = 2200) {
  const cleanHost = host2.trim();
  if (isPrivateOrRestrictedHost(cleanHost) || !/^[a-zA-Z0-9.-]+$/.test(cleanHost)) {
    throw new Error("Private, loopback, or invalid host is blocked for security.");
  }
  const uniquePorts = Array.from(
    new Set(ports.filter((p) => Number.isInteger(p) && p >= 1 && p <= 65535))
  ).slice(0, 25);
  return runWithConcurrency(uniquePorts, 10, async (port) => {
    const tcp = await probeTcpPort(cleanHost, port, timeoutMs);
    const proto = port === 1080 || port === 9050 ? "SOCKS5" : port === 443 || port === 8443 ? "HTTPS" : "HTTP";
    return {
      endpoint: `${proto.toLowerCase()}://${cleanHost}:${port}`,
      host: cleanHost,
      port,
      protocol: proto,
      open: tcp.open,
      ok: tcp.open,
      latencyMs: tcp.latencyMs,
      service: PORT_SERVICES[port] || "TCP Port",
      error: tcp.error
    };
  });
}
function decodeChunkedBody(buf) {
  const parts = [];
  let offset = 0;
  while (offset < buf.length) {
    const crlf = buf.indexOf("\r\n", offset);
    if (crlf === -1) break;
    const sizeHex = buf.slice(offset, crlf).toString("ascii").split(";")[0].trim();
    const chunkSize = parseInt(sizeHex, 16);
    if (isNaN(chunkSize) || chunkSize <= 0) break;
    offset = crlf + 2;
    const end = Math.min(offset + chunkSize, buf.length);
    parts.push(buf.slice(offset, end));
    offset = end + 2;
  }
  return parts.length > 0 ? Buffer.concat(parts) : buf;
}
function decompressBody(buf, encoding) {
  if (!encoding) return buf;
  const enc = encoding.toLowerCase().trim();
  try {
    if (enc.includes("gzip")) return zlib.gunzipSync(buf);
    if (enc.includes("deflate")) return zlib.inflateSync(buf);
    if (enc.includes("br")) return zlib.brotliDecompressSync(buf);
  } catch {
    return buf;
  }
  return buf;
}
function parseRawHttpResponse(rawBuf) {
  const sep = rawBuf.indexOf("\r\n\r\n");
  if (sep === -1) {
    return { status: 200, headers: {}, body: rawBuf };
  }
  const headText = rawBuf.slice(0, sep).toString("latin1");
  let bodyBuf = rawBuf.slice(sep + 4);
  const lines = headText.split("\r\n");
  const statusMatch = (lines[0] || "").match(/HTTP\/\d\.\d\s+(\d{3})/i);
  const status = statusMatch ? parseInt(statusMatch[1], 10) : 200;
  const headers = {};
  for (let i = 1; i < lines.length; i++) {
    const idx = lines[i].indexOf(":");
    if (idx > 0) {
      const k = lines[i].slice(0, idx).trim().toLowerCase();
      const v = lines[i].slice(idx + 1).trim();
      headers[k] = v;
    }
  }
  if ((headers["transfer-encoding"] || "").toLowerCase().includes("chunked")) {
    bodyBuf = decodeChunkedBody(bodyBuf);
  }
  bodyBuf = decompressBody(bodyBuf, headers["content-encoding"]);
  return { status, headers, body: bodyBuf };
}
function sendHttpGetOverSocket(socket, targetParsed, headers, timeoutMs) {
  return new Promise((resolve, reject) => {
    const MAX_BYTES = 4 * 1024 * 1024;
    let totalBytes = 0;
    const chunks = [];
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        socket.destroy();
        reject(new Error("Tunneled HTTP read timed out"));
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
    const finishErr = (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      reject(err);
    };
    const reqPath = `${targetParsed.pathname || "/"}${targetParsed.search || ""}`;
    const headerLines = [
      `GET ${reqPath} HTTP/1.1`,
      `Host: ${targetParsed.host}`,
      `Accept-Encoding: gzip, deflate`,
      `Connection: close`
    ];
    for (const [k, v] of Object.entries(headers)) {
      const lower = k.toLowerCase();
      if (lower === "host" || lower === "connection" || lower === "accept-encoding") continue;
      const safeKey = k.replace(/[\r\n:]/g, "").trim();
      const safeVal = String(v ?? "").replace(/[\r\n]/g, " ").trim();
      if (safeKey) headerLines.push(`${safeKey}: ${safeVal}`);
    }
    socket.on("data", (chunk) => {
      const b = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += b.length;
      if (totalBytes <= MAX_BYTES) {
        chunks.push(b);
      } else {
        finishOk();
      }
    });
    socket.on("end", finishOk);
    socket.on("close", () => {
      if (!settled && chunks.length > 0) finishOk();
      else if (!settled) finishErr(new Error("Tunnel socket closed before response"));
    });
    socket.on("error", (err) => finishErr(err));
    socket.write(`${headerLines.join("\r\n")}\r
\r
`);
  });
}
function openHttpConnectTunnel(proxy, targetHost, targetPort, timeoutMs) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const socket = net.connect(proxy.port, proxy.host);
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        socket.destroy();
        reject(new Error("HTTP CONNECT tunnel timed out"));
      }
    }, timeoutMs);
    const fail = (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      reject(err);
    };
    socket.on("error", fail);
    socket.on("connect", () => {
      const lines = [
        `CONNECT ${targetHost}:${targetPort} HTTP/1.1`,
        `Host: ${targetHost}:${targetPort}`,
        `Proxy-Connection: keep-alive`
      ];
      if (proxy.username !== void 0) {
        const token = Buffer.from(`${proxy.username}:${proxy.password || ""}`).toString("base64");
        lines.push(`Proxy-Authorization: Basic ${token}`);
      }
      socket.write(`${lines.join("\r\n")}\r
\r
`);
    });
    let headBuf = Buffer.alloc(0);
    const onData = (chunk) => {
      headBuf = Buffer.concat([headBuf, chunk]);
      const sep = headBuf.indexOf("\r\n\r\n");
      if (sep !== -1) {
        socket.removeListener("data", onData);
        const statusLine = headBuf.slice(0, sep).toString("ascii").split("\r\n")[0] || "";
        if (/HTTP\/\d\.\d\s+200/i.test(statusLine)) {
          settled = true;
          clearTimeout(timer);
          resolve(socket);
        } else {
          fail(new Error(`HTTP CONNECT rejected: ${statusLine}`));
        }
      } else if (headBuf.length > 8192) {
        fail(new Error("HTTP CONNECT response too large"));
      }
    };
    socket.on("data", onData);
  });
}
function openSocks5Tunnel(proxy, targetHost, targetPort, timeoutMs) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let stage = "greeting";
    const socket = net.connect(proxy.port, proxy.host);
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        socket.destroy();
        reject(new Error("SOCKS5 tunnel timed out"));
      }
    }, timeoutMs);
    const fail = (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      reject(err);
    };
    socket.on("error", fail);
    socket.on("connect", () => {
      socket.write(Buffer.from([5, 1, 0]));
    });
    const onData = (chunk) => {
      if (stage === "greeting") {
        if (chunk.length >= 2 && chunk[0] === 5 && chunk[1] === 0) {
          stage = "connect";
          const hostBytes = Buffer.from(targetHost, "utf8");
          if (hostBytes.length > 255) {
            fail(new Error("Hostname too long for SOCKS5"));
            return;
          }
          const reqBuf = Buffer.alloc(7 + hostBytes.length);
          reqBuf[0] = 5;
          reqBuf[1] = 1;
          reqBuf[2] = 0;
          reqBuf[3] = 3;
          reqBuf[4] = hostBytes.length;
          hostBytes.copy(reqBuf, 5);
          reqBuf.writeUInt16BE(targetPort, 5 + hostBytes.length);
          socket.write(reqBuf);
        } else {
          fail(new Error("SOCKS5 auth/handshake failed"));
        }
      } else if (stage === "connect") {
        if (chunk.length >= 2 && chunk[0] === 5 && chunk[1] === 0) {
          socket.removeListener("data", onData);
          settled = true;
          clearTimeout(timer);
          resolve(socket);
        } else {
          fail(new Error(`SOCKS5 CONNECT failed (code ${chunk[1]})`));
        }
      }
    };
    socket.on("data", onData);
  });
}
function openSocks4aTunnel(proxy, targetHost, targetPort, timeoutMs) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const socket = net.connect(proxy.port, proxy.host);
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        socket.destroy();
        reject(new Error("SOCKS4a tunnel timed out"));
      }
    }, timeoutMs);
    const fail = (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      reject(err);
    };
    socket.on("error", fail);
    socket.on("connect", () => {
      const hostBytes = Buffer.from(targetHost, "utf8");
      const reqBuf = Buffer.alloc(10 + hostBytes.length);
      reqBuf[0] = 4;
      reqBuf[1] = 1;
      reqBuf.writeUInt16BE(targetPort, 2);
      reqBuf[4] = 0;
      reqBuf[5] = 0;
      reqBuf[6] = 0;
      reqBuf[7] = 1;
      reqBuf[8] = 0;
      hostBytes.copy(reqBuf, 9);
      reqBuf[9 + hostBytes.length] = 0;
      socket.write(reqBuf);
    });
    const onData = (chunk) => {
      if (chunk.length >= 2 && chunk[0] === 0 && chunk[1] === 90) {
        socket.removeListener("data", onData);
        settled = true;
        clearTimeout(timer);
        resolve(socket);
      } else {
        fail(new Error("SOCKS4a tunnel rejected"));
      }
    };
    socket.on("data", onData);
  });
}
async function fetchSingleHopViaProxy(targetParsed, proxy, headers, timeoutMs) {
  const isHttpsTarget = targetParsed.protocol === "https:";
  const targetPort = targetParsed.port ? Number(targetParsed.port) : isHttpsTarget ? 443 : 80;
  if ((proxy.protocol === "http" || proxy.protocol === "https") && !isHttpsTarget) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const reqHeaders = {
        ...headers,
        Host: targetParsed.host,
        "Accept-Encoding": "gzip, deflate",
        Connection: "close"
      };
      if (proxy.username !== void 0) {
        const token = Buffer.from(`${proxy.username}:${proxy.password || ""}`).toString("base64");
        reqHeaders["Proxy-Authorization"] = `Basic ${token}`;
      }
      const req = http.request(
        {
          host: proxy.host,
          port: proxy.port,
          method: "GET",
          path: targetParsed.toString(),
          headers: reqHeaders,
          timeout: timeoutMs
        },
        (res) => {
          const chunks = [];
          let total = 0;
          const finishRes = () => {
            if (settled) return;
            settled = true;
            const normHeaders = {};
            for (const [k, v] of Object.entries(res.headers)) {
              normHeaders[k.toLowerCase()] = Array.isArray(v) ? v.join(", ") : String(v || "");
            }
            const rawBody = Buffer.concat(chunks);
            resolve({
              status: res.statusCode || 200,
              headers: normHeaders,
              body: decompressBody(rawBody, normHeaders["content-encoding"])
            });
          };
          res.on("data", (chunk) => {
            const b = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
            total += b.length;
            if (total <= 4 * 1024 * 1024) {
              chunks.push(b);
            } else {
              res.destroy();
              finishRes();
            }
          });
          res.on("end", finishRes);
          res.on("close", finishRes);
        }
      );
      req.on("timeout", () => {
        if (settled) return;
        settled = true;
        req.destroy();
        reject(new Error("HTTP proxy request timed out"));
      });
      req.on("error", (err) => {
        if (settled) return;
        settled = true;
        reject(err);
      });
      req.end();
    });
  }
  let rawSocket;
  if (proxy.protocol === "socks5") {
    rawSocket = await openSocks5Tunnel(proxy, targetParsed.hostname, targetPort, timeoutMs);
  } else if (proxy.protocol === "socks4") {
    rawSocket = await openSocks4aTunnel(proxy, targetParsed.hostname, targetPort, timeoutMs);
  } else {
    rawSocket = await openHttpConnectTunnel(proxy, targetParsed.hostname, targetPort, timeoutMs);
  }
  if (isHttpsTarget) {
    const tlsSocket = await new Promise((resolve, reject) => {
      let done = false;
      const timer = setTimeout(() => {
        if (!done) {
          done = true;
          rawSocket.destroy();
          reject(new Error("TLS handshake over proxy timed out"));
        }
      }, timeoutMs);
      const sock = tls.connect(
        {
          socket: rawSocket,
          servername: targetParsed.hostname,
          rejectUnauthorized: false
        },
        () => {
          if (!done) {
            done = true;
            clearTimeout(timer);
            resolve(sock);
          }
        }
      );
      sock.on("error", (err) => {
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
async function fetchViaProxy(targetUrl, rawProxy, headers, timeoutMs = 5500, maxRedirects = 3) {
  const proxy = parsePublicProxyEndpoint(rawProxy);
  if (!proxy) {
    throw new Error("Invalid or restricted proxy endpoint");
  }
  const start = Date.now();
  let currentUrl = targetUrl;
  let redirected = false;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const parsed = new URL(currentUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:" || isPrivateOrRestrictedHost(parsed.hostname)) {
      throw new Error("Blocked private or restricted target URL");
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
      redirected
    };
  }
  throw new Error("Too many proxy redirects");
}
async function safeDirectFetch(targetUrl, headers, timeoutMs = 7e3, maxRedirects = 4) {
  let currentUrl = targetUrl;
  let redirected = false;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const parsed = new URL(currentUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:" || isPrivateOrRestrictedHost(parsed.hostname)) {
      throw new Error("Blocked private or restricted target host");
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let res;
    try {
      res = await fetch(parsed.toString(), {
        headers,
        cache: "no-store",
        redirect: "manual",
        signal: controller.signal
      });
    } finally {
      clearTimeout(timer);
    }
    const location = res.headers.get("location");
    if ([301, 302, 303, 307, 308].includes(res.status) && location && hop < maxRedirects) {
      const nextUrl = new URL(location, parsed).toString();
      const nextParsed = new URL(nextUrl);
      if (nextParsed.protocol !== "http:" && nextParsed.protocol !== "https:" || isPrivateOrRestrictedHost(nextParsed.hostname)) {
        throw new Error("Blocked redirect to restricted or private host");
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
      redirected
    };
  }
  throw new Error("Too many redirects");
}
var COUNTRY_META = {
  US: { name: "United States", flag: "\u{1F1FA}\u{1F1F8}", defaultCity: "New York" },
  DE: { name: "Germany", flag: "\u{1F1E9}\u{1F1EA}", defaultCity: "Frankfurt" },
  GB: { name: "United Kingdom", flag: "\u{1F1EC}\u{1F1E7}", defaultCity: "London" },
  UK: { name: "United Kingdom", flag: "\u{1F1EC}\u{1F1E7}", defaultCity: "London" },
  SG: { name: "Singapore", flag: "\u{1F1F8}\u{1F1EC}", defaultCity: "Singapore" },
  JP: { name: "Japan", flag: "\u{1F1EF}\u{1F1F5}", defaultCity: "Tokyo" },
  NL: { name: "Netherlands", flag: "\u{1F1F3}\u{1F1F1}", defaultCity: "Amsterdam" },
  FR: { name: "France", flag: "\u{1F1EB}\u{1F1F7}", defaultCity: "Paris" },
  CA: { name: "Canada", flag: "\u{1F1E8}\u{1F1E6}", defaultCity: "Toronto" },
  IN: { name: "India", flag: "\u{1F1EE}\u{1F1F3}", defaultCity: "Mumbai" },
  AU: { name: "Australia", flag: "\u{1F1E6}\u{1F1FA}", defaultCity: "Sydney" },
  BR: { name: "Brazil", flag: "\u{1F1E7}\u{1F1F7}", defaultCity: "S\xE3o Paulo" },
  KR: { name: "South Korea", flag: "\u{1F1F0}\u{1F1F7}", defaultCity: "Seoul" },
  HK: { name: "Hong Kong", flag: "\u{1F1ED}\u{1F1F0}", defaultCity: "Hong Kong" },
  PL: { name: "Poland", flag: "\u{1F1F5}\u{1F1F1}", defaultCity: "Warsaw" },
  RU: { name: "Russia", flag: "\u{1F1F7}\u{1F1FA}", defaultCity: "Moscow" },
  ID: { name: "Indonesia", flag: "\u{1F1EE}\u{1F1E9}", defaultCity: "Jakarta" },
  TH: { name: "Thailand", flag: "\u{1F1F9}\u{1F1ED}", defaultCity: "Bangkok" },
  VN: { name: "Vietnam", flag: "\u{1F1FB}\u{1F1F3}", defaultCity: "Ho Chi Minh" },
  TR: { name: "Turkey", flag: "\u{1F1F9}\u{1F1F7}", defaultCity: "Istanbul" },
  IT: { name: "Italy", flag: "\u{1F1EE}\u{1F1F9}", defaultCity: "Milan" },
  ES: { name: "Spain", flag: "\u{1F1EA}\u{1F1F8}", defaultCity: "Madrid" },
  CH: { name: "Switzerland", flag: "\u{1F1E8}\u{1F1ED}", defaultCity: "Zurich" },
  SE: { name: "Sweden", flag: "\u{1F1F8}\u{1F1EA}", defaultCity: "Stockholm" },
  FI: { name: "Finland", flag: "\u{1F1EB}\u{1F1EE}", defaultCity: "Helsinki" },
  CN: { name: "China", flag: "\u{1F1E8}\u{1F1F3}", defaultCity: "Shanghai" },
  TW: { name: "Taiwan", flag: "\u{1F1F9}\u{1F1FC}", defaultCity: "Taipei" },
  MX: { name: "Mexico", flag: "\u{1F1F2}\u{1F1FD}", defaultCity: "Mexico City" },
  AR: { name: "Argentina", flag: "\u{1F1E6}\u{1F1F7}", defaultCity: "Buenos Aires" },
  ZA: { name: "South Africa", flag: "\u{1F1FF}\u{1F1E6}", defaultCity: "Johannesburg" },
  AE: { name: "UAE", flag: "\u{1F1E6}\u{1F1EA}", defaultCity: "Dubai" },
  NO: { name: "Norway", flag: "\u{1F1F3}\u{1F1F4}", defaultCity: "Oslo" },
  MY: { name: "Malaysia", flag: "\u{1F1F2}\u{1F1FE}", defaultCity: "Kuala Lumpur" },
  UA: { name: "Ukraine", flag: "\u{1F1FA}\u{1F1E6}", defaultCity: "Kyiv" },
  RO: { name: "Romania", flag: "\u{1F1F7}\u{1F1F4}", defaultCity: "Bucharest" },
  SY: { name: "Syria", flag: "\u{1F1F8}\u{1F1FE}", defaultCity: "Damascus" },
  ZW: { name: "Zimbabwe", flag: "\u{1F1FF}\u{1F1FC}", defaultCity: "Harare" },
  CM: { name: "Cameroon", flag: "\u{1F1E8}\u{1F1F2}", defaultCity: "Yaound\xE9" },
  KE: { name: "Kenya", flag: "\u{1F1F0}\u{1F1EA}", defaultCity: "Nairobi" },
  CO: { name: "Colombia", flag: "\u{1F1E8}\u{1F1F4}", defaultCity: "Bogot\xE1" },
  CL: { name: "Chile", flag: "\u{1F1E8}\u{1F1F1}", defaultCity: "Santiago" },
  PE: { name: "Peru", flag: "\u{1F1F5}\u{1F1EA}", defaultCity: "Lima" },
  PH: { name: "Philippines", flag: "\u{1F1F5}\u{1F1ED}", defaultCity: "Manila" },
  BD: { name: "Bangladesh", flag: "\u{1F1E7}\u{1F1E9}", defaultCity: "Dhaka" },
  PK: { name: "Pakistan", flag: "\u{1F1F5}\u{1F1F0}", defaultCity: "Karachi" },
  EG: { name: "Egypt", flag: "\u{1F1EA}\u{1F1EC}", defaultCity: "Cairo" },
  NG: { name: "Nigeria", flag: "\u{1F1F3}\u{1F1EC}", defaultCity: "Lagos" },
  GR: { name: "Greece", flag: "\u{1F1EC}\u{1F1F7}", defaultCity: "Athens" },
  CZ: { name: "Czechia", flag: "\u{1F1E8}\u{1F1FF}", defaultCity: "Prague" },
  HU: { name: "Hungary", flag: "\u{1F1ED}\u{1F1FA}", defaultCity: "Budapest" },
  BG: { name: "Bulgaria", flag: "\u{1F1E7}\u{1F1EC}", defaultCity: "Sofia" },
  AT: { name: "Austria", flag: "\u{1F1E6}\u{1F1F9}", defaultCity: "Vienna" },
  BE: { name: "Belgium", flag: "\u{1F1E7}\u{1F1EA}", defaultCity: "Brussels" },
  DK: { name: "Denmark", flag: "\u{1F1E9}\u{1F1F0}", defaultCity: "Copenhagen" },
  IE: { name: "Ireland", flag: "\u{1F1EE}\u{1F1EA}", defaultCity: "Dublin" },
  PT: { name: "Portugal", flag: "\u{1F1F5}\u{1F1F9}", defaultCity: "Lisbon" },
  IL: { name: "Israel", flag: "\u{1F1EE}\u{1F1F1}", defaultCity: "Tel Aviv" },
  KZ: { name: "Kazakhstan", flag: "\u{1F1F0}\u{1F1FF}", defaultCity: "Almaty" }
};
function countryCodeToFlag(code) {
  const cc = (code || "").trim().toUpperCase();
  if (COUNTRY_META[cc]) return COUNTRY_META[cc].flag;
  if (/^[A-Z]{2}$/.test(cc)) {
    return String.fromCodePoint(127397 + cc.charCodeAt(0), 127397 + cc.charCodeAt(1));
  }
  return "\u{1F310}";
}
var cachedRelays = null;
var RELAY_CACHE_TTL_MS = 18e4;
async function fetchTextSafe(url, timeoutMs = 9e3) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": "NetDiagRelayScanner/1.0", "Cache-Control": "no-cache" },
      cache: "no-store"
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
async function getDirectServerIpQuick() {
  const txt = await fetchTextSafe("http://ip-api.com/json/?fields=query", 4e3);
  if (txt) {
    try {
      const d = JSON.parse(txt);
      if (d?.query && typeof d.query === "string") return d.query.trim();
    } catch {
    }
  }
  const txt2 = await fetchTextSafe("https://httpbin.org/ip", 4e3);
  if (txt2) {
    try {
      const d = JSON.parse(txt2);
      if (d?.origin && typeof d.origin === "string") return d.origin.split(",")[0].trim();
    } catch {
    }
  }
  return "";
}
function extractFirstJsonObject(raw) {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try {
    return JSON.parse(raw.slice(start, end + 1));
  } catch {
    return null;
  }
}
function normalizeCountryCode(raw) {
  const cc = String(raw || "").trim().toUpperCase();
  return /^[A-Z]{2}$/.test(cc) ? cc : "";
}
async function discoverLiveVpnRelays(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && cachedRelays && now - cachedRelays.fetchedAt < RELAY_CACHE_TTL_MS && cachedRelays.relays.length > 0) {
    return {
      ok: true,
      relays: cachedRelays.relays,
      totalProbed: cachedRelays.totalCandidatesProbed,
      verifiedAt: new Date(cachedRelays.fetchedAt).toISOString(),
      cached: true,
      directServerIp: cachedRelays.directServerIp
    };
  }
  const candidates = [];
  const seenIp = /* @__PURE__ */ new Set();
  const seenOutIp = /* @__PURE__ */ new Set();
  const addCandidate = (c, allowSameOutIp = false) => {
    if (!isValidPublicIpv4(c.ip) || c.port < 1 || c.port > 65535) return;
    if (seenIp.has(c.ip)) return;
    const outKey = c.reportedOutIp && c.reportedOutIp.trim() ? c.reportedOutIp.trim() : c.ip;
    if (!allowSameOutIp && seenOutIp.has(outKey)) return;
    seenIp.add(c.ip);
    seenOutIp.add(outKey);
    candidates.push(c);
  };
  const [directServerIp, jsonText] = await Promise.all([
    getDirectServerIpQuick(),
    fetchTextSafe("https://stormsia.github.io/proxy-list/proxies.json", 9e3)
  ]);
  if (jsonText) {
    try {
      const parsed = JSON.parse(jsonText);
      const arr = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.proxies) ? parsed.proxies : [];
      const sorted = arr.filter((item) => {
        const state = String(item?.state || "alive").toLowerCase();
        const strikes = Number(item?.dead_strikes ?? 0);
        return state === "alive" && strikes === 0;
      }).sort((a, b) => {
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
        const ip = String(item?.ip || item?.host || "").trim();
        const port = Number(item?.port || 0);
        const rawProto = String(item?.protocol || item?.type || "http").toLowerCase();
        if (rawProto !== "http" && rawProto !== "https" && rawProto !== "socks5") continue;
        const cc = normalizeCountryCode(item?.country_code) || normalizeCountryCode(item?.countryCode) || normalizeCountryCode(item?.cc) || normalizeCountryCode(item?.country) || "US";
        const meta = COUNTRY_META[cc];
        const rawCountry = String(item?.country_name || item?.country || "").trim();
        const countryName = rawCountry.length > 2 ? rawCountry : meta?.name || cc;
        const asnOrg = String(item?.asn_org || item?.org || item?.isp || "").trim();
        const asnNum = item?.asn ? `AS${item.asn}` : "";
        const asnLabel = asnOrg && asnNum ? `${asnOrg} (${asnNum})` : asnOrg || asnNum || "Public Relay";
        const uptimePct = Number(item?.uptime_pct ?? item?.uptime ?? 0);
        const anonRaw = String(item?.anon || item?.anonymity || "").toLowerCase();
        const rttMs = Number(item?.rtt_total_ms ?? item?.rtt_handshake_ms ?? item?.rtt_tcp_ms ?? 99999);
        addCandidate({
          ip,
          port,
          protocol: rawProto,
          countryCode: cc,
          country: countryName,
          city: String(item?.city || meta?.defaultCity || "Gateway"),
          asn: asnLabel,
          uptime: uptimePct > 0 ? `${uptimePct.toFixed(1)}%` : "99.0%",
          anonymity: anonRaw.includes("elite") || rawProto === "socks5" ? "Elite" : "High",
          supportsHttps: Boolean(item?.supports_https),
          reportedRttMs: Number.isFinite(rttMs) ? rttMs : 99999,
          reportedUptimePct: Number.isFinite(uptimePct) ? uptimePct : 0,
          reportedOutIp: String(item?.out_ip || "").trim()
        });
      }
    } catch {
    }
  }
  if (candidates.length < 30) {
    const [httpTxt, socks5Txt] = await Promise.all([
      fetchTextSafe("https://raw.githubusercontent.com/stormsia/proxy-list/main/http.txt", 7500).then((t) => t || fetchTextSafe("https://cdn.jsdelivr.net/gh/stormsia/proxy-list@main/http.txt", 7500)),
      fetchTextSafe("https://raw.githubusercontent.com/stormsia/proxy-list/main/socks5.txt", 7500).then((t) => t || fetchTextSafe("https://cdn.jsdelivr.net/gh/stormsia/proxy-list@main/socks5.txt", 7500))
    ]);
    const parseRaw = (txt, proto) => {
      if (!txt) return;
      for (const line of txt.split(/\r?\n/)) {
        const parsed = parsePublicProxyEndpoint(line);
        if (!parsed) continue;
        addCandidate(
          {
            ip: parsed.host,
            port: parsed.port,
            protocol: proto,
            countryCode: "US",
            country: "Global Relay",
            city: "Edge Node",
            asn: "StormsIA Feed",
            uptime: "95.0%",
            anonymity: proto === "socks5" ? "Elite" : "High",
            supportsHttps: proto === "socks5",
            reportedRttMs: 99999,
            reportedUptimePct: 50,
            reportedOutIp: parsed.host
          },
          true
        );
      }
    };
    parseRaw(httpTxt, "http");
    parseRaw(socks5Txt, "socks5");
  }
  const httpsCandidates = candidates.filter((c) => c.supportsHttps);
  const httpOnlyCandidates = candidates.filter((c) => !c.supportsHttps);
  const prioritizedPool = [...httpsCandidates, ...httpOnlyCandidates];
  const probeBatch = prioritizedPool.slice(0, 72);
  const verifiedHits = [];
  const usedExitIps = /* @__PURE__ */ new Set();
  const testResults = await runWithConcurrency(probeBatch, 24, async (c) => {
    const rawEndpoint = `${c.protocol}://${c.ip}:${c.port}`;
    let httpsVerified = false;
    let exitIp = "";
    let latencyMs = 0;
    if (c.supportsHttps || c.protocol === "socks5") {
      try {
        const res = await fetchViaProxy(
          "https://httpbin.org/ip",
          rawEndpoint,
          { "User-Agent": "NetDiagRelayVerifier/1.0", Accept: "application/json" },
          4200,
          0
        );
        if (res.status >= 200 && res.status < 300) {
          const d = extractFirstJsonObject(res.body.toString("utf8"));
          if (d?.origin && typeof d.origin === "string") {
            const candidateIp = d.origin.split(",")[0].trim();
            if (candidateIp && (!directServerIp || candidateIp !== directServerIp)) {
              exitIp = candidateIp;
              latencyMs = res.latencyMs;
              httpsVerified = true;
            }
          }
        }
      } catch {
      }
    }
    if (!exitIp) {
      try {
        const res = await fetchViaProxy(
          "http://ip-api.com/json/?fields=status,country,countryCode,city,isp,as,query",
          rawEndpoint,
          { "User-Agent": "NetDiagRelayVerifier/1.0", Accept: "application/json" },
          4e3,
          0
        );
        if (res.status >= 200 && res.status < 300) {
          const d = extractFirstJsonObject(res.body.toString("utf8"));
          if (d?.query && typeof d.query === "string") {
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
                httpsVerified: false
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
        city: c.city || meta?.defaultCity || "Gateway",
        isp: c.asn,
        latencyMs,
        httpsVerified
      };
    }
    return null;
  });
  const sortedHits = testResults.filter((h) => h !== null).sort((a, b) => {
    if (a.httpsVerified !== b.httpsVerified) return a.httpsVerified ? -1 : 1;
    return a.latencyMs - b.latencyMs;
  });
  for (const hit of sortedHits) {
    if (usedExitIps.has(hit.exitIp)) continue;
    usedExitIps.add(hit.exitIp);
    verifiedHits.push(hit);
    if (verifiedHits.length >= 28) break;
  }
  const verifiedAt = (/* @__PURE__ */ new Date()).toISOString();
  const liveRelays = verifiedHits.map((hit, idx) => {
    const c = hit.candidate;
    const protoUpper = c.protocol.toUpperCase();
    const speedEst = hit.latencyMs < 500 ? "110 Mbps" : hit.latencyMs < 1200 ? "80 Mbps" : hit.latencyMs < 2400 ? "55 Mbps" : "35 Mbps";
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
        hit.httpsVerified ? "HTTPS + HTTP Verified" : "HTTP Verified",
        `${hit.latencyMs}ms Live Tunnel`
      ]
    };
  });
  cachedRelays = {
    fetchedAt: Date.now(),
    relays: liveRelays,
    totalCandidatesProbed: probeBatch.length,
    directServerIp
  };
  return {
    ok: true,
    relays: liveRelays,
    totalProbed: probeBatch.length,
    verifiedAt,
    cached: false,
    directServerIp
  };
}
async function checkOutboundIp(rawProxy) {
  const start = Date.now();
  const lookupUrl = "http://ip-api.com/json/?fields=status,country,countryCode,city,isp,as,query";
  if (rawProxy && rawProxy.trim()) {
    const parsed = parsePublicProxyEndpoint(rawProxy.trim());
    if (!parsed) {
      return {
        ok: false,
        ip: "",
        country: "",
        countryCode: "",
        flag: "\u{1F310}",
        city: "",
        isp: "",
        asn: "",
        latencyMs: 0,
        routedViaProxy: false,
        proxyEndpoint: rawProxy,
        error: "Invalid or restricted proxy endpoint"
      };
    }
    let lastErr;
    try {
      const resHttps = await fetchViaProxy(
        "https://httpbin.org/ip",
        parsed.formatted,
        { "User-Agent": "NetDiagIpCheck/1.0", Accept: "application/json" },
        5e3,
        0
      );
      if (resHttps.status >= 200 && resHttps.status < 300) {
        const d = extractFirstJsonObject(resHttps.body.toString("utf8"));
        if (d?.origin && typeof d.origin === "string") {
          const exitIp = d.origin.split(",")[0].trim();
          let country = "Verified Relay Exit";
          let countryCode = "";
          let city = "Active Tunnel";
          let isp = "Public Relay";
          let asn = parsed.formatted;
          if (isValidPublicIpv4(exitIp)) {
            const geoTxt = await fetchTextSafe(
              `http://ip-api.com/json/${encodeURIComponent(exitIp)}?fields=status,country,countryCode,city,isp,as`,
              2500
            );
            if (geoTxt) {
              const geo = extractFirstJsonObject(geoTxt);
              if (geo && geo.status === "success") {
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
            flag: countryCode ? countryCodeToFlag(countryCode) : "\u{1F6E1}\uFE0F",
            city,
            isp,
            asn,
            latencyMs: resHttps.latencyMs,
            routedViaProxy: true,
            proxyEndpoint: parsed.formatted
          };
        }
      }
    } catch (err) {
      lastErr = err?.message;
    }
    try {
      const res = await fetchViaProxy(
        lookupUrl,
        parsed.formatted,
        { "User-Agent": "NetDiagIpCheck/1.0", Accept: "application/json" },
        4500,
        1
      );
      const data = extractFirstJsonObject(res.body.toString("utf8"));
      if (data && typeof data.query === "string" && data.query.trim()) {
        const cc = normalizeCountryCode(data.countryCode);
        return {
          ok: true,
          ip: data.query.trim(),
          country: String(data.country || COUNTRY_META[cc]?.name || "Unknown"),
          countryCode: cc,
          flag: countryCodeToFlag(cc),
          city: String(data.city || COUNTRY_META[cc]?.defaultCity || "Unknown"),
          isp: String(data.isp || "Public Relay"),
          asn: String(data.as || parsed.formatted),
          latencyMs: res.latencyMs,
          routedViaProxy: true,
          proxyEndpoint: parsed.formatted
        };
      }
    } catch (err) {
      lastErr = lastErr || err?.message;
    }
    try {
      const res2 = await fetchViaProxy(
        "http://httpbin.org/ip",
        parsed.formatted,
        { "User-Agent": "NetDiagIpCheck/1.0", Accept: "application/json" },
        4e3,
        1
      );
      const data2 = extractFirstJsonObject(res2.body.toString("utf8"));
      if (data2 && typeof data2.origin === "string") {
        return {
          ok: true,
          ip: data2.origin.split(",")[0].trim(),
          country: "Verified Relay Exit",
          countryCode: "",
          flag: "\u{1F6E1}\uFE0F",
          city: "Active Tunnel",
          isp: "Public Relay",
          asn: parsed.formatted,
          latencyMs: res2.latencyMs,
          routedViaProxy: true,
          proxyEndpoint: parsed.formatted
        };
      }
    } catch (err) {
      lastErr = lastErr || err?.message;
    }
    return {
      ok: false,
      ip: "",
      country: "",
      countryCode: "",
      flag: "\u{1F310}",
      city: "",
      isp: "",
      asn: "",
      latencyMs: Date.now() - start,
      routedViaProxy: false,
      proxyEndpoint: parsed.formatted,
      error: lastErr || "Proxy relay could not tunnel IP check"
    };
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5e3);
    const res = await fetch(lookupUrl, {
      signal: controller.signal,
      headers: { "User-Agent": "NetDiagIpCheck/1.0" },
      cache: "no-store"
    });
    clearTimeout(timer);
    if (res.ok) {
      const data = await res.json();
      if (data && data.query) {
        const cc = String(data.countryCode || "").toUpperCase();
        return {
          ok: true,
          ip: String(data.query),
          country: String(data.country || "Direct Server"),
          countryCode: cc,
          flag: countryCodeToFlag(cc),
          city: String(data.city || "Server Region"),
          isp: String(data.isp || "Direct Network"),
          asn: String(data.as || "Direct Server Uplink"),
          latencyMs: Math.max(1, Date.now() - start),
          routedViaProxy: false
        };
      }
    }
  } catch {
  }
  try {
    const res2 = await fetch("https://httpbin.org/ip", { cache: "no-store" });
    const data2 = await res2.json();
    return {
      ok: true,
      ip: String(data2?.origin || "Unknown").split(",")[0].trim(),
      country: "Direct Server Network",
      countryCode: "",
      flag: "\u{1F310}",
      city: "Direct Uplink",
      isp: "Direct Server",
      asn: "Unproxied Direct Connection",
      latencyMs: Math.max(1, Date.now() - start),
      routedViaProxy: false
    };
  } catch (err) {
    return {
      ok: false,
      ip: "",
      country: "",
      countryCode: "",
      flag: "\u{1F310}",
      city: "",
      isp: "",
      asn: "",
      latencyMs: Date.now() - start,
      routedViaProxy: false,
      error: err?.message || "Unable to query outbound IP"
    };
  }
}

// server/desktopServer.ts
var __filename = fileURLToPath(import.meta.url);
var __dirname = path.dirname(__filename);
function escapeHtml(str) {
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
var STORMSIA_SOURCES = {
  all: "https://raw.githubusercontent.com/stormsia/proxy-list/main/working_proxies.txt",
  http: "https://raw.githubusercontent.com/stormsia/proxy-list/main/http.txt",
  socks4: "https://raw.githubusercontent.com/stormsia/proxy-list/main/socks4.txt",
  socks5: "https://raw.githubusercontent.com/stormsia/proxy-list/main/socks5.txt",
  json: "https://stormsia.github.io/proxy-list/proxies.json"
};
var STORMSIA_FALLBACK_CDN = {
  all: "https://cdn.jsdelivr.net/gh/stormsia/proxy-list@main/working_proxies.txt",
  http: "https://cdn.jsdelivr.net/gh/stormsia/proxy-list@main/http.txt",
  socks4: "https://cdn.jsdelivr.net/gh/stormsia/proxy-list@main/socks4.txt",
  socks5: "https://cdn.jsdelivr.net/gh/stormsia/proxy-list@main/socks5.txt"
};
async function fetchWithTimeout(url, timeoutMs = 12e3) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent": "StormsiaProxyHub/1.0",
        "Cache-Control": "no-cache"
      },
      cache: "no-store"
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
async function fetchStormsiaSource(key) {
  const primaryUrl = STORMSIA_SOURCES[key];
  if (primaryUrl) {
    const primary = await fetchWithTimeout(primaryUrl, 1e4);
    if (primary) return { text: primary, usedFallback: false };
  }
  const fallbackUrl = STORMSIA_FALLBACK_CDN[key];
  if (fallbackUrl) {
    const fallback = await fetchWithTimeout(fallbackUrl, 1e4);
    if (fallback) return { text: fallback, usedFallback: true };
  }
  return { text: null, usedFallback: false };
}
function sanitizeProxyLine(raw) {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith("#")) return null;
  const protoMatch = trimmed.match(/^(https?|socks4|socks5):\/\/(.+)$/i);
  const scheme = protoMatch ? protoMatch[1].toLowerCase() : "";
  const body = protoMatch ? protoMatch[2] : trimmed;
  const hostPortPart = body.includes("@") ? body.split("@").pop() || "" : body;
  const colonIdx = hostPortPart.lastIndexOf(":");
  if (colonIdx === -1) return null;
  const host2 = hostPortPart.slice(0, colonIdx).trim();
  const port = Number(hostPortPart.slice(colonIdx + 1).trim());
  if (!host2 || !Number.isInteger(port) || port < 1 || port > 65535) return null;
  if (isPrivateOrRestrictedHost(host2)) return null;
  const ipPort = `${host2}:${port}`;
  return {
    line: scheme ? `${scheme}://${ipPort}` : ipPort,
    ipPort
  };
}
var DEFAULT_FOOTPRINT = {
  id: "default-stealth",
  os: "Windows 11 (23H2)",
  platform: "Win32",
  browser: "Chrome 124.0.6367.60",
  userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  width: 1920,
  height: 1080,
  devicePixelRatio: 1,
  colorDepth: 24,
  cpuCores: 16,
  ramGb: 32,
  gpuVendor: "Google Inc. (NVIDIA)",
  gpuRenderer: "ANGLE (NVIDIA, NVIDIA GeForce RTX 4080 Direct3D11 vs_5_0 ps_5_0, D3D11)",
  timezone: "America/New_York",
  locale: "en-US,en;q=0.9",
  touchPoints: 0,
  audioNoiseApplied: true,
  canvasNoiseApplied: true,
  webrtcShield: true,
  seed: 42197
};
function computeTimezoneOffsetMinutes(tz) {
  const knownOffsets = {
    "America/New_York": 300,
    "America/Chicago": 360,
    "America/Los_Angeles": 480,
    "America/Toronto": 300,
    "Europe/London": 0,
    "Europe/Berlin": -60,
    "Europe/Paris": -60,
    "Asia/Tokyo": -540,
    "Asia/Singapore": -480,
    "Asia/Kolkata": -330,
    "Australia/Sydney": -600,
    UTC: 0
  };
  if (tz in knownOffsets) return knownOffsets[tz];
  try {
    const now = /* @__PURE__ */ new Date();
    const utcStr = now.toLocaleString("en-US", { timeZone: "UTC" });
    const tzStr = now.toLocaleString("en-US", { timeZone: tz });
    return Math.round((new Date(utcStr).getTime() - new Date(tzStr).getTime()) / 6e4);
  } catch {
    return 0;
  }
}
function hashStringToSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0 || 1337;
}
function parseFootprintParam(rawFp, sessionIdParam) {
  if (!rawFp || rawFp.length > 6e3) {
    return { ...DEFAULT_FOOTPRINT, seed: hashStringToSeed(sessionIdParam || "default-stealth") };
  }
  try {
    const b64 = rawFp.replace(/-/g, "+").replace(/_/g, "/");
    const raw = JSON.parse(Buffer.from(b64, "base64").toString("utf-8"));
    const str = (v, fallback, maxLen = 280) => typeof v === "string" && v.trim() ? v.trim().slice(0, maxLen) : fallback;
    const num = (v, fallback, min, max) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
    };
    const id = str(raw?.id || sessionIdParam, "stealth-session", 64);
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
      seed: hashStringToSeed(`${id}|${userAgent}|${gpuRenderer}|${timezone}`)
    };
  } catch {
    return { ...DEFAULT_FOOTPRINT, seed: hashStringToSeed(sessionIdParam || "default-stealth") };
  }
}
function buildStealthUpstreamHeaders(fp) {
  const headers = {
    "User-Agent": fp.userAgent,
    Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
    "Accept-Language": fp.locale,
    "Cache-Control": "no-cache, no-store, must-revalidate",
    Pragma: "no-cache"
  };
  const ua = fp.userAgent;
  const isFirefox = /Firefox\//i.test(ua);
  const isSafariOnly = /Safari\//i.test(ua) && !/Chrome\//i.test(ua) && !/Edg\//i.test(ua);
  const isMobile = fp.touchPoints > 0 || /Mobile|Android|iPhone|iPad/i.test(ua);
  if (!isFirefox && !isSafariOnly) {
    const chromeMatch = ua.match(/Chrome\/(\d+)/i);
    const major = chromeMatch ? chromeMatch[1] : "124";
    const isEdge = /Edg\//i.test(ua);
    headers["Sec-CH-UA"] = isEdge ? `"Chromium";v="${major}", "Microsoft Edge";v="${major}", "Not-A.Brand";v="99"` : `"Chromium";v="${major}", "Google Chrome";v="${major}", "Not-A.Brand";v="99"`;
    headers["Sec-CH-UA-Mobile"] = isMobile ? "?1" : "?0";
    headers["Sec-CH-UA-Platform"] = /Windows/i.test(fp.os) || fp.platform === "Win32" ? '"Windows"' : /macOS|Mac/i.test(fp.os) || fp.platform === "MacIntel" ? '"macOS"' : /Android/i.test(fp.os) ? '"Android"' : /iOS|iPad/i.test(fp.os) ? '"iOS"' : '"Linux"';
  }
  return headers;
}
function buildStealthInjectionScript(fp) {
  const tzOffsetMinutes = computeTimezoneOffsetMinutes(fp.timezone);
  const languages = fp.locale.split(",").map((p) => p.split(";")[0].trim()).filter(Boolean);
  if (languages.length === 0) languages.push("en-US", "en");
  const isFirefox = /Firefox\//i.test(fp.userAgent);
  const isSafariOnly = /Safari\//i.test(fp.userAgent) && !/Chrome\//i.test(fp.userAgent) && !/Edg\//i.test(fp.userAgent);
  const payload = {
    ...fp,
    languages,
    primaryLanguage: languages[0],
    vendor: isSafariOnly ? "Apple Computer, Inc." : isFirefox ? "" : "Google Inc.",
    appVersion: fp.userAgent.replace(/^Mozilla\//i, ""),
    tzOffsetMinutes,
    isChromium: !isFirefox && !isSafariOnly
  };
  const safeJson = JSON.stringify(payload).replace(/</g, "\\u003c").replace(/>/g, "\\u003e");
  return `<script data-stealth-engine="active">(function(){'use strict';var FP=${safeJson};function def(p,k,g){try{Object.defineProperty(p,k,{get:g,enumerable:true,configurable:true});}catch(e){}}var np=window.Navigator&&window.Navigator.prototype;if(np){var fl=Object.freeze(FP.languages.slice());def(np,'userAgent',function(){return FP.userAgent;});def(np,'appVersion',function(){return FP.appVersion;});def(np,'platform',function(){return FP.platform;});def(np,'vendor',function(){return FP.vendor;});def(np,'language',function(){return FP.primaryLanguage;});def(np,'languages',function(){return fl;});def(np,'hardwareConcurrency',function(){return FP.cpuCores;});def(np,'deviceMemory',function(){return FP.ramGb;});def(np,'maxTouchPoints',function(){return FP.touchPoints;});def(np,'webdriver',function(){return false;});}if(window.Screen&&window.Screen.prototype){def(window.Screen.prototype,'width',function(){return FP.width;});def(window.Screen.prototype,'height',function(){return FP.height;});def(window.Screen.prototype,'colorDepth',function(){return FP.colorDepth;});}def(window,'devicePixelRatio',function(){return FP.devicePixelRatio;});function pw(C){if(!C||!C.prototype||!C.prototype.getParameter)return;var o=C.prototype.getParameter;C.prototype.getParameter=function(x){if(x===37445)return FP.gpuVendor;if(x===37446)return FP.gpuRenderer;return o.apply(this,arguments);};}pw(window.WebGLRenderingContext);pw(window.WebGL2RenderingContext);if(window.Intl&&Intl.DateTimeFormat&&Intl.DateTimeFormat.prototype){var oro=Intl.DateTimeFormat.prototype.resolvedOptions;Intl.DateTimeFormat.prototype.resolvedOptions=function(){var r=oro.apply(this,arguments);try{r.timeZone=FP.timezone;r.locale=FP.primaryLanguage;}catch(e){}return r;};}if(Date&&Date.prototype){Date.prototype.getTimezoneOffset=function(){return FP.tzOffsetMinutes;};}if(FP.webrtcShield){var OR=window.RTCPeerConnection||window.webkitRTCPeerConnection;if(OR){var SR=function(c,k){var sc=c?Object.assign({},c):{};sc.iceServers=[];return new OR(sc,k);};SR.prototype=OR.prototype;try{window.RTCPeerConnection=SR;}catch(e){}}}})();</script>`;
}
function buildNetworkTunnelScript(baseUrl, proxyEndpoint, fpParam, sidParam) {
  const cfg = JSON.stringify({ baseUrl, proxy: proxyEndpoint || "", fp: fpParam || "", sid: sidParam || "" }).replace(/</g, "\\u003c");
  return `<script>(function(){var cfg=${cfg};var selfOrigin='';try{selfOrigin=window.location.origin;}catch(e){}function toAbs(raw){if(!raw||typeof raw!=='string')return null;if(/^(data|blob|about|javascript|mailto|tel):/i.test(raw))return null;if(raw.indexOf('/api/proxy-')===0)return null;try{var u=new URL(raw,cfg.baseUrl);if(selfOrigin&&u.origin===selfOrigin&&u.pathname.indexOf('/api/')===0)return null;if(u.protocol!=='http:'&&u.protocol!=='https:')return null;return u.toString();}catch(e){return null;}}function pf(abs){var q='/api/proxy-fetch?url='+encodeURIComponent(abs);if(cfg.proxy)q+='&proxy='+encodeURIComponent(cfg.proxy);if(cfg.fp)q+='&fp='+encodeURIComponent(cfg.fp);if(cfg.sid)q+='&sid='+encodeURIComponent(cfg.sid);return q;}var of=window.fetch;if(typeof of==='function'){try{Object.defineProperty(window,'fetch',{value:function(inp,ini){try{var m=((ini&&ini.method)||(inp&&inp.method)||'GET').toUpperCase();if(m==='GET'||m==='HEAD'){var raw=typeof inp==='string'?inp:(inp&&inp.url?inp.url:'');var abs=toAbs(raw);if(abs)return of.call(window,pf(abs),{method:'GET',credentials:'omit'});}}catch(e){}return of.apply(window,arguments);},writable:true,configurable:true});}catch(e){}}if(window.XMLHttpRequest&&XMLHttpRequest.prototype){var oo=XMLHttpRequest.prototype.open;XMLHttpRequest.prototype.open=function(m,u){try{var mm=String(m||'GET').toUpperCase();if(mm==='GET'||mm==='HEAD'){var abs=toAbs(typeof u==='string'?u:String(u||''));if(abs){var a=Array.prototype.slice.call(arguments);a[1]=pf(abs);return oo.apply(this,a);}}}catch(e){}return oo.apply(this,arguments);};}document.addEventListener('click',function(ev){try{var el=ev.target;while(el&&el.tagName!=='A')el=el.parentElement;if(!el||!el.getAttribute)return;var h=el.getAttribute('href');if(!h||h.charAt(0)==='#')return;if((el.getAttribute('target')||'').toLowerCase()==='_blank')return;var abs=toAbs(h);if(!abs)return;ev.preventDefault();var n='/api/proxy-web?url='+encodeURIComponent(abs);if(cfg.proxy)n+='&proxy='+encodeURIComponent(cfg.proxy);if(cfg.fp)n+='&fp='+encodeURIComponent(cfg.fp);if(cfg.sid)n+='&sid='+encodeURIComponent(cfg.sid);window.location.href=n+'&_t='+Date.now();}catch(e){}},true);})();</script>`;
}
var app = express();
app.use(express.json({ limit: "128kb" }));
app.get("/api/health", (_req, res) => {
  res.json({ ok: true, mode: "desktop-standalone" });
});
app.get("/api/fingerprint-check", (req, res) => {
  const fp = parseFootprintParam(
    typeof req.query.fp === "string" ? req.query.fp : null,
    typeof req.query.sid === "string" ? req.query.sid : null
  );
  const stealth = buildStealthInjectionScript(fp);
  const headersJson = escapeHtml(JSON.stringify(buildStealthUpstreamHeaders(fp), null, 2));
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.send(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Live Fingerprint Verification</title>${stealth}<style>body{font-family:system-ui,sans-serif;background:#090d16;color:#e2e8f0;padding:24px;margin:0}h1{font-size:18px;color:#38bdf8}.card{background:#111827;border:1px solid #1f2937;border-radius:10px;padding:12px 14px;margin:10px 0;font-family:monospace;font-size:12px}pre{white-space:pre-wrap;color:#93c5fd}</style></head><body><h1>Live Spoofed Fingerprint Check (${escapeHtml(fp.os)} \xB7 ${escapeHtml(fp.browser)})</h1><div id="out"></div><div class="card"><strong>Upstream Headers</strong><pre>${headersJson}</pre></div><script>(function(){var o=document.getElementById('out');[['User-Agent',navigator.userAgent],['Platform',navigator.platform],['CPU / RAM',navigator.hardwareConcurrency+' cores / '+navigator.deviceMemory+' GB'],['Timezone',Intl.DateTimeFormat().resolvedOptions().timeZone],['Screen',screen.width+'x'+screen.height+' (DPR '+devicePixelRatio+')']].forEach(function(r){var d=document.createElement('div');d.className='card';d.textContent=r[0]+': '+r[1];o.appendChild(d);});})();</script></body></html>`);
});
app.get("/api/stormsia-proxies", async (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  try {
    const [allRes, httpRes, socks4Res, socks5Res, jsonRes] = await Promise.all([
      fetchStormsiaSource("all"),
      fetchStormsiaSource("http"),
      fetchStormsiaSource("socks4"),
      fetchStormsiaSource("socks5"),
      fetchStormsiaSource("json")
    ]);
    const uniqueIpPorts = /* @__PURE__ */ new Set();
    const parseList = (text) => {
      if (!text) return [];
      const result = [];
      const seen = /* @__PURE__ */ new Set();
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
      ipPortOnly: Array.from(uniqueIpPorts).sort()
    };
    let detailed = [];
    if (jsonRes.text) {
      try {
        const parsedJson = JSON.parse(jsonRes.text);
        const rawArr = Array.isArray(parsedJson) ? parsedJson : Array.isArray(parsedJson?.proxies) ? parsedJson.proxies : [];
        detailed = rawArr.map((item, idx) => {
          const ip = String(item?.ip || item?.host || "").trim();
          const port = Number(item?.port || 0);
          if (!ip || !port || !Number.isInteger(port) || port < 1 || port > 65535 || isPrivateOrRestrictedHost(ip)) return null;
          const rawProto = String(item?.protocol || item?.type || "http").toLowerCase();
          const protocol = ["http", "https", "socks4", "socks5"].includes(rawProto) ? rawProto : "http";
          const ipPort = `${ip}:${port}`;
          uniqueIpPorts.add(ipPort);
          const rawCc = String(item?.country_code || item?.countryCode || item?.cc || item?.country || "").trim().toUpperCase();
          const countryCode = /^[A-Z]{2}$/.test(rawCc) ? rawCc : "";
          const rttVal = Number(item?.rtt_total_ms ?? item?.rtt_handshake_ms ?? item?.rtt_tcp_ms ?? item?.latency ?? 0);
          const uptimeVal = Number(item?.uptime_pct ?? item?.uptime ?? 0);
          const asnOrg = String(item?.asn_org || item?.org || item?.isp || "").trim();
          return {
            id: `stormsia-${idx}-${ipPort}`,
            proxy: `${protocol}://${ipPort}`,
            ip,
            port,
            ipPort,
            protocol,
            country: String(item?.country_name || item?.country || countryCode || "Unknown"),
            countryCode,
            city: String(item?.city || ""),
            latencyMs: rttVal > 0 ? Math.round(rttVal) : null,
            asn: asnOrg || (item?.asn ? `AS${item.asn}` : ""),
            uptime: uptimeVal > 0 ? `${uptimeVal.toFixed(1)}%` : "",
            anonymity: String(item?.anon || item?.anonymity || ""),
            supportsHttps: Boolean(item?.supports_https),
            outIp: String(item?.out_ip || "")
          };
        }).filter(Boolean);
      } catch {
        detailed = [];
      }
    }
    lists.ipPortOnly = Array.from(uniqueIpPorts).sort();
    const now = /* @__PURE__ */ new Date();
    res.json({
      ok: true,
      updatedAt: now.toISOString(),
      formattedTime: now.toLocaleString("en-US"),
      usedFallbackCdn: allRes.usedFallback || httpRes.usedFallback || socks4Res.usedFallback || socks5Res.usedFallback,
      stats: {
        all: lists.all.length,
        http: lists.http.length,
        socks4: lists.socks4.length,
        socks5: lists.socks5.length,
        uniqueIpPort: lists.ipPortOnly.length,
        jsonCount: detailed.length
      },
      lists,
      detailed
    });
  } catch (err) {
    res.status(502).json({ ok: false, error: err?.message || "Failed to fetch proxies" });
  }
});
app.get("/api/test-proxy", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const rawProxy = String(req.query.proxy || "").trim();
  if (!rawProxy) {
    res.status(400).json({ ok: false, error: "Missing proxy parameter" });
    return;
  }
  const protoMatch = rawProxy.match(/^(https?|socks4|socks5):\/\/(.+)$/i);
  const protocol = protoMatch ? protoMatch[1].toLowerCase() : "http";
  const body = protoMatch ? protoMatch[2] : rawProxy;
  const hostPortPart = body.includes("@") ? body.split("@").pop() || "" : body;
  const colonIdx = hostPortPart.lastIndexOf(":");
  if (colonIdx === -1) {
    res.status(400).json({ ok: false, error: "Invalid proxy format. Expected host:port" });
    return;
  }
  const host2 = hostPortPart.slice(0, colonIdx).trim();
  const port = Number(hostPortPart.slice(colonIdx + 1).trim());
  if (!isValidPublicIpv4(host2) || !Number.isInteger(port) || port < 1 || port > 65535) {
    res.status(400).json({ ok: false, error: "Proxy must use a valid public IPv4 address and port." });
    return;
  }
  const formatted = `${protocol}://${host2}:${port}`;
  const ipCheck = await checkOutboundIp(formatted);
  res.json({
    ok: ipCheck.ok,
    latencyMs: ipCheck.latencyMs,
    detectedIp: ipCheck.ok ? ipCheck.ip : void 0,
    country: ipCheck.country,
    countryCode: ipCheck.countryCode,
    city: ipCheck.city,
    isp: ipCheck.isp,
    routedViaProxy: ipCheck.ok,
    error: ipCheck.ok ? void 0 : ipCheck.error || "Proxy could not tunnel traffic",
    proxy: formatted,
    protocol,
    host: host2,
    port,
    checkedAt: (/* @__PURE__ */ new Date()).toISOString()
  });
});
app.get("/api/vpn-relays", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  try {
    const data = await discoverLiveVpnRelays(req.query.refresh === "1");
    res.json(data);
  } catch (err) {
    res.status(502).json({ ok: false, relays: [], error: err?.message || "Failed to discover live VPN relays" });
  }
});
async function handleProbePorts(req, res) {
  res.setHeader("Cache-Control", "no-store");
  try {
    const body = req.method === "POST" ? req.body || {} : {};
    if (req.method !== "POST") {
      if (typeof req.query.endpoints === "string") {
        body.endpoints = req.query.endpoints.split(",").map((s) => s.trim()).filter(Boolean);
      }
      if (typeof req.query.host === "string") body.host = req.query.host.trim();
      if (typeof req.query.ports === "string") {
        body.ports = req.query.ports.split(",").map((p) => Number(p.trim())).filter((n) => Number.isInteger(n));
      }
    }
    if (typeof body.host === "string" && body.host.trim()) {
      const targetHost = body.host.trim();
      if (isPrivateOrRestrictedHost(targetHost)) {
        res.status(403).json({ ok: false, error: "Private or internal hosts are blocked." });
        return;
      }
      const defaultPorts = [80, 443, 8080, 8443, 3128, 1080, 8888, 8e3, 1194, 9050];
      const ports = Array.isArray(body.ports) && body.ports.length > 0 ? body.ports.map((p) => Number(p)).filter((n) => Number.isInteger(n) && n >= 1 && n <= 65535) : defaultPorts;
      const results2 = await scanHostPorts(targetHost, ports, 2200);
      res.json({
        ok: true,
        mode: "host-ports",
        host: targetHost,
        openCount: results2.filter((r) => r.open).length,
        totalChecked: results2.length,
        results: results2,
        checkedAt: (/* @__PURE__ */ new Date()).toISOString()
      });
      return;
    }
    const rawEndpoints = Array.isArray(body.endpoints) ? body.endpoints.map((e) => String(e || "").trim()).filter(Boolean).slice(0, 40) : [];
    if (rawEndpoints.length === 0) {
      res.status(400).json({ ok: false, error: 'Provide either "endpoints" array or "host" parameter.' });
      return;
    }
    const results = await runWithConcurrency(rawEndpoints, 16, (ep) => probeProxyEndpoint(ep, 2600));
    res.json({
      ok: true,
      mode: "endpoints",
      openCount: results.filter((r) => r.open && r.ok).length,
      totalChecked: results.length,
      results,
      checkedAt: (/* @__PURE__ */ new Date()).toISOString()
    });
  } catch (err) {
    res.status(400).json({ ok: false, error: err?.message || "Port probe failed" });
  }
}
app.get("/api/probe-ports", handleProbePorts);
app.post("/api/probe-ports", handleProbePorts);
app.get("/api/my-ip", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const proxyParam = String(req.query.proxy || "").trim();
  if (proxyParam && !parsePublicProxyEndpoint(proxyParam)) {
    res.status(403).json({ ok: false, error: "Invalid or private proxy endpoint blocked." });
    return;
  }
  const result = await checkOutboundIp(proxyParam || null);
  res.json({ ...result, checkedAt: (/* @__PURE__ */ new Date()).toISOString() });
});
app.get("/api/check-session", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const rawTarget = String(req.query.url || "").trim();
  const rawProxy = String(req.query.proxy || "").trim();
  if (!rawTarget) {
    res.status(400).json({ ok: false, error: "Missing url parameter" });
    return;
  }
  const normalizedUrl = /^https?:\/\//i.test(rawTarget) ? rawTarget : `https://${rawTarget}`;
  let targetParsed;
  try {
    targetParsed = new URL(normalizedUrl);
  } catch {
    res.status(400).json({ ok: false, error: "Invalid URL" });
    return;
  }
  if (targetParsed.protocol !== "http:" && targetParsed.protocol !== "https:" || isPrivateOrRestrictedHost(targetParsed.hostname)) {
    res.status(403).json({ ok: false, error: "Private or restricted target host blocked" });
    return;
  }
  const fp = parseFootprintParam(typeof req.query.fp === "string" ? req.query.fp : null, typeof req.query.sid === "string" ? req.query.sid : null);
  const headers = buildStealthUpstreamHeaders(fp);
  const startedAt = Date.now();
  const validProxy = rawProxy ? parsePublicProxyEndpoint(rawProxy) : null;
  if (validProxy) {
    try {
      const proxied = await fetchViaProxy(targetParsed.toString(), validProxy.formatted, headers, 6500, 3);
      const snippet = proxied.body.toString("utf8", 0, Math.min(proxied.body.length, 4096));
      const m = snippet.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      res.json({
        ok: proxied.status >= 200 && proxied.status < 500,
        httpStatus: proxied.status,
        loadTimeSec: Number((proxied.latencyMs / 1e3).toFixed(2)),
        latencyMs: proxied.latencyMs,
        finalUrl: proxied.finalUrl,
        isRedirected: proxied.redirected || proxied.finalUrl !== targetParsed.toString(),
        title: m ? m[1].replace(/\s+/g, " ").trim().slice(0, 120) : "",
        routedViaProxy: true,
        tunnelStatus: "tunneled",
        exitRelay: validProxy.formatted
      });
      return;
    } catch (tunnelErr) {
      try {
        const directRes = await safeDirectFetch(targetParsed.toString(), headers, 6500, 4);
        const elapsed = Math.max(1, Date.now() - startedAt);
        res.json({
          ok: directRes.status >= 200 && directRes.status < 500,
          httpStatus: directRes.status,
          loadTimeSec: Number((elapsed / 1e3).toFixed(2)),
          latencyMs: elapsed,
          finalUrl: directRes.finalUrl,
          isRedirected: directRes.redirected,
          routedViaProxy: false,
          tunnelStatus: "fallback-direct",
          exitRelay: validProxy.formatted,
          tunnelError: tunnelErr?.message || "Relay timed out"
        });
        return;
      } catch (directErr) {
        res.json({ ok: false, httpStatus: 0, tunnelStatus: "failed", error: directErr?.message || tunnelErr?.message });
        return;
      }
    }
  }
  try {
    const directRes = await safeDirectFetch(targetParsed.toString(), headers, 7e3, 4);
    const elapsed = Math.max(1, Date.now() - startedAt);
    res.json({
      ok: directRes.status >= 200 && directRes.status < 500,
      httpStatus: directRes.status,
      loadTimeSec: Number((elapsed / 1e3).toFixed(2)),
      latencyMs: elapsed,
      finalUrl: directRes.finalUrl,
      isRedirected: directRes.redirected,
      routedViaProxy: false,
      tunnelStatus: "direct"
    });
  } catch (err) {
    res.json({ ok: false, httpStatus: 0, tunnelStatus: "failed", error: err?.message || "Request failed" });
  }
});
app.get("/api/proxy-fetch", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Access-Control-Allow-Origin", "*");
  const target = String(req.query.url || "").trim();
  const rawProxy = String(req.query.proxy || "").trim();
  if (!target) {
    res.status(400).json({ error: "Missing url parameter" });
    return;
  }
  try {
    const targetParsed = new URL(target);
    if (targetParsed.protocol !== "http:" && targetParsed.protocol !== "https:" || isPrivateOrRestrictedHost(targetParsed.hostname)) {
      res.status(403).json({ error: "Private or restricted target host blocked" });
      return;
    }
    const fp = parseFootprintParam(typeof req.query.fp === "string" ? req.query.fp : null, typeof req.query.sid === "string" ? req.query.sid : null);
    const headers = buildStealthUpstreamHeaders(fp);
    headers.Accept = "*/*";
    const validProxy = rawProxy ? parsePublicProxyEndpoint(rawProxy) : null;
    if (rawProxy && !validProxy) {
      res.status(403).json({ error: "Invalid or private proxy endpoint blocked" });
      return;
    }
    if (validProxy) {
      const proxied = await fetchViaProxy(targetParsed.toString(), validProxy.formatted, headers, 6500, 2);
      res.status(proxied.status || 200);
      res.setHeader("Content-Type", proxied.headers["content-type"] || "application/octet-stream");
      res.setHeader("X-Tunnel-Mode", "tunneled");
      res.setHeader("X-Tunnel-Proxy", validProxy.formatted);
      res.send(proxied.body);
      return;
    }
    const directRes = await safeDirectFetch(targetParsed.toString(), headers, 7e3, 3);
    res.status(directRes.status || 200);
    res.setHeader("Content-Type", directRes.headers.get("content-type") || "application/octet-stream");
    res.setHeader("X-Tunnel-Mode", "direct");
    res.send(directRes.body);
  } catch (err) {
    res.status(502).json({ error: err?.message || "Tunneled fetch failed" });
  }
});
app.get("/api/proxy-web", async (req, res) => {
  const target = String(req.query.url || "").trim();
  const rawProxy = String(req.query.proxy || "").trim();
  if (!target) {
    res.status(400).json({ error: "Missing url parameter" });
    return;
  }
  const fpParam = typeof req.query.fp === "string" ? req.query.fp : "";
  const sidParam = typeof req.query.sid === "string" ? req.query.sid : "";
  const fp = parseFootprintParam(fpParam || null, sidParam || null);
  const headers = buildStealthUpstreamHeaders(fp);
  const normalizedUrl = /^https?:\/\//i.test(target) ? target : `https://${target}`;
  let targetParsed;
  try {
    targetParsed = new URL(normalizedUrl);
  } catch {
    res.status(400).json({ error: "Invalid target URL" });
    return;
  }
  if (targetParsed.protocol !== "http:" && targetParsed.protocol !== "https:" || isPrivateOrRestrictedHost(targetParsed.hostname)) {
    res.status(403).json({ error: "Restricted or private host is not allowed." });
    return;
  }
  let respStatus = 200;
  let contentType = "text/html";
  let finalFullUrl = targetParsed.toString();
  let rawBodyBuffer = null;
  let tunnelMode = "direct";
  let activeTunnelProxy = "";
  const validProxy = rawProxy ? parsePublicProxyEndpoint(rawProxy) : null;
  if (validProxy) {
    try {
      const proxied = await fetchViaProxy(targetParsed.toString(), validProxy.formatted, headers, 6500, 3);
      respStatus = proxied.status || 200;
      contentType = proxied.headers["content-type"] || "text/html";
      finalFullUrl = proxied.finalUrl || targetParsed.toString();
      rawBodyBuffer = proxied.body;
      tunnelMode = "tunneled";
      activeTunnelProxy = validProxy.formatted;
    } catch {
      tunnelMode = "fallback";
      activeTunnelProxy = validProxy.formatted;
    }
  }
  if (!rawBodyBuffer) {
    try {
      const response = await safeDirectFetch(targetParsed.toString(), headers, 9e3, 4);
      respStatus = response.status || 200;
      contentType = response.headers.get("content-type") || "text/html";
      finalFullUrl = response.finalUrl || targetParsed.toString();
      rawBodyBuffer = response.body;
    } catch {
      res.status(502).send("Failed to load target website.");
      return;
    }
  }
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Tunnel-Mode", tunnelMode);
  if (activeTunnelProxy) res.setHeader("X-Tunnel-Proxy", activeTunnelProxy);
  if (contentType.includes("text/html")) {
    let html = rawBodyBuffer.toString("utf-8").replace(/<meta[^>]+http-equiv=["']?Content-Security-Policy["']?[^>]*>/gi, "");
    const injected = `<base href="${escapeHtml(finalFullUrl)}">
${buildStealthInjectionScript(fp)}
${buildNetworkTunnelScript(finalFullUrl, activeTunnelProxy, fpParam, sidParam)}`;
    if (/<head[^>]*>/i.test(html)) html = html.replace(/<head[^>]*>/i, `$&
${injected}`);
    else html = injected + html;
    res.status(respStatus).setHeader("Content-Type", "text/html; charset=utf-8").send(html);
    return;
  }
  res.status(respStatus).setHeader("Content-Type", contentType).send(rawBodyBuffer);
});
var distCandidates = [
  process.env.DIST_DIR || "",
  path.resolve(__dirname, "..", "dist"),
  path.resolve(process.cwd(), "dist")
].filter(Boolean);
var distDir = distCandidates.find((d) => fs.existsSync(path.join(d, "index.html"))) || path.resolve(__dirname, "..", "dist");
app.use(express.static(distDir, { index: false }));
app.get("*", (_req, res) => {
  const indexHtml = path.join(distDir, "index.html");
  if (fs.existsSync(indexHtml)) {
    res.sendFile(indexHtml);
  } else {
    res.status(404).send("Frontend build not found. Run npm run build first.");
  }
});
var requestedPort = Number(process.env.PORT ?? 3e3);
var host = "127.0.0.1";
var server = http2.createServer(app);
server.listen(requestedPort, host, () => {
  const addr = server.address();
  const actualPort = typeof addr === "object" && addr ? addr.port : requestedPort;
  console.log(`READY_PORT:${actualPort}`);
});
process.on("SIGTERM", () => server.close(() => process.exit(0)));
process.on("SIGINT", () => server.close(() => process.exit(0)));
