"""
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
    print(f"\n[+] Testing proxy: {proxy_url}")
    proxies = {
        "http": proxy_url,
        "https": proxy_url
    }
    
    try:
        # Check current IP through proxy
        response = requests.get("https://httpbin.org/ip", proxies=proxies, timeout=10)
        print(f"[SUCCESS] Proxy connected successfully!")
        print(f"Response: {response.json()}")
        return True
    except Exception as e:
        print(f"[FAILED] Proxy error: {e}")
        return False

def main():
    print("=" * 60)
    print(" Proxy Usage Demo")
    print("=" * 60)
    
    # 1. Try a few random HTTP proxies from our list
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
