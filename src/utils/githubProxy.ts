/**
 * Utility to fetch and format public IP/proxy lists directly from open GitHub repositories:
 * - monosans/proxy-list (https://github.com/monosans/proxy-list)
 * - TheSpeedX/PROXY-List (https://github.com/TheSpeedX/SOCKS-List)
 * 
 * Provides fallback curated list if network/rate-limiting prevents direct fetch.
 */

import { validateProxyString } from './tester';

export interface GitHubProxySource {
  id: string;
  name: string;
  repo: string;
  url: string;
}

export const GITHUB_PROXY_SOURCES: GitHubProxySource[] = [
  {
    id: 'stormsia',
    name: 'stormsia/proxy-list (Live All/HTTP/SOCKS)',
    repo: 'https://github.com/stormsia/proxy-list',
    url: 'https://raw.githubusercontent.com/stormsia/proxy-list/main/http.txt',
  },
  {
    id: 'monosans',
    name: 'monosans/proxy-list',
    repo: 'https://github.com/monosans/proxy-list',
    url: 'https://raw.githubusercontent.com/monosans/proxy-list/main/proxies/http.txt',
  },
  {
    id: 'thespeedx',
    name: 'TheSpeedX/PROXY-List',
    repo: 'https://github.com/TheSpeedX/SOCKS-List',
    url: 'https://raw.githubusercontent.com/TheSpeedX/SOCKS-List/master/http.txt',
  },
];

export const FALLBACK_GITHUB_PROXIES: string[] = [
  'http://45.132.252.25:49156',
  'http://5.129.254.49:8888',
  'http://5.129.249.123:1080',
  'http://85.8.47.208:7080',
  'http://85.8.47.198:7080',
  'http://185.199.229.156:7492',
  'http://185.199.228.220:7300',
  'http://198.23.239.134:6540',
  'http://207.244.217.165:6712',
  'http://107.172.163.27:6543',
  'http://64.137.42.112:5157',
  'http://173.211.0.148:6641',
  'http://161.123.152.115:5868',
  'http://167.160.180.203:6750',
  'http://154.36.110.199:6853',
  'http://173.0.9.70:5653',
  'http://173.0.9.209:5792',
  'http://166.88.58.10:5735',
  'http://154.21.75.122:6499',
  'http://154.21.75.148:6525',
];

export async function fetchProxiesFromGitHub(
  sourceId: string = 'stormsia',
  count: number = 100
): Promise<{ proxies: string[]; sourceName: string; isFallback: boolean }> {
  const source = GITHUB_PROXY_SOURCES.find((s) => s.id === sourceId) || GITHUB_PROXY_SOURCES[0];

  if (source.id === 'stormsia') {
    try {
      const apiRes = await fetch(`/api/stormsia-proxies?_t=${Date.now()}`, {
        cache: 'no-store',
        headers: { Accept: 'application/json' },
      });
      if (apiRes.ok) {
        const data = await apiRes.json();
        const pool: string[] = Array.isArray(data?.lists?.http) && data.lists.http.length > 0
          ? data.lists.http
          : Array.isArray(data?.lists?.all)
            ? data.lists.all
            : [];
        const validProxies: string[] = [];
        for (const line of pool) {
          const v = validateProxyString(line);
          if (v.valid && v.formatted) {
            validProxies.push(v.formatted);
            if (validProxies.length >= count) break;
          }
        }
        if (validProxies.length > 0) {
          return {
            proxies: validProxies,
            sourceName: data.usedFallbackCdn ? 'stormsia/proxy-list (jsDelivr CDN)' : 'stormsia/proxy-list (Live)',
            isFallback: false,
          };
        }
      }
    } catch {
      // Fall through to direct fetch below
    }
  }

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 6000);

    const res = await fetch(source.url, {
      signal: controller.signal,
      headers: {
        Accept: 'text/plain',
      },
    });

    clearTimeout(timeoutId);

    if (!res.ok) {
      throw new Error(`GitHub response status: ${res.status}`);
    }

    const text = await res.text();
    const rawLines = text
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#') && l.includes(':'));

    if (rawLines.length === 0) {
      throw new Error('No valid proxies found in response');
    }

    // Validate, sanitize and secure each proxy endpoint (strips invalid/private/loopback IPs)
    const validProxies: string[] = [];
    for (const line of rawLines) {
      const v = validateProxyString(line);
      if (v.valid && v.formatted) {
        validProxies.push(v.formatted);
        if (validProxies.length >= count) break;
      }
    }

    if (validProxies.length === 0) {
      throw new Error('No valid public proxies found in response');
    }

    return {
      proxies: validProxies,
      sourceName: source.name,
      isFallback: false,
    };
  } catch (err) {
    console.warn(`Direct GitHub proxy fetch failed (${err}), using curated GitHub fallback list:`, err);
    const sanitizedFallbacks = FALLBACK_GITHUB_PROXIES
      .map((p) => validateProxyString(p).formatted)
      .filter((p): p is string => Boolean(p))
      .slice(0, count);

    return {
      proxies: sanitizedFallbacks,
      sourceName: `${source.name} (Curated)`,
      isFallback: true,
    };
  }
}
