"""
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
        res = subprocess.run(
            ["curl.exe", "-s", "--max-time", str(timeout), url],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="ignore"
        )
        if res.returncode == 0 and res.stdout.strip():
            return res.stdout
    except Exception as e:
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

    # 1. Fetch text lists
    for ptype in ["all", "http", "socks4", "socks5"]:
        content = fetch_content(ptype)
        if content:
            lines = [line.strip() for line in content.splitlines() if line.strip()]
            filename = f"proxies_{ptype}.txt"
            filepath = os.path.join(PROXIES_DIR, filename)
            
            with open(filepath, "w", encoding="utf-8") as f:
                f.write("\n".join(lines) + "\n")
            
            stats[ptype] = len(lines)
            print(f" [OK] {filename:<20} -> {len(lines):>5} proxies saved")

            # Extract raw IP:PORT without protocol for scrapers/browser tools
            for line in lines:
                clean = line.replace("http://", "").replace("https://", "").replace("socks4://", "").replace("socks5://", "").strip()
                if clean:
                    all_ip_ports.add(clean)
        else:
            print(f" [FAILED] Could not download {ptype} proxies")
            stats[ptype] = 0

    # 2. Save raw IP:PORT list (proxies_ip_port_only.txt)
    ip_port_path = os.path.join(PROXIES_DIR, "proxies_ip_port_only.txt")
    with open(ip_port_path, "w", encoding="utf-8") as f:
        f.write("\n".join(sorted(all_ip_ports)) + "\n")
    print(f" [OK] {'proxies_ip_port_only.txt':<20} -> {len(all_ip_ports):>5} unique IP:PORT proxies saved")

    # 3. Fetch JSON detailed list
    json_content = fetch_content("json")
    if json_content:
        json_path = os.path.join(PROXIES_DIR, "proxies.json")
        try:
            parsed = json.loads(json_content)
            with open(json_path, "w", encoding="utf-8") as f:
                json.dump(parsed, f, indent=2)
            count = len(parsed) if isinstance(parsed, list) else len(parsed.get("proxies", []))
            stats["json"] = count
            print(f" [OK] {'proxies.json':<20} -> {count:>5} proxy objects with full metadata (Country, Latency, ASN)")
        except Exception as e:
            print(f" [WARN] Failed to parse JSON: {e}")
            with open(json_path, "w", encoding="utf-8") as f:
                f.write(json_content)
            stats["json"] = "Raw saved"

    # 4. Save Status & Summary
    summary_path = os.path.join(BASE_DIR, "last_update_status.txt")
    with open(summary_path, "w", encoding="utf-8") as f:
        f.write(f"Last Updated         : {now_str}\n")
        f.write(f"Total Working Proxies: {stats.get('all', 0)}\n")
        f.write(f"HTTP/HTTPS Proxies   : {stats.get('http', 0)}\n")
        f.write(f"SOCKS4 Proxies       : {stats.get('socks4', 0)}\n")
        f.write(f"SOCKS5 Proxies       : {stats.get('socks5', 0)}\n")
        f.write(f"Unique IP:Port       : {len(all_ip_ports)}\n")

    print("-" * 65)
    print(f"SUCCESS: All proxy files saved in:\n  -> {PROXIES_DIR}")
    print("=" * 65 + "\n")

def main():
    parser = argparse.ArgumentParser(description="Auto Proxy Fetcher")
    parser.add_argument("--loop", type=int, default=0, help="Refresh interval in seconds (0 = run once and exit, e.g. --loop 600 for every 10 mins)")
    args = parser.parse_args()

    if args.loop <= 0:
        fetch_all()
    else:
        interval_min = args.loop // 60
        print(f"\n[DAEMON] Auto-fetch active: Updating every {args.loop}s ({interval_min} minutes).")
        print("Keep this window open. Press Ctrl+C to stop.\n")
        while True:
            try:
                fetch_all()
                print(f"Next update in {interval_min} minutes. Sleeping...")
                time.sleep(args.loop)
            except KeyboardInterrupt:
                print("\n[STOP] Auto-fetch daemon stopped by user.")
                break
            except Exception as e:
                print(f"[ERROR] {e}")
                time.sleep(60)

if __name__ == "__main__":
    main()
