/**
 * StormsIA Auto Proxy Fetcher, Daemon & Live Proxy Tester Engine
 * Integrates stormsia/proxy-list (HTTP, SOCKS4, SOCKS5, IP:PORT only, JSON metadata),
 * 1-Click Update, 10-Minute Auto-Refresh Daemon, live httpbin.org/ip verification,
 * and local Python/Batch automation scripts.
 */

import { validateProxyString } from './tester';
import { FALLBACK_GITHUB_PROXIES } from './githubProxy';

export interface StormsiaProxyObject {
  id: string;
  proxy: string;
  ip: string;
  port: number;
  ipPort: string;
  protocol: string;
  country: string;
  countryCode: string;
  city: string;
  latencyMs: number | null;
  asn: string;
  uptime: string;
  anonymity: string;
}

export interface StormsiaStats {
  all: number;
  http: number;
  socks4: number;
  socks5: number;
  uniqueIpPort: number;
  jsonCount: number;
}

export interface StormsiaDataset {
  ok: boolean;
  updatedAt: string;
  formattedTime: string;
  usedFallbackCdn: boolean;
  isOfflineFallback?: boolean;
  stats: StormsiaStats;
  lists: {
    all: string[];
    http: string[];
    socks4: string[];
    socks5: string[];
    ipPortOnly: string[];
  };
  detailed: StormsiaProxyObject[];
}

export interface LiveProxyTestResult {
  ok: boolean;
  proxy: string;
  protocol?: string;
  host?: string;
  port?: number;
  latencyMs?: number;
  detectedIp?: string;
  statusCode?: number;
  error?: string;
  checkedAt?: string;
}

export interface StormsiaScriptFile {
  id: string;
  filename: string;
  title: string;
  subtitle: string;
  language: 'python' | 'batch' | 'text';
  content: string;
}

function stripProtocol(line: string): string {
  return line
    .replace(/^https?:\/\//i, '')
    .replace(/^socks4:\/\//i, '')
    .replace(/^socks5:\/\//i, '')
    .trim();
}

function buildFallbackDataset(): StormsiaDataset {
  const httpList = FALLBACK_GITHUB_PROXIES.slice();
  const ipPortOnly = Array.from(new Set(httpList.map(stripProtocol))).sort();
  const detailed: StormsiaProxyObject[] = httpList.map((proxy, idx) => {
    const clean = stripProtocol(proxy);
    const [ip, portStr] = clean.split(':');
    return {
      id: `fallback-${idx}-${clean}`,
      proxy,
      ip: ip || clean,
      port: Number(portStr) || 8080,
      ipPort: clean,
      protocol: 'http',
      country: 'Global',
      countryCode: 'GL',
      city: '',
      latencyMs: null,
      asn: 'Curated Fallback Pool',
      uptime: '',
      anonymity: 'Anonymous',
    };
  });

  const now = new Date();
  return {
    ok: true,
    updatedAt: now.toISOString(),
    formattedTime: now.toLocaleString('en-US', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    }),
    usedFallbackCdn: false,
    isOfflineFallback: true,
    stats: {
      all: httpList.length,
      http: httpList.length,
      socks4: 0,
      socks5: 0,
      uniqueIpPort: ipPortOnly.length,
      jsonCount: detailed.length,
    },
    lists: {
      all: httpList,
      http: httpList,
      socks4: [],
      socks5: [],
      ipPortOnly,
    },
    detailed,
  };
}

/**
 * Fetches live StormsIA proxy feeds from our server-side aggregator (/api/stormsia-proxies).
 * Falls back to direct jsDelivr fetch or curated pool if unreachable.
 */
export async function fetchStormsiaProxies(): Promise<StormsiaDataset> {
  try {
    const res = await fetch(`/api/stormsia-proxies?_t=${Date.now()}`, {
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    if (res.ok) {
      const data = (await res.json()) as StormsiaDataset;
      if (data && data.ok && (data.stats.all > 0 || data.stats.http > 0 || data.stats.socks5 > 0)) {
        return data;
      }
    }
  } catch {
    // Fall through to direct browser CDN attempt
  }

  // Client-side jsDelivr CDN fallback
  try {
    const [allText, httpText, socks4Text, socks5Text] = await Promise.all([
      fetch('https://cdn.jsdelivr.net/gh/stormsia/proxy-list@main/working_proxies.txt', { cache: 'no-store' }).then((r) =>
        r.ok ? r.text() : ''
      ),
      fetch('https://cdn.jsdelivr.net/gh/stormsia/proxy-list@main/http.txt', { cache: 'no-store' }).then((r) =>
        r.ok ? r.text() : ''
      ),
      fetch('https://cdn.jsdelivr.net/gh/stormsia/proxy-list@main/socks4.txt', { cache: 'no-store' }).then((r) =>
        r.ok ? r.text() : ''
      ),
      fetch('https://cdn.jsdelivr.net/gh/stormsia/proxy-list@main/socks5.txt', { cache: 'no-store' }).then((r) =>
        r.ok ? r.text() : ''
      ),
    ]);

    const parseSafe = (text: string) => {
      const out: string[] = [];
      const seen = new Set<string>();
      for (const line of text.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        const v = validateProxyString(trimmed);
        if (v.valid && v.formatted && !seen.has(v.formatted)) {
          seen.add(v.formatted);
          out.push(v.formatted);
        }
      }
      return out;
    };

    const all = parseSafe(allText);
    const http = parseSafe(httpText);
    const socks4 = parseSafe(socks4Text);
    const socks5 = parseSafe(socks5Text);

    if (all.length > 0 || http.length > 0 || socks5.length > 0) {
      const uniqueIpSet = new Set<string>();
      [...all, ...http, ...socks4, ...socks5].forEach((p) => uniqueIpSet.add(stripProtocol(p)));
      const ipPortOnly = Array.from(uniqueIpSet).sort();

      const detailed: StormsiaProxyObject[] = all.slice(0, 1500).map((proxy, idx) => {
        const protoMatch = proxy.match(/^(https?|socks4|socks5):\/\//i);
        const protocol = protoMatch ? protoMatch[1].toLowerCase() : 'http';
        const ipPort = stripProtocol(proxy);
        const [ip, portStr] = ipPort.split(':');
        return {
          id: `cdn-${idx}-${ipPort}`,
          proxy,
          ip: ip || ipPort,
          port: Number(portStr) || 8080,
          ipPort,
          protocol,
          country: 'Global',
          countryCode: '',
          city: '',
          latencyMs: null,
          asn: '',
          uptime: '',
          anonymity: '',
        };
      });

      const now = new Date();
      return {
        ok: true,
        updatedAt: now.toISOString(),
        formattedTime: now.toLocaleString('en-US', {
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: true,
        }),
        usedFallbackCdn: true,
        stats: {
          all: all.length,
          http: http.length,
          socks4: socks4.length,
          socks5: socks5.length,
          uniqueIpPort: ipPortOnly.length,
          jsonCount: detailed.length,
        },
        lists: { all, http, socks4, socks5, ipPortOnly },
        detailed,
      };
    }
  } catch {
    // Fall through to curated fallback
  }

  return buildFallbackDataset();
}

/**
 * Tests a single proxy live through our backend /api/test-proxy endpoint (verifies against httpbin.org/ip).
 */
export async function testProxyEndpoint(proxyUrl: string): Promise<LiveProxyTestResult> {
  const clean = proxyUrl.trim();
  if (!clean) {
    return { ok: false, proxy: clean, error: 'Proxy endpoint cannot be empty.' };
  }
  try {
    const res = await fetch(`/api/test-proxy?proxy=${encodeURIComponent(clean)}&_t=${Date.now()}`, {
      cache: 'no-store',
    });
    const data = (await res.json()) as LiveProxyTestResult;
    return data;
  } catch (err: any) {
    return {
      ok: false,
      proxy: clean,
      error: err?.message || 'Unable to reach proxy test endpoint.',
    };
  }
}

/**
 * Builds the exact last_update_status.txt summary format.
 */
export function buildLastUpdateStatusTxt(data: StormsiaDataset | null): string {
  if (!data) {
    return [
      'Last Updated         : Not fetched yet',
      'Total Working Proxies: 0',
      'HTTP/HTTPS Proxies   : 0',
      'SOCKS4 Proxies       : 0',
      'SOCKS5 Proxies       : 0',
      'Unique IP:Port       : 0',
    ].join('\n');
  }
  return [
    `Last Updated         : ${data.formattedTime}`,
    `Total Working Proxies: ${data.stats.all}`,
    `HTTP/HTTPS Proxies   : ${data.stats.http}`,
    `SOCKS4 Proxies       : ${data.stats.socks4}`,
    `SOCKS5 Proxies       : ${data.stats.socks5}`,
    `Unique IP:Port       : ${data.stats.uniqueIpPort}`,
  ].join('\n');
}

/**
 * Helper to trigger a clean client-side file download.
 */
export function downloadTextFile(filename: string, content: string, mimeType = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Desktop Toolkit Scripts (exact integrated files from the user's StormsIA bundle).
 */
export const STORMSIA_TOOLKIT_SCRIPTS: StormsiaScriptFile[] = [
  {
    id: '1_click_bat',
    filename: '1_CLICK_UPDATE_PROXIES.bat',
    title: '1-Click Proxy Updater (.bat)',
    subtitle: 'Double-click on Windows to immediately refresh all proxy files via fetch_proxies.py',
    language: 'batch',
    content: `@echo off
title 1-Click Proxy Updater (stormsia/proxy-list)
color 0A
cls
echo ========================================================
echo   Updating Fresh Live Proxies from stormsia/proxy-list
echo ========================================================
echo.
python "%~dp0fetch_proxies.py"
echo.
echo ========================================================
echo   Proxies updated! Press any key to close this window.
echo ========================================================
pause >nul
`,
  },
  {
    id: 'daemon_bat',
    filename: 'AUTO_REFRESH_DAEMON.bat',
    title: 'Auto Refresh Daemon (.bat)',
    subtitle: 'Runs fetch_proxies.py in a continuous 10-minute loop (600s) on Windows',
    language: 'batch',
    content: `@echo off
title Auto Proxy Fetcher Daemon (Runs every 10 mins)
color 0B
cls
echo ========================================================
echo   Auto Proxy Daemon Active (stormsia/proxy-list)
echo   Updating proxies every 10 minutes automatically...
echo   Keep this window open or minimize it.
echo ========================================================
echo.
python "%~dp0fetch_proxies.py" --loop 600
pause
`,
  },
  {
    id: 'fetch_py',
    filename: 'fetch_proxies.py',
    title: 'Auto Proxy Fetcher (fetch_proxies.py)',
    subtitle: 'Fetches working_proxies, http, socks4, socks5, ip_port_only & proxies.json with CDN fallback',
    language: 'python',
    content: `"""
========================================================================
 Auto Proxy Fetcher - stormsia/proxy-list
 Automatically fetches live HTTP, SOCKS4, and SOCKS5 proxies.
========================================================================
"""

import os
import sys
import time
import json
import argparse
import subprocess
from datetime import datetime

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
PROXIES_DIR = os.path.join(BASE_DIR, "proxies")
os.makedirs(PROXIES_DIR, exist_ok=True)

SOURCES = {
    "all": "https://raw.githubusercontent.com/stormsia/proxy-list/main/working_proxies.txt",
    "http": "https://raw.githubusercontent.com/stormsia/proxy-list/main/http.txt",
    "socks4": "https://raw.githubusercontent.com/stormsia/proxy-list/main/socks4.txt",
    "socks5": "https://raw.githubusercontent.com/stormsia/proxy-list/main/socks5.txt",
    "json": "https://stormsia.github.io/proxy-list/proxies.json"
}

FALLBACK_CDN = {
    "all": "https://cdn.jsdelivr.net/gh/stormsia/proxy-list@main/working_proxies.txt",
    "http": "https://cdn.jsdelivr.net/gh/stormsia/proxy-list@main/http.txt",
    "socks4": "https://cdn.jsdelivr.net/gh/stormsia/proxy-list@main/socks4.txt",
    "socks5": "https://cdn.jsdelivr.net/gh/stormsia/proxy-list@main/socks5.txt"
}

def curl_download(url, timeout=15):
    try:
        curl_bin = "curl.exe" if os.name == "nt" else "curl"
        res = subprocess.run(
            [curl_bin, "-s", "--max-time", str(timeout), url],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="ignore"
        )
        if res.returncode == 0 and res.stdout.strip():
            return res.stdout
    except Exception:
        pass
    return None

def fetch_content(key):
    url = SOURCES.get(key)
    content = curl_download(url)
    if not content and key in FALLBACK_CDN:
        content = curl_download(FALLBACK_CDN[key])
    return content

def fetch_all():
    print("=" * 65)
    now_str = datetime.now().strftime("%Y-%m-%d %I:%M:%S %p")
    print(f"[{now_str}] Fetching fresh live proxies from stormsia/proxy-list...")
    print("=" * 65)

    stats = {}
    all_ip_ports = set()

    for ptype in ["all", "http", "socks4", "socks5"]:
        content = fetch_content(ptype)
        if content:
            lines = [line.strip() for line in content.splitlines() if line.strip()]
            filename = f"proxies_{ptype}.txt"
            filepath = os.path.join(PROXIES_DIR, filename)

            with open(filepath, "w", encoding="utf-8") as f:
                f.write("\\n".join(lines) + "\\n")

            stats[ptype] = len(lines)
            print(f" [OK] {filename:<20} -> {len(lines):>5} proxies saved")

            for line in lines:
                clean = line.replace("http://", "").replace("https://", "").replace("socks4://", "").replace("socks5://", "").strip()
                if clean:
                    all_ip_ports.add(clean)
        else:
            print(f" [FAILED] Could not download {ptype} proxies")
            stats[ptype] = 0

    ip_port_path = os.path.join(PROXIES_DIR, "proxies_ip_port_only.txt")
    with open(ip_port_path, "w", encoding="utf-8") as f:
        f.write("\\n".join(sorted(all_ip_ports)) + "\\n")
    print(f" [OK] {'proxies_ip_port_only.txt':<20} -> {len(all_ip_ports):>5} unique IP:PORT proxies saved")

    json_content = fetch_content("json")
    if json_content:
        json_path = os.path.join(PROXIES_DIR, "proxies.json")
        try:
            parsed = json.loads(json_content)
            with open(json_path, "w", encoding="utf-8") as f:
                json.dump(parsed, f, indent=2)
            count = len(parsed) if isinstance(parsed, list) else len(parsed.get("proxies", []))
            stats["json"] = count
            print(f" [OK] {'proxies.json':<20} -> {count:>5} proxy objects with full metadata")
        except Exception as e:
            print(f" [WARN] Failed to parse JSON: {e}")
            with open(json_path, "w", encoding="utf-8") as f:
                f.write(json_content)
            stats["json"] = "Raw saved"

    summary_path = os.path.join(BASE_DIR, "last_update_status.txt")
    with open(summary_path, "w", encoding="utf-8") as f:
        f.write(f"Last Updated         : {now_str}\\n")
        f.write(f"Total Working Proxies: {stats.get('all', 0)}\\n")
        f.write(f"HTTP/HTTPS Proxies   : {stats.get('http', 0)}\\n")
        f.write(f"SOCKS4 Proxies       : {stats.get('socks4', 0)}\\n")
        f.write(f"SOCKS5 Proxies       : {stats.get('socks5', 0)}\\n")
        f.write(f"Unique IP:Port       : {len(all_ip_ports)}\\n")

    print("-" * 65)
    print(f"SUCCESS: All proxy files saved in:\\n  -> {PROXIES_DIR}")
    print("=" * 65 + "\\n")

def main():
    parser = argparse.ArgumentParser(description="Auto Proxy Fetcher")
    parser.add_argument("--loop", type=int, default=0, help="Refresh interval in seconds (e.g. --loop 600)")
    args = parser.parse_args()

    if args.loop <= 0:
        fetch_all()
    else:
        interval_min = args.loop // 60
        print(f"\\n[DAEMON] Auto-fetch active: Updating every {args.loop}s ({interval_min} minutes).")
        print("Keep this window open. Press Ctrl+C to stop.\\n")
        while True:
            try:
                fetch_all()
                print(f"Next update in {interval_min} minutes. Sleeping...")
                time.sleep(args.loop)
            except KeyboardInterrupt:
                print("\\n[STOP] Auto-fetch daemon stopped by user.")
                break
            except Exception as e:
                print(f"[ERROR] {e}")
                time.sleep(60)

if __name__ == "__main__":
    main()
`,
  },
  {
    id: 'use_proxy_py',
    filename: 'use_proxy_example.py',
    title: 'Rotating Proxy Example (use_proxy_example.py)',
    subtitle: 'Picks random downloaded HTTP/SOCKS5 proxies and verifies IP through httpbin.org/ip',
    language: 'python',
    content: `"""
========================================================================
 Example Script: How to use downloaded proxies in Python
========================================================================
"""

import os
import random
import requests

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
PROXIES_HTTP_FILE = os.path.join(BASE_DIR, "proxies", "proxies_http.txt")
PROXIES_SOCKS5_FILE = os.path.join(BASE_DIR, "proxies", "proxies_socks5.txt")

def get_random_proxy(proxy_type="http"):
    filepath = PROXIES_HTTP_FILE if proxy_type == "http" else PROXIES_SOCKS5_FILE
    if not os.path.exists(filepath):
        print(f"[!] Proxy file not found: {filepath}. Run fetch_proxies.py first!")
        return None

    with open(filepath, "r", encoding="utf-8") as f:
        proxies = [line.strip() for line in f if line.strip()]

    if not proxies:
        return None
    return random.choice(proxies)

def test_request_with_proxy(proxy_url):
    print(f"\\n[+] Testing proxy: {proxy_url}")
    proxies = {
        "http": proxy_url,
        "https": proxy_url
    }

    try:
        response = requests.get("https://httpbin.org/ip", proxies=proxies, timeout=10)
        print("[SUCCESS] Proxy connected successfully!")
        print(f"Response: {response.json()}")
        return True
    except Exception as e:
        print(f"[FAILED] Proxy error: {e}")
        return False

def main():
    print("=" * 60)
    print(" Proxy Usage Demo")
    print("=" * 60)

    print("Attempting request through a live HTTP proxy...")
    for attempt in range(5):
        proxy = get_random_proxy("http")
        if proxy:
            success = test_request_with_proxy(proxy)
            if success:
                break
        else:
            print("No proxies available.")
            break

if __name__ == "__main__":
    main()
`,
  },
  {
    id: 'how_to_use',
    filename: 'HOW_TO_USE.txt',
    title: 'Usage & Antidetect Guide (HOW_TO_USE.txt)',
    subtitle: 'Step-by-step instructions for AdsPower, Dolphin, GoLogin, Python requests & Windows Daemon',
    language: 'text',
    content: `========================================================================
 STORM-SIA PROXY LIST AUTO-FETCHER & USAGE GUIDE
========================================================================

1. GENERATED FILES:
------------------------------------------------------------------------
- proxies_all.txt          -> All 1,100+ live working proxies
- proxies_http.txt         -> HTTP & HTTPS proxies
- proxies_socks5.txt       -> SOCKS5 proxies
- proxies_socks4.txt       -> SOCKS4 proxies
- proxies_ip_port_only.txt -> Raw "IP:PORT" format (no protocol prefix)
- proxies.json             -> Full metadata (Country, Latency, ASN, Uptime)
- last_update_status.txt   -> Last update timestamp and total proxy counts

- 1_CLICK_UPDATE_PROXIES.bat -> Double-click for instant 1-second refresh
- AUTO_REFRESH_DAEMON.bat    -> Keeps proxies updated every 10 minutes
- fetch_proxies.py           -> Python fetcher with GitHub + jsDelivr fallback
- use_proxy_example.py       -> Rotating proxy tester against httpbin.org/ip

2. HOW TO USE:
------------------------------------------------------------------------
A) DIRECT COPY FOR ANTIDETECT BROWSERS (AdsPower, Dolphin, GoLogin):
   Open proxies_ip_port_only.txt or copy directly from the web dashboard.

B) USE IN PYTHON (requests):
   import requests
   proxy = "http://116.203.139.209:8080"
   res = requests.get("https://httpbin.org/ip", proxies={"http": proxy, "https": proxy}, timeout=10)
   print(res.json())

C) ROTATING PROXIES:
   Run: python use_proxy_example.py
`,
  },
];
