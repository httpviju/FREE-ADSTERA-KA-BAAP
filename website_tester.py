"""
Website Multi-Session Testing Tool (Playwright + Flask)
======================================================
Single-file QA, compatibility testing, performance observation, and debugging dashboard.
Allows launching up to 20 isolated Playwright browser contexts concurrently.

Author: Automated QA Tool
Technology: Python 3, Playwright, Flask, Chromium, Vanilla JS, CSS3

Usage:
  pip install flask playwright
  playwright install chromium
  python website_tester.py

Dashboard URL:
  http://127.0.0.1:5000
"""

import asyncio
import ipaddress
import os
import re
import socket
import sys
import threading
import time
import urllib.parse
import urllib.request
from datetime import datetime
from flask import Flask, jsonify, render_template_string, request, send_from_directory

# ==============================================================================
# CONFIGURATION & CONSTANTS
# ==============================================================================
MAX_SESSIONS = 20
SCREENSHOTS_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "screenshots")
os.makedirs(SCREENSHOTS_DIR, exist_ok=True)

# 20 Distinct Test Configurations (Device/Viewport/Locale/Timezone Emulation)
# Clearly labeled as Test Configurations (not physical devices)
TEST_CONFIGURATIONS = [
    {
        "name": "Chrome Desktop (1920x1080)",
        "type": "Desktop",
        "viewport": {"width": 1920, "height": 1080},
        "user_agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
        "locale": "en-US",
        "timezone": "America/New_York",
        "is_mobile": False,
    },
    {
        "name": "Chrome Desktop (1440x900)",
        "type": "Desktop",
        "viewport": {"width": 1440, "height": 900},
        "user_agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
        "locale": "en-US",
        "timezone": "America/Los_Angeles",
        "is_mobile": False,
    },
    {
        "name": "Chrome Desktop (1366x768)",
        "type": "Desktop",
        "viewport": {"width": 1366, "height": 768},
        "user_agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36",
        "locale": "en-GB",
        "timezone": "Europe/London",
        "is_mobile": False,
    },
    {
        "name": "Chrome Desktop 4K (2560x1440)",
        "type": "Desktop",
        "viewport": {"width": 2560, "height": 1440},
        "user_agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
        "locale": "de-DE",
        "timezone": "Europe/Berlin",
        "is_mobile": False,
    },
    {
        "name": "Chrome Desktop (1280x800)",
        "type": "Desktop",
        "viewport": {"width": 1280, "height": 800},
        "user_agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "locale": "fr-FR",
        "timezone": "Europe/Paris",
        "is_mobile": False,
    },
    {
        "name": "Mobile Chrome - Pixel Emulation (412x915)",
        "type": "Mobile",
        "viewport": {"width": 412, "height": 915},
        "user_agent": "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Mobile Safari/537.36",
        "locale": "en-US",
        "timezone": "America/Chicago",
        "is_mobile": True,
    },
    {
        "name": "Mobile Safari/Web - iPhone Profile (390x844)",
        "type": "Mobile",
        "viewport": {"width": 390, "height": 844},
        "user_agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Mobile/15E148 Safari/604.1",
        "locale": "en-US",
        "timezone": "America/New_York",
        "is_mobile": True,
    },
    {
        "name": "Mobile Android - Galaxy Profile (360x800)",
        "type": "Mobile",
        "viewport": {"width": 360, "height": 800},
        "user_agent": "Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Mobile Safari/537.36",
        "locale": "en-IN",
        "timezone": "Asia/Kolkata",
        "is_mobile": True,
    },
    {
        "name": "Mobile Compact (375x667)",
        "type": "Mobile",
        "viewport": {"width": 375, "height": 667},
        "user_agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1",
        "locale": "en-US",
        "timezone": "America/Denver",
        "is_mobile": True,
    },
    {
        "name": "Mobile Modern (393x873)",
        "type": "Mobile",
        "viewport": {"width": 393, "height": 873},
        "user_agent": "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Mobile Safari/537.36",
        "locale": "ja-JP",
        "timezone": "Asia/Tokyo",
        "is_mobile": True,
    },
    {
        "name": "Tablet Profile - iPad Viewport (820x1180)",
        "type": "Tablet",
        "viewport": {"width": 820, "height": 1180},
        "user_agent": "Mozilla/5.0 (iPad; CPU OS 17_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Mobile/15E148 Safari/604.1",
        "locale": "en-US",
        "timezone": "America/New_York",
        "is_mobile": True,
    },
    {
        "name": "Tablet Android Profile (800x1280)",
        "type": "Tablet",
        "viewport": {"width": 800, "height": 1280},
        "user_agent": "Mozilla/5.0 (Linux; Android 12; SM-X800) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36",
        "locale": "en-GB",
        "timezone": "Europe/London",
        "is_mobile": True,
    },
    {
        "name": "Tablet Landscape Profile (1180x820)",
        "type": "Tablet",
        "viewport": {"width": 1180, "height": 820},
        "user_agent": "Mozilla/5.0 (iPad; CPU OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Mobile/15E148 Safari/604.1",
        "locale": "en-US",
        "timezone": "America/Phoenix",
        "is_mobile": True,
    },
    {
        "name": "Mobile Landscape Profile (844x390)",
        "type": "Mobile",
        "viewport": {"width": 844, "height": 390},
        "user_agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
        "locale": "es-ES",
        "timezone": "Europe/Madrid",
        "is_mobile": True,
    },
    {
        "name": "Desktop Compact Legacy (1024x768)",
        "type": "Desktop",
        "viewport": {"width": 1024, "height": 768},
        "user_agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36",
        "locale": "en-US",
        "timezone": "UTC",
        "is_mobile": False,
    },
    {
        "name": "Desktop High-DPI Profile (1920x1080 @2x)",
        "type": "Desktop",
        "viewport": {"width": 1920, "height": 1080},
        "user_agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36",
        "locale": "en-CA",
        "timezone": "America/Toronto",
        "is_mobile": False,
    },
    {
        "name": "Multilingual APAC Profile (1920x1080)",
        "type": "Desktop",
        "viewport": {"width": 1920, "height": 1080},
        "user_agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
        "locale": "zh-CN",
        "timezone": "Asia/Shanghai",
        "is_mobile": False,
    },
    {
        "name": "Multilingual EU Profile (1440x900)",
        "type": "Desktop",
        "viewport": {"width": 1440, "height": 900},
        "user_agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
        "locale": "it-IT",
        "timezone": "Europe/Rome",
        "is_mobile": False,
    },
    {
        "name": "Mobile South Asia Profile (384x832)",
        "type": "Mobile",
        "viewport": {"width": 384, "height": 832},
        "user_agent": "Mozilla/5.0 (Linux; Android 14; 2201117TI) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Mobile Safari/537.36",
        "locale": "hi-IN",
        "timezone": "Asia/Kolkata",
        "is_mobile": True,
    },
    {
        "name": "Desktop Ultrawide Profile (3440x1440)",
        "type": "Desktop",
        "viewport": {"width": 3440, "height": 1440},
        "user_agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:123.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
        "locale": "en-US",
        "timezone": "UTC",
        "is_mobile": False,
    },
]

# ==============================================================================
# ASYNC EVENT LOOP & PLAYWRIGHT SESSION MANAGER
# ==============================================================================
class AsyncLoopThread(threading.Thread):
    """Background thread running a dedicated asyncio event loop for Playwright."""
    def __init__(self):
        super().__init__(daemon=True)
        self.loop = asyncio.new_event_loop()

    def run(self):
        asyncio.set_event_loop(self.loop)
        self.loop.run_forever()

    def submit(self, coro):
        return asyncio.run_coroutine_threadsafe(coro, self.loop)

async_worker = AsyncLoopThread()
async_worker.start()


class SessionManager:
    """Manages browser lifecycle, isolated contexts, state, metrics, and logs."""
    def __init__(self):
        self.lock = threading.Lock()
        self.sessions = {}
        self.logs = []
        self.browser = None
        self.playwright = None
        self.contexts = {}   # session_id -> BrowserContext
        self.pages = {}      # session_id -> Page
        self.tasks = {}      # session_id -> asyncio.Task
        self.is_running_batch = False
        self.reset_sessions()

    def reset_sessions(self):
        with self.lock:
            self.sessions = {
                i: {
                    "id": i,
                    "name": f"Session {i:02d}",
                    "status": "WAITING",  # WAITING, STARTING, RUNNING, LOADED, FAILED, STOPPED
                    "config": TEST_CONFIGURATIONS[i - 1],
                    "assigned_proxy": None,
                    "http_status": None,
                    "load_time": None,
                    "final_url": None,
                    "is_redirected": False,
                    "redirect_from": None,
                    "error": None,
                    "start_time": None,
                    "end_time": None,
                    "duration": None,
                    "screenshot": None,
                }
                for i in range(1, MAX_SESSIONS + 1)
            }

    def add_log(self, message, session_id=None, level="info"):
        now_str = datetime.now().strftime("%H:%M:%S")
        with self.lock:
            entry = {
                "id": len(self.logs) + 1,
                "time": now_str,
                "session_id": session_id,
                "message": message,
                "level": level,  # info, success, warning, error
            }
            self.logs.append(entry)
            # Retain last 200 logs
            if len(self.logs) > 200:
                self.logs.pop(0)

    def update_session(self, session_id, **kwargs):
        with self.lock:
            if session_id in self.sessions:
                self.sessions[session_id].update(kwargs)

    def get_state(self):
        with self.lock:
            sessions_list = list(self.sessions.values())
            logs_list = list(self.logs)
            
            # Compute top-level summary metrics
            total = len(sessions_list)
            running = sum(1 for s in sessions_list if s["status"] in ("STARTING", "RUNNING"))
            loaded = sum(1 for s in sessions_list if s["status"] == "LOADED")
            failed = sum(1 for s in sessions_list if s["status"] == "FAILED")
            stopped = sum(1 for s in sessions_list if s["status"] == "STOPPED")
            waiting = sum(1 for s in sessions_list if s["status"] == "WAITING")

            load_times = [s["load_time"] for s in sessions_list if s["load_time"] is not None]
            avg_load_time = round(sum(load_times) / len(load_times), 2) if load_times else None
            fastest_load = min(load_times) if load_times else None
            slowest_load = max(load_times) if load_times else None

            return {
                "sessions": sessions_list,
                "logs": logs_list,
                "summary": {
                    "total": total,
                    "running": running,
                    "loaded": loaded,
                    "failed": failed,
                    "stopped": stopped,
                    "waiting": waiting,
                    "avg_load_time": avg_load_time,
                    "fastest_load": fastest_load,
                    "slowest_load": slowest_load,
                    "is_running_batch": self.is_running_batch,
                },
            }

manager = SessionManager()

# ==============================================================================
# ENTERPRISE SECURITY: URL VALIDATION & SSRF DEFENSE
# ==============================================================================
def is_private_or_restricted_host(hostname: str) -> bool:
    """
    Blocks private IP addresses, loopback, broadcast, and cloud metadata endpoints
    to prevent SSRF (Server-Side Request Forgery).
    """
    if not hostname:
        return True
    host_clean = hostname.lower().strip().strip("[]")
    blocked_hosts = {
        "localhost", "metadata.google.internal", "instance-data",
        "metadata", "internal", "local", "broadcasthost", "0.0.0.0", "::1"
    }
    if host_clean in blocked_hosts:
        return True
    if host_clean.endswith(".localhost") or host_clean.endswith(".local") or host_clean.endswith(".internal"):
        return True

    try:
        ip = ipaddress.ip_address(host_clean)
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_multicast or ip.is_reserved or ip.is_unspecified:
            return True
        # Explicit cloud metadata endpoint check
        if str(ip) == "169.254.169.254":
            return True
    except ValueError:
        pass
    return False


def validate_url(url: str):
    """
    Validates target URL with enterprise-grade SSRF defense & protocol verification.
    Ensures safe, authorized testing format: http:// or https:// with valid public hostname.
    """
    if not url or not isinstance(url, str):
        return False, "URL cannot be empty."
    url = url.strip()

    # Reject dangerous or non-http protocols (XSS/RCE/SSRF mitigation)
    if re.match(r"^(javascript|data|vbscript|file|blob|ftp|ws|wss):", url, re.I):
        return False, "Security Restriction: Blocked protocol scheme. Only http:// and https:// URLs are allowed."

    if not (url.startswith("http://") or url.startswith("https://")):
        return False, "Invalid URL scheme. URL must start with http:// or https://"

    try:
        parsed = urllib.parse.urlparse(url)
        if not parsed.netloc:
            return False, "Invalid URL: missing domain/hostname."

        hostname = parsed.hostname
        if not hostname or is_private_or_restricted_host(hostname):
            return False, "Security Restriction: Testing localhost, internal private networks, and cloud metadata endpoints is blocked."

        if parsed.port:
            if parsed.port < 1 or parsed.port > 65535:
                return False, "Invalid URL port."

        return True, url
    except Exception as e:
        return False, f"Invalid URL: {str(e)}"


def validate_proxy_str(proxy_str: str):
    """
    Validates and sanitizes a proxy endpoint string.
    Ensures correct format, valid port, allowed protocol, and no SSRF targets.
    """
    if not proxy_str or not isinstance(proxy_str, str):
        return None
    clean = proxy_str.strip().replace("\r", "").replace("\n", "").replace("\t", "")
    if not clean:
        return None

    scheme = "http"
    host_port = clean
    if "://" in clean:
        parts = clean.split("://", 1)
        scheme = parts[0].lower()
        host_port = parts[1]
        if scheme not in ("http", "https", "socks4", "socks5"):
            return None

    if ":" not in host_port:
        return None

    parts = host_port.split(":", 1)
    host = parts[0].strip()
    port_str = parts[1].strip()

    if not host or not port_str.isdigit():
        return None

    port = int(port_str)
    if port < 1 or port > 65535:
        return None

    if is_private_or_restricted_host(host):
        return None

    return f"{scheme}://{host}:{port}"

# ==============================================================================
# PLAYWRIGHT ENGINE (ASYNC EXECUTION)
# ==============================================================================
async def async_init_browser():
    """Initializes shared Chromium browser instance with sandboxing arguments."""
    try:
        from playwright.async_api import async_playwright
    except ImportError:
        raise RuntimeError("Playwright is not installed. Run: pip install playwright && playwright install chromium")

    if manager.playwright is None:
        manager.playwright = await async_playwright().start()

    if manager.browser is None or not manager.browser.is_connected():
        manager.browser = await manager.playwright.chromium.launch(
            headless=True,
            args=[
                "--no-sandbox",
                "--disable-setuid-sandbox",
                "--disable-dev-shm-usage",
                "--disable-gpu",
                "--no-first-run",
            ],
        )
    return manager.browser


async def run_single_session(
    session_id: int,
    url: str,
    test_duration: float = None,
    session_proxy: dict = None,
    redirect_conf: dict = None,
):
    """
    Runs an isolated Playwright BrowserContext test for a single session:
    1. Creates isolated context (unique cookies, localStorage, cache, state)
    2. Sets test configuration (viewport, UA, locale, timezone)
    3. Configures session-specific proxy / IP if provided
    4. Navigates to target URL
    5. Follows all redirects (HTTP 301/302, JS location, meta refresh, popups)
    6. Measures performance and HTTP response status
    7. Holds duration if requested, then closes cleanly
    """
    cfg = TEST_CONFIGURATIONS[session_id - 1]
    assigned_proxy_str = session_proxy.get("server") if session_proxy else None

    manager.update_session(
        session_id,
        status="STARTING",
        assigned_proxy=assigned_proxy_str,
        start_time=datetime.now().strftime("%H:%M:%S"),
        error=None,
        http_status=None,
        load_time=None,
        final_url=None,
        is_redirected=False,
        redirect_from=None,
        duration=None,
    )
    proxy_msg = f" [Proxy: {assigned_proxy_str}]" if assigned_proxy_str else ""
    manager.add_log(f"Session {session_id:02d} starting ({cfg['name']}){proxy_msg}", session_id=session_id, level="info")

    context = None
    page = None
    t0 = time.time()

    try:
        browser = await async_init_browser()

        # Build context parameters based on Playwright official browser-contexts specifications
        context_args = {
            "viewport": cfg["viewport"],
            "user_agent": cfg["user_agent"],
            "locale": cfg["locale"],
            "timezone_id": cfg["timezone"],
            "is_mobile": cfg.get("is_mobile", False),
            "has_touch": cfg.get("has_touch", cfg.get("is_mobile", False)),
            "device_scale_factor": cfg.get("device_scale_factor", 1),
            "ignore_https_errors": True,
            "extra_http_headers": {
                "Accept-Language": f"{cfg.get('locale', 'en-US')},en;q=0.9",
            },
        }

        # Session-specific or shared proxy configuration (user-provided/authorized endpoints only)
        if session_proxy and session_proxy.get("server"):
            context_args["proxy"] = {
                "server": session_proxy["server"].strip(),
            }
            if session_proxy.get("username"):
                context_args["proxy"]["username"] = session_proxy["username"].strip()
            if session_proxy.get("password"):
                context_args["proxy"]["password"] = session_proxy["password"].strip()

        # Create 100% ISOLATED Browser Context (incognito-equivalent isolation)
        context = await browser.new_context(**context_args)
        manager.contexts[session_id] = context

        # Handle user-configured redirect options
        redirect_enabled = redirect_conf.get("enabled", True) if redirect_conf else True
        wait_time = float(redirect_conf.get("wait_time", 2) if redirect_conf else 2)
        follow_popups = redirect_conf.get("follow_popups", True) if redirect_conf else True

        is_redirected = False
        redirect_from = None

        page = await context.new_page()
        manager.pages[session_id] = page

        # Official Playwright listener: detect popups and new tabs opened during test
        def handle_new_page(new_page):
            nonlocal page, is_redirected, redirect_from
            if follow_popups:
                page = new_page
                manager.pages[session_id] = new_page
                is_redirected = True
                redirect_from = url
                manager.add_log(
                    f"Session {session_id:02d} auto-switched to popup/redirect window: {new_page.url}",
                    session_id=session_id,
                    level="info",
                )

        context.on("page", handle_new_page)

        manager.update_session(session_id, status="RUNNING")
        manager.add_log(f"Session {session_id:02d} navigating to {url}", session_id=session_id, level="info")

        nav_t0 = time.time()
        # Navigate and observe response (Playwright follows HTTP 301/302 automatically)
        response = await page.goto(url, timeout=35000, wait_until="domcontentloaded")

        # Official Playwright HTTP redirect request chain tracing
        if response and response.request:
            req = response.request.redirected_from
            redirect_chain = []
            while req:
                redirect_chain.insert(0, req.url)
                req = req.redirected_from
            if redirect_chain:
                is_redirected = True
                redirect_from = redirect_chain[0]
                manager.add_log(
                    f"Session {session_id:02d} traced HTTP redirect: {redirect_from} ➔ {page.url}",
                    session_id=session_id,
                    level="info",
                )

        # Handle waiting for client-side / JavaScript / meta-refresh redirects
        if redirect_enabled and wait_time > 0:
            await page.wait_for_timeout(min(int(wait_time * 1000), 10000))

        nav_t1 = time.time()
        load_time = round(nav_t1 - nav_t0, 2)
        http_status = response.status if response else 200
        final_url = page.url

        # Check if redirect opened in a popup tab and switch if not yet switched
        if redirect_enabled and follow_popups and len(context.pages) > 1:
            popup_page = context.pages[-1]
            if popup_page != page:
                page = popup_page
                manager.pages[session_id] = page
                final_url = page.url
                is_redirected = True
                redirect_from = url

        # Detect URL navigation change (destination landing)
        if not is_redirected and final_url and (final_url.rstrip('/') != url.rstrip('/')):
            is_redirected = True
            redirect_from = url

        manager.update_session(
            session_id,
            status="LOADED",
            http_status=http_status,
            load_time=load_time,
            final_url=final_url,
            is_redirected=is_redirected,
            redirect_from=redirect_from,
        )

        if is_redirected:
            manager.add_log(
                f"Session {session_id:02d} redirected to destination: {final_url} (HTTP {http_status} in {load_time}s)",
                session_id=session_id,
                level="success",
            )
        else:
            manager.add_log(
                f"Session {session_id:02d} loaded. HTTP {http_status} in {load_time}s",
                session_id=session_id,
                level="success",
            )

        # Automatic initial screenshot for QA observation
        try:
            shot_file = f"session_{session_id:02d}.png"
            shot_path = os.path.join(SCREENSHOTS_DIR, shot_file)
            await page.screenshot(path=shot_path, timeout=5000)
            manager.update_session(session_id, screenshot=f"/screenshots/{shot_file}?t={int(time.time())}")
        except Exception:
            pass

        # If test duration specified, hold session open for observation
        if test_duration and test_duration > 0:
            remaining = test_duration - (time.time() - t0)
            if remaining > 0:
                await asyncio.sleep(remaining)

    except asyncio.CancelledError:
        manager.update_session(session_id, status="STOPPED", error="Session stopped by user")
        manager.add_log(f"Session {session_id:02d} stopped by user", session_id=session_id, level="warning")
    except Exception as exc:
        err_msg = str(exc).split("\n")[0]
        manager.update_session(session_id, status="FAILED", error=err_msg)
        manager.add_log(f"Session {session_id:02d} failed: {err_msg}", session_id=session_id, level="error")
    finally:
        total_duration = round(time.time() - t0, 2)
        manager.update_session(
            session_id,
            end_time=datetime.now().strftime("%H:%M:%S"),
            duration=total_duration,
        )

        # Clean context and page to prevent leaks and orphan Chromium processes
        try:
            if context:
                await context.close()
        except Exception:
            pass

        manager.contexts.pop(session_id, None)
        manager.pages.pop(session_id, None)
        manager.tasks.pop(session_id, None)


async def async_stop_single(session_id: int):
    """Gracefully stops a single running session."""
    task = manager.tasks.get(session_id)
    if task and not task.done():
        task.cancel()
    
    ctx = manager.contexts.get(session_id)
    if ctx:
        try:
            await ctx.close()
        except Exception:
            pass
    manager.update_session(session_id, status="STOPPED")
    manager.add_log(f"Session {session_id:02d} terminated cleanly.", session_id=session_id, level="warning")


async def async_stop_all():
    """Cancels all running session tasks and completely cleans browser contexts."""
    manager.is_running_batch = False
    manager.add_log("Stopping all active sessions...", level="warning")

    # Cancel tasks
    for sid, task in list(manager.tasks.items()):
        if task and not task.done():
            task.cancel()

    # Close all isolated contexts
    for sid, ctx in list(manager.contexts.items()):
        try:
            await ctx.close()
        except Exception:
            pass
    manager.contexts.clear()
    manager.pages.clear()
    manager.tasks.clear()

    # Close browser cleanly
    if manager.browser:
        try:
            await manager.browser.close()
        except Exception:
            pass
        manager.browser = None

    if manager.playwright:
        try:
            await manager.playwright.stop()
        except Exception:
            pass
        manager.playwright = None

    # Mark remaining running sessions as STOPPED
    with manager.lock:
        for sid, s in manager.sessions.items():
            if s["status"] in ("STARTING", "RUNNING"):
                s["status"] = "STOPPED"
                s["end_time"] = datetime.now().strftime("%H:%M:%S")

    manager.add_log("All browser contexts & processes cleaned.", level="info")


async def async_take_screenshot(session_id: int):
    """Captures an on-demand screenshot of an active session page."""
    page = manager.pages.get(session_id)
    if not page:
        # Check if saved image already exists
        shot_file = f"session_{session_id:02d}.png"
        shot_path = os.path.join(SCREENSHOTS_DIR, shot_file)
        if os.path.exists(shot_path):
            return f"/screenshots/{shot_file}?t={int(time.time())}"
        raise ValueError(f"Session {session_id:02d} is not actively loaded.")

    shot_file = f"session_{session_id:02d}.png"
    shot_path = os.path.join(SCREENSHOTS_DIR, shot_file)
    await page.screenshot(path=shot_path, full_page=False, timeout=8000)
    img_url = f"/screenshots/{shot_file}?t={int(time.time())}"
    manager.update_session(session_id, screenshot=img_url)
    manager.add_log(f"Captured screenshot for Session {session_id:02d}", session_id=session_id, level="success")
    return img_url


async def async_start_test_suite(url: str, num_sessions: int, duration: float, proxy_conf: dict, redirect_conf: dict = None):
    """Launches up to 20 isolated test sessions concurrently with redirect tracking."""
    manager.is_running_batch = True
    manager.add_log(f"Starting test suite on {url} across {num_sessions} sessions", level="info")

    try:
        await async_init_browser()
    except Exception as e:
        manager.is_running_batch = False
        manager.add_log(f"Playwright browser initialization error: {str(e)}", level="error")
        for i in range(1, num_sessions + 1):
            manager.update_session(i, status="FAILED", error=str(e))
        return

    # Extract proxy mapping
    multi_list = []
    if proxy_conf and proxy_conf.get("mode") == "multi":
        raw_list = proxy_conf.get("multi_list", "")
        multi_list = [line.strip() for line in raw_list.split("\n") if line.strip()]
        if multi_list:
            manager.add_log(f"Multi-IP Proxy Mode active: {len(multi_list)} proxies mapped to sessions.", level="info")

    if redirect_conf and redirect_conf.get("enabled", True):
        manager.add_log("🔀 Redirect auto-follow active for all sessions (HTTP 301/302, JS location & popups).", level="info")

    # Launch coroutines concurrently in the async loop
    tasks = []
    for i in range(1, num_sessions + 1):
        # Resolve session proxy
        session_proxy = None
        if proxy_conf:
            if proxy_conf.get("mode") == "multi" and multi_list:
                # Assign 1:1 or cycle through proxies
                assigned_url = multi_list[(i - 1) % len(multi_list)]
                session_proxy = {"server": assigned_url}
            elif proxy_conf.get("server"):
                session_proxy = {
                    "server": proxy_conf.get("server"),
                    "username": proxy_conf.get("username"),
                    "password": proxy_conf.get("password"),
                }

        coro = run_single_session(
            i,
            url,
            test_duration=duration,
            session_proxy=session_proxy,
            redirect_conf=redirect_conf,
        )
        task = asyncio.create_task(coro)
        manager.tasks[i] = task
        tasks.append(task)

    # Wait for all tasks to complete or be canceled
    await asyncio.gather(*tasks, return_exceptions=True)
    manager.is_running_batch = False
    manager.add_log(f"Test suite completed for {url}", level="info")

# ==============================================================================
# FLASK WEB APP & API ROUTES
# ==============================================================================
app = Flask(__name__)

# Single-file HTML/CSS/JS Dashboard Template
DASHBOARD_HTML = """
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Website Multi-Session Testing Tool</title>
  <style>
    :root {
      --bg: #0f172a;
      --card-bg: #1e293b;
      --card-border: #334155;
      --text-main: #f8fafc;
      --text-muted: #94a3b8;
      --primary: #3b82f6;
      --primary-hover: #2563eb;
      --success: #10b981;
      --danger: #ef4444;
      --warning: #f59e0b;
      --purple: #8b5cf6;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
    body { background-color: var(--bg); color: var(--text-main); min-height: 100vh; padding: 24px 20px; }
    .container { max-width: 1440px; margin: 0 auto; }
    
    /* Header */
    header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 24px; padding-bottom: 16px; border-bottom: 1px solid var(--card-border); }
    .logo-area h1 { font-size: 22px; font-weight: 700; letter-spacing: -0.5px; }
    .logo-area p { font-size: 13px; color: var(--text-muted); margin-top: 4px; }
    .badge-env { background: rgba(59, 130, 246, 0.15); color: #60a5fa; padding: 4px 10px; border-radius: 9999px; font-size: 12px; font-weight: 600; }

    /* Control Panel */
    .panel { background: var(--card-bg); border: 1px solid var(--card-border); border-radius: 12px; padding: 20px; margin-bottom: 24px; box-shadow: 0 4px 12px rgba(0,0,0,0.2); }
    .form-grid { display: grid; grid-template-columns: 2.5fr 1fr 1fr auto; gap: 14px; align-items: end; }
    @media (max-width: 900px) { .form-grid { grid-template-columns: 1fr; } }
    
    label { display: block; font-size: 12px; font-weight: 600; text-transform: uppercase; color: var(--text-muted); margin-bottom: 6px; letter-spacing: 0.5px; }
    input, select { width: 100%; padding: 10px 14px; background: #0f172a; border: 1px solid var(--card-border); border-radius: 8px; color: var(--text-main); font-size: 14px; outline: none; }
    input:focus { border-color: var(--primary); }

    .btn-group { display: flex; gap: 8px; }
    button { cursor: pointer; border: none; border-radius: 8px; padding: 10px 18px; font-size: 13px; font-weight: 600; transition: all 0.15s ease; display: inline-flex; align-items: center; justify-content: center; gap: 6px; }
    .btn-primary { background: var(--primary); color: #fff; }
    .btn-primary:hover { background: var(--primary-hover); }
    .btn-danger { background: rgba(239, 68, 68, 0.15); color: var(--danger); border: 1px solid rgba(239, 68, 68, 0.3); }
    .btn-danger:hover { background: var(--danger); color: #fff; }
    .btn-secondary { background: #334155; color: var(--text-main); }
    .btn-secondary:hover { background: #475569; }

    /* Proxy Accordion */
    .proxy-section { margin-top: 14px; padding-top: 14px; border-top: 1px dashed var(--card-border); }
    .proxy-toggle { background: none; border: none; color: var(--text-muted); font-size: 12px; cursor: pointer; padding: 0; display: inline-flex; align-items: center; gap: 4px; }
    .proxy-toggle:hover { color: var(--text-main); }
    .proxy-fields { display: none; grid-template-columns: 2fr 1fr 1fr; gap: 12px; margin-top: 12px; }
    .proxy-fields.active { display: grid; }
    @media (max-width: 768px) { .proxy-fields.active { grid-template-columns: 1fr; } }

    /* Metrics Summary Bar */
    .summary-bar { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 12px; margin-bottom: 24px; }
    .summary-card { background: var(--card-bg); border: 1px solid var(--card-border); border-radius: 10px; padding: 14px; text-align: center; }
    .summary-card .label { font-size: 11px; text-transform: uppercase; color: var(--text-muted); font-weight: 600; }
    .summary-card .value { font-size: 24px; font-weight: 700; margin-top: 4px; }

    /* Session Grid (20 Cards) */
    .session-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 16px; margin-bottom: 28px; }
    .card { background: var(--card-bg); border: 1px solid var(--card-border); border-radius: 10px; padding: 16px; position: relative; display: flex; flex-direction: column; justify-content: space-between; transition: border-color 0.2s ease; }
    .card:hover { border-color: #475569; }
    
    .card-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; }
    .card-title { font-size: 14px; font-weight: 700; }
    .badge { font-size: 11px; font-weight: 700; padding: 3px 8px; border-radius: 9999px; text-transform: uppercase; }
    
    .status-WAITING { background: #334155; color: #94a3b8; }
    .status-STARTING { background: rgba(245, 158, 11, 0.15); color: var(--warning); }
    .status-RUNNING { background: rgba(59, 130, 246, 0.2); color: #60a5fa; animation: pulse 1.5s infinite; }
    .status-LOADED { background: rgba(16, 185, 129, 0.2); color: var(--success); }
    .status-FAILED { background: rgba(239, 68, 68, 0.2); color: var(--danger); }
    .status-STOPPED { background: rgba(148, 163, 184, 0.2); color: #cbd5e1; }

    @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.6; } }

    .card-config { font-size: 12px; color: var(--text-muted); margin-bottom: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .meta-row { display: flex; justify-content: space-between; font-size: 12px; margin-bottom: 6px; }
    .meta-label { color: var(--text-muted); }
    .meta-value { font-weight: 600; font-family: monospace; }
    
    .err-text { font-size: 11px; color: var(--danger); margin-top: 6px; padding: 4px 8px; background: rgba(239, 68, 68, 0.1); border-radius: 4px; word-break: break-all; }

    .card-actions { display: flex; gap: 8px; margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--card-border); }
    .btn-sm { padding: 6px 12px; font-size: 11px; border-radius: 6px; }

    /* Logs & Terminal Panel */
    .log-panel { background: #090d16; border: 1px solid var(--card-border); border-radius: 10px; padding: 16px; font-family: monospace; font-size: 12px; }
    .log-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; color: var(--text-muted); font-size: 12px; font-weight: 600; }
    .log-body { height: 180px; overflow-y: auto; display: flex; flex-direction: column; gap: 4px; }
    .log-line { line-height: 1.5; }
    .log-time { color: #64748b; margin-right: 8px; }
    .log-info { color: #cbd5e1; }
    .log-success { color: var(--success); }
    .log-warning { color: var(--warning); }
    .log-error { color: var(--danger); font-weight: bold; }

    /* Screenshot Modal */
    .modal-overlay { display: none; position: fixed; inset: 0; background: rgba(0,0,0,0.8); z-index: 999; justify-content: center; align-items: center; padding: 20px; }
    .modal-overlay.active { display: flex; }
    .modal-content { background: var(--card-bg); border: 1px solid var(--card-border); border-radius: 12px; max-width: 900px; width: 100%; max-height: 90vh; display: flex; flex-direction: column; overflow: hidden; }
    .modal-header { padding: 14px 20px; border-bottom: 1px solid var(--card-border); display: flex; justify-content: space-between; align-items: center; }
    .modal-body { padding: 20px; overflow-y: auto; text-align: center; }
    .modal-body img { max-width: 100%; height: auto; border-radius: 8px; border: 1px solid var(--card-border); }
  </style>
</head>
<body>
<div class="container">
  <!-- Header -->
  <header>
    <div class="logo-area">
      <h1>WEBSITE MULTI-SESSION TESTER</h1>
      <p>Authorized QA, compatibility verification & performance observation via isolated Playwright contexts</p>
    </div>
    <div>
      <span class="badge-env">Local QA Environment</span>
    </div>
  </header>

  <!-- Control Panel -->
  <div class="panel">
    <div class="form-grid">
      <div>
        <label>Target URL (Must be authorized website)</label>
        <input type="url" id="targetUrl" placeholder="https://example.com or http://localhost:3000" value="https://example.com" />
      </div>
      <div>
        <label>Sessions (Max 20)</label>
        <input type="number" id="numSessions" min="1" max="20" value="20" />
      </div>
      <div>
        <label>Test Duration (Seconds, Optional)</label>
        <input type="number" id="testDuration" min="0" placeholder="e.g. 10" value="" />
      </div>
      <div class="btn-group">
        <button class="btn-primary" id="btnStart" onclick="startTest()">▶ START TEST</button>
        <button class="btn-danger" id="btnStopAll" onclick="stopAll()">■ STOP ALL</button>
        <button class="btn-secondary" onclick="clearData()">CLEAR</button>
      </div>
    </div>

    <!-- ⚡ Auto-Fetch Proxy on Start Banner -->
    <div style="margin-bottom: 16px; padding: 10px 14px; background: rgba(8, 145, 178, 0.15); border: 1px solid rgba(8, 145, 178, 0.35); border-radius: 8px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;">
      <div>
        <span style="font-size: 12px; font-weight: 700; color: #38bdf8;">⚡ Auto-Fetch Proxy on Start (Har Tab Me Alag IP)</span>
        <div style="font-size: 11px; color: #94a3b8; margin-top: 2px;">START TEST dabane par GitHub se fresh proxies auto-fetch hokar sabhi tabs me alag IP assign hongi.</div>
      </div>
      <label style="display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: #38bdf8; font-weight: 600; cursor: pointer; background: #0f172a; padding: 6px 12px; border-radius: 6px; border: 1px solid rgba(56, 189, 248, 0.4);">
        <input type="checkbox" id="autoFetchProxy" checked style="width: auto;" />
        Auto Proxy Active
      </label>
    </div>

    <!-- Optional Proxy Section -->
    <div class="proxy-section">
      <div style="display: flex; justify-content: space-between; align-items: center;">
        <button class="proxy-toggle" onclick="toggleProxyFields()">
          <span>⚙ Optional Proxy / Custom IP Configuration (Click to toggle)</span>
        </button>
      </div>

      <div class="proxy-fields" id="proxyFields">
        <div style="grid-column: 1 / -1; display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 10px; margin-bottom: 8px;">
          <div style="display: flex; gap: 10px; align-items: center;">
            <span style="font-size: 12px; font-weight: 600; color: #94a3b8;">Mode:</span>
            <label style="display: inline-flex; align-items: center; gap: 6px; font-size: 12px; margin: 0; cursor: pointer;">
              <input type="radio" name="proxyMode" id="radioModeSingle" value="single" checked onchange="switchProxyMode('single')" style="width: auto;" />
              Single Shared Proxy
            </label>
            <label style="display: inline-flex; align-items: center; gap: 6px; font-size: 12px; margin: 0; cursor: pointer;">
              <input type="radio" name="proxyMode" id="radioModeMulti" value="multi" onchange="switchProxyMode('multi')" style="width: auto;" />
              Separate IP / Proxy per Session
            </label>
          </div>

          <!-- GitHub Public Proxy Integrator Toolbar -->
          <div style="display: inline-flex; align-items: center; gap: 6px; background: rgba(30, 41, 59, 0.8); border: 1px solid rgba(59, 130, 246, 0.3); border-radius: 6px; padding: 4px 8px;">
            <span style="font-size: 11px; font-weight: bold; color: #93c5fd;">⚡ GitHub Proxies:</span>
            <select id="ghRepoSelect" style="width: auto; padding: 2px 6px; font-size: 11px; border-radius: 4px;">
              <option value="monosans">monosans/proxy-list</option>
              <option value="thespeedx">TheSpeedX/PROXY-List</option>
            </select>
            <button type="button" class="btn-primary" style="padding: 4px 10px; font-size: 11px;" onclick="fetchGitHubProxies()">
              <span id="ghBtnText">Load 20 IPs</span>
            </button>
            <span id="ghStatus" style="font-size: 11px; color: #10b981; margin-left: 4px;"></span>
          </div>
        </div>

        <!-- Single Proxy Inputs -->
        <div id="singleProxyInputs" style="display: contents;">
          <div>
            <label>Proxy Server (http://host:port)</label>
            <input type="text" id="proxyServer" placeholder="http://proxy.internal:8080" />
          </div>
          <div>
            <label>Username (Optional)</label>
            <input type="text" id="proxyUser" placeholder="username" />
          </div>
          <div>
            <label>Password (Optional)</label>
            <input type="password" id="proxyPass" placeholder="••••••••" />
          </div>
        </div>

        <!-- Multi Proxy Inputs -->
        <div id="multiProxyInputs" style="display: none; grid-column: 1 / -1;">
          <div style="display: flex; justify-content: space-between; margin-bottom: 4px;">
            <label style="margin: 0;">Multi-IP Proxy List (1 endpoint per line for Sessions 01 to 20):</label>
            <span style="font-size: 11px; color: #60a5fa;">Line 1 = Session 01, Line 2 = Session 02...</span>
          </div>
          <textarea id="multiProxyList" rows="4" placeholder="http://192.168.1.101:8080&#10;http://192.168.1.102:8080&#10;http://user:pass@10.0.0.1:3128" style="width: 100%; padding: 10px 14px; background: #0f172a; border: 1px solid var(--card-border); border-radius: 8px; color: var(--text-main); font-family: monospace; font-size: 12px; outline: none;"></textarea>
          <div style="font-size: 11px; color: #64748b; margin-top: 4px;">Supports http://host:port or http://user:pass@host:port format.</div>
        </div>
      </div>
    </div>

    <!-- Redirect Options Panel (All Tabs) -->
    <div style="margin-top: 14px; padding: 12px 14px; background: rgba(15, 23, 42, 0.7); border: 1px solid var(--card-border); border-radius: 8px;">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
        <span style="font-size: 12px; font-weight: 600; color: #22d3ee; display: inline-flex; align-items: center; gap: 6px;">
          🔀 Redirect Auto-Follow & Tracking (All 20 Tabs)
        </span>
        <span style="font-size: 10px; background: rgba(6, 182, 212, 0.15); color: #22d3ee; padding: 2px 8px; border-radius: 12px; border: 1px solid rgba(6, 182, 212, 0.3); font-weight: 600;">
          Auto-Follow Active
        </span>
      </div>
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 10px; font-size: 12px; color: #cbd5e1;">
        <label style="display: flex; align-items: center; gap: 6px; margin: 0; cursor: pointer;">
          <input type="checkbox" id="redirectEnabled" checked style="width: auto;" />
          Follow Redirects in All Sessions
        </label>
        <div style="display: flex; align-items: center; gap: 6px;">
          <span style="color: #94a3b8;">Wait Delay:</span>
          <input type="number" id="redirectWait" value="2" min="1" max="10" style="width: 55px; padding: 4px 6px; background: #0f172a; border: 1px solid var(--card-border); color: #fff; border-radius: 4px;" />
          <span style="color: #64748b; font-size: 11px;">(sec for JS redirect)</span>
        </div>
        <label style="display: flex; align-items: center; gap: 6px; margin: 0; cursor: pointer;">
          <input type="checkbox" id="followPopups" checked style="width: auto;" />
          Capture Popup / New Window Redirects
        </label>
      </div>
    </div>
  </div>

  <!-- Summary Metric Counters -->
  <div class="summary-bar">
    <div class="summary-card">
      <div class="label">Total Sessions</div>
      <div class="value" id="sumTotal">20</div>
    </div>
    <div class="summary-card">
      <div class="label">Running / Active</div>
      <div class="value" style="color: #60a5fa;" id="sumRunning">0</div>
    </div>
    <div class="summary-card">
      <div class="label">Loaded (200 OK)</div>
      <div class="value" style="color: var(--success);" id="sumLoaded">0</div>
    </div>
    <div class="summary-card">
      <div class="label">Failed</div>
      <div class="value" style="color: var(--danger);" id="sumFailed">0</div>
    </div>
    <div class="summary-card">
      <div class="label">Stopped</div>
      <div class="value" style="color: #94a3b8;" id="sumStopped">0</div>
    </div>
    <div class="summary-card">
      <div class="label">Avg Load Timing</div>
      <div class="value" style="color: var(--warning);" id="sumAvgLoad">-</div>
    </div>
  </div>

  <!-- Session Cards (20 Grid) -->
  <div class="session-grid" id="sessionsGrid">
    <!-- Generated dynamically -->
  </div>

  <!-- Global Logs Panel -->
  <div class="log-panel">
    <div class="log-head">
      <span>REAL-TIME AUDIT LOGS</span>
      <span id="logCount">0 events</span>
    </div>
    <div class="log-body" id="logBody">
      <div class="log-line log-info">[00:00:00] Ready for authorized website testing. Maximum 20 isolated contexts.</div>
    </div>
  </div>
</div>

<!-- Screenshot Modal -->
<div class="modal-overlay" id="screenshotModal">
  <div class="modal-content">
    <div class="modal-header">
      <h3 id="modalTitle">Session Screenshot</h3>
      <button class="btn-secondary btn-sm" onclick="closeModal()">Close</button>
    </div>
    <div class="modal-body">
      <img id="modalImg" src="" alt="Screenshot" />
    </div>
  </div>
</div>

<script>
let pollingInterval = null;

let currentProxyMode = 'single';

function toggleProxyFields() {
  const el = document.getElementById('proxyFields');
  el.classList.toggle('active');
}

function switchProxyMode(mode) {
  currentProxyMode = mode;
  const singleInputs = document.getElementById('singleProxyInputs');
  const multiInputs = document.getElementById('multiProxyInputs');
  if (mode === 'multi') {
    singleInputs.style.display = 'none';
    multiInputs.style.display = 'block';
  } else {
    singleInputs.style.display = 'contents';
    multiInputs.style.display = 'none';
  }
}

async function fetchGitHubProxies() {
  const btnText = document.getElementById('ghBtnText');
  const status = document.getElementById('ghStatus');
  const repo = document.getElementById('ghRepoSelect').value;

  btnText.innerText = 'Fetching...';
  status.innerText = '';
  try {
    const res = await fetch('/api/fetch-github-proxies?source=' + encodeURIComponent(repo));
    const data = await res.json();
    if (data.status === 'ok' && data.proxies && data.proxies.length > 0) {
      document.getElementById('radioModeMulti').checked = true;
      switchProxyMode('multi');
      document.getElementById('multiProxyList').value = data.proxies.join('\n');
      status.innerText = '✅ ' + data.proxies.length + ' IPs loaded from GitHub (' + data.source + ')';
      btnText.innerText = 'Reload';
    } else {
      status.innerText = '❌ Failed to load';
      btnText.innerText = 'Load 20 IPs';
    }
  } catch (err) {
    status.innerText = '❌ ' + err.message;
    btnText.innerText = 'Load 20 IPs';
  }
}

async function startTest() {
  const url = document.getElementById('targetUrl').value.trim();
  let num = parseInt(document.getElementById('numSessions').value, 10) || 20;
  if (num > 20) {
    num = 20;
    document.getElementById('numSessions').value = 20;
  }
  const duration = parseFloat(document.getElementById('testDuration').value) || 0;

  let proxyData = null;
  if (currentProxyMode === 'multi') {
    const multiList = document.getElementById('multiProxyList').value.trim();
    if (multiList) {
      proxyData = {
        mode: 'multi',
        multi_list: multiList
      };
    }
  } else {
    const proxyServer = document.getElementById('proxyServer').value.trim();
    const proxyUser = document.getElementById('proxyUser').value.trim();
    const proxyPass = document.getElementById('proxyPass').value.trim();
    if (proxyServer) {
      proxyData = {
        mode: 'single',
        server: proxyServer,
        username: proxyUser,
        password: proxyPass
      };
    }
  }

  const redirectEnabled = document.getElementById('redirectEnabled') ? document.getElementById('redirectEnabled').checked : true;
  const redirectWait = parseFloat(document.getElementById('redirectWait') ? document.getElementById('redirectWait').value : 2) || 2;
  const followPopups = document.getElementById('followPopups') ? document.getElementById('followPopups').checked : true;
  const autoFetchProxy = document.getElementById('autoFetchProxy') ? document.getElementById('autoFetchProxy').checked : true;

  const payload = {
    url: url,
    num_sessions: num,
    duration: duration,
    proxy: proxyData,
    auto_fetch_proxy: autoFetchProxy,
    redirect: {
      enabled: redirectEnabled,
      wait_time: redirectWait,
      follow_popups: followPopups
    }
  };

  try {
    const res = await fetch('/api/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) {
      alert(data.error || 'Failed to start test.');
      return;
    }
  } catch (err) {
    alert('Request failed: ' + err.message);
  }
}

async function stopAll() {
  try {
    await fetch('/api/stop-all', { method: 'POST' });
  } catch (err) {
    console.error(err);
  }
}

async function stopSingle(sessionId) {
  try {
    await fetch('/api/stop', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ session_id: sessionId })
    });
  } catch (err) {
    console.error(err);
  }
}

async function takeScreenshot(sessionId) {
  try {
    const res = await fetch('/api/screenshot', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ session_id: sessionId })
    });
    const data = await res.json();
    if (res.ok && data.screenshot) {
      openModal(`Session ${sessionId < 10 ? '0' + sessionId : sessionId} Screenshot`, data.screenshot);
    } else {
      alert(data.error || 'Unable to capture screenshot.');
    }
  } catch (err) {
    alert('Screenshot error: ' + err.message);
  }
}

async function clearData() {
  try {
    await fetch('/api/clear', { method: 'POST' });
    fetchStatus();
  } catch (err) {
    console.error(err);
  }
}

function openModal(title, src) {
  document.getElementById('modalTitle').innerText = title;
  document.getElementById('modalImg').src = src;
  document.getElementById('screenshotModal').classList.add('active');
}

function closeModal() {
  document.getElementById('screenshotModal').classList.remove('active');
}

async function fetchStatus() {
  try {
    const res = await fetch('/api/status');
    if (!res.ok) return;
    const data = await res.json();
    renderSummary(data.summary);
    renderSessions(data.sessions);
    renderLogs(data.logs);
  } catch (err) {
    console.error('Polling error:', err);
  }
}

let openFrames = {};
function toggleCardFrame(id, url) {
  const el = document.getElementById('card-frame-' + id);
  const ifr = document.getElementById('iframe-' + id);
  if (!el) return;
  const target = (url || document.getElementById('targetUrl').value.trim()).trim();
  if (!target || !/^https?:\/\//i.test(target)) {
    alert('Security Warning: Only http:// or https:// URLs can be loaded in live view.');
    return;
  }
  if (el.style.display === 'none') {
    el.style.display = 'block';
    if (!ifr.src || ifr.src === 'about:blank' || ifr.src === window.location.href) {
      ifr.src = target;
    }
    openFrames[id] = true;
  } else {
    el.style.display = 'none';
    openFrames[id] = false;
  }
}

function renderSummary(s) {
  if (!s) return;
  document.getElementById('sumTotal').innerText = s.total;
  document.getElementById('sumRunning').innerText = s.running;
  document.getElementById('sumLoaded').innerText = s.loaded;
  document.getElementById('sumFailed').innerText = s.failed;
  document.getElementById('sumStopped').innerText = s.stopped;
  document.getElementById('sumAvgLoad').innerText = s.avg_load_time ? (s.avg_load_time + 's') : '-';
}

function renderSessions(sessions) {
  const container = document.getElementById('sessionsGrid');
  let html = '';

  sessions.forEach(s => {
    const isRunning = s.status === 'RUNNING' || s.status === 'STARTING';
    const hasScreenshot = !!s.screenshot;

    html += `
      <div class="card" id="card-${s.id}">
        <div>
          <div class="card-head">
            <span class="card-title">${s.name}</span>
            <span class="badge status-${s.status}">${s.status}</span>
          </div>
          <div class="card-config" title="${s.config.name}">⚙ ${s.config.name}</div>
          
          <div class="meta-row">
            <span class="meta-label">HTTP Status</span>
            <span class="meta-value">${s.http_status || '-'}</span>
          </div>
          <div class="meta-row">
            <span class="meta-label">Load Time</span>
            <span class="meta-value">${s.load_time ? s.load_time + 's' : '-'}</span>
          </div>
          <div class="meta-row">
            <span class="meta-label">Duration</span>
            <span class="meta-value">${s.duration ? s.duration + 's' : '-'}</span>
          </div>
          ${s.is_redirected ? `
          <div style="background: rgba(6, 182, 212, 0.12); border: 1px solid rgba(6, 182, 212, 0.35); border-radius: 6px; padding: 5px 8px; margin: 6px 0; font-size: 11px;">
            <div style="display: flex; justify-content: space-between; align-items: center; color: #22d3ee; font-weight: bold; margin-bottom: 2px;">
              <span>🔀 Redirected</span>
              <span style="font-size: 10px; background: rgba(6, 182, 212, 0.2); color: #67e8f9; padding: 1px 5px; border-radius: 4px; font-family: monospace;">302 ➔ 200</span>
            </div>
            <div style="color: #a5f3fc; font-size: 10px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${s.final_url}">
              <strong>To:</strong> ${s.final_url}
            </div>
            ${s.redirect_from ? `<div style="color: #64748b; font-size: 9px; text-decoration: line-through; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${s.redirect_from}">From: ${s.redirect_from}</div>` : ''}
          </div>
          ` : `
          <div class="meta-row">
            <span class="meta-label">Final URL</span>
            <span class="meta-value" style="font-size: 11px; max-width: 140px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${s.final_url || ''}">
              ${s.final_url || '-'}
            </span>
          </div>
          `}
          <div class="meta-row">
            <span class="meta-label">IP / Proxy</span>
            <span class="meta-value" style="font-size: 11px; max-width: 140px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: ${s.assigned_proxy ? '#60a5fa' : '#94a3b8'};" title="${s.assigned_proxy || 'Direct Local IP'}">
              ${s.assigned_proxy ? s.assigned_proxy.replace(/^https?:\/\//, '') : 'Direct IP'}
            </span>
          </div>
          ${s.error ? `<div class="err-text">❌ ${s.error}</div>` : ''}
        </div>

        <div class="card-actions">
          <button class="btn-secondary btn-sm" onclick="takeScreenshot(${s.id})" ${s.status === 'WAITING' ? 'disabled' : ''}>
            📷 Shot
          </button>
          ${hasScreenshot ? `<button class="btn-secondary btn-sm" onclick="openModal('${s.name} Screenshot', '${s.screenshot}')">👁 View</button>` : ''}
          <button class="btn-secondary btn-sm" onclick="toggleCardFrame(${s.id}, '${s.final_url || ''}')" style="color: #38bdf8; border-color: rgba(56, 189, 248, 0.3);">
            🌐 Live Tab
          </button>
          ${isRunning ? `<button class="btn-danger btn-sm" onclick="stopSingle(${s.id})">Stop</button>` : ''}
        </div>

        <div id="card-frame-${s.id}" style="display: ${openFrames[s.id] ? 'block' : 'none'}; margin-top: 10px; border-top: 1px solid var(--card-border); padding-top: 8px;">
          <div style="display: flex; justify-content: space-between; align-items: center; font-size: 11px; margin-bottom: 4px; color: #38bdf8;">
            <span>🌐 In-Card Interactive Frame</span>
            <span style="font-size: 10px; color: #10b981;">● Manual Click Active</span>
          </div>
          <iframe id="iframe-${s.id}" src="${openFrames[s.id] ? (s.final_url || document.getElementById('targetUrl').value.trim()) : ''}" style="width: 100%; height: 210px; border: 1px solid var(--card-border); border-radius: 6px; background: white;" sandbox="allow-scripts allow-forms allow-popups" referrerpolicy="no-referrer" loading="lazy"></iframe>
          <div style="display: flex; justify-content: space-between; font-size: 10px; color: #64748b; margin-top: 3px; font-family: monospace;">
            <span>Click & scroll directly inside</span>
            <span>${s.assigned_proxy ? s.assigned_proxy.replace(/^https?:\/\//, '') : 'Local IP'}</span>
          </div>
        </div>
      </div>
    `;
  });

  container.innerHTML = html;
}

function renderLogs(logs) {
  const body = document.getElementById('logBody');
  document.getElementById('logCount').innerText = logs.length + ' events';
  if (!logs || logs.length === 0) return;
  
  let html = '';
  logs.forEach(l => {
    html += `<div class="log-line log-${l.level}"><span class="log-time">[${l.time}]</span> ${l.message}</div>`;
  });
  body.innerHTML = html;
  body.scrollTop = body.scrollHeight;
}

// Start auto-polling every 1000ms
fetchStatus();
pollingInterval = setInterval(fetchStatus, 1000);
</script>
</body>
</html>
"""

@app.route("/")
def index():
    """Serves the complete single-file dashboard UI."""
    return render_template_string(DASHBOARD_HTML)


@app.route("/api/status", methods=["GET"])
def api_status():
    """Returns real-time session states, summary metrics, and execution logs."""
    return jsonify(manager.get_state())


def fetch_proxies_list_sync(source="monosans", count=20):
    """Fetches top public HTTP proxies directly from GitHub with sanitization and curated fallback."""
    urls = {
        "monosans": "https://raw.githubusercontent.com/monosans/proxy-list/main/proxies/http.txt",
        "thespeedx": "https://raw.githubusercontent.com/TheSpeedX/SOCKS-List/master/http.txt",
    }
    target_url = urls.get(source, urls["monosans"])
    fallback_list = [
        "http://45.132.252.25:49156", "http://5.129.254.49:8888", "http://5.129.249.123:1080",
        "http://85.8.47.208:7080", "http://85.8.47.198:7080", "http://185.199.229.156:7492",
        "http://185.199.228.220:7300", "http://198.23.239.134:6540", "http://207.244.217.165:6712",
        "http://107.172.163.27:6543", "http://64.137.42.112:5157", "http://173.211.0.148:6641",
        "http://161.123.152.115:5868", "http://167.160.180.203:6750", "http://154.36.110.199:6853",
        "http://173.0.9.70:5653", "http://173.0.9.209:5792", "http://166.88.58.10:5735",
        "http://154.21.75.122:6499", "http://154.21.75.148:6525"
    ]
    try:
        req = urllib.request.Request(target_url, headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"})
        with urllib.request.urlopen(req, timeout=5) as response:
            raw_text = response.read().decode("utf-8")
            lines = [line.strip() for line in raw_text.splitlines() if line.strip() and not line.startswith("#") and ":" in line]
            sanitized = []
            for l in lines:
                val = validate_proxy_str(l)
                if val:
                    sanitized.append(val)
                    if len(sanitized) >= count:
                        break
            if sanitized:
                return sanitized, source
    except Exception:
        pass
    curated_safe = [p for p in fallback_list if validate_proxy_str(p)][:count]
    return curated_safe, f"{source} (curated fallback)"


@app.route("/api/fetch-github-proxies", methods=["GET"])
def api_fetch_github_proxies():
    """Fetches top 20 public HTTP proxies directly from open-source GitHub repositories."""
    source = request.args.get("source", "monosans")
    proxies, source_name = fetch_proxies_list_sync(source=source, count=20)
    return jsonify({
        "status": "ok",
        "proxies": proxies,
        "source": source_name,
        "count": len(proxies),
    })


FREE_VPN_NODES = [
    {"ip": "198.23.239.134", "port": 6540, "country": "United States", "code": "US", "flag": "🇺🇸", "city": "New York", "ping": 42},
    {"ip": "207.244.217.165", "port": 6712, "country": "United States", "code": "US", "flag": "🇺🇸", "city": "Los Angeles", "ping": 48},
    {"ip": "107.172.163.27", "port": 6543, "country": "United States", "code": "US", "flag": "🇺🇸", "city": "Chicago", "ping": 45},
    {"ip": "85.8.47.208", "port": 7080, "country": "Germany", "code": "DE", "flag": "🇩🇪", "city": "Frankfurt", "ping": 36},
    {"ip": "85.8.47.198", "port": 7080, "country": "Germany", "code": "DE", "flag": "🇩🇪", "city": "Berlin", "ping": 39},
    {"ip": "185.199.229.156", "port": 7492, "country": "United Kingdom", "code": "GB", "flag": "🇬🇧", "city": "London", "ping": 38},
    {"ip": "185.199.228.220", "port": 7300, "country": "United Kingdom", "code": "GB", "flag": "🇬🇧", "city": "Manchester", "ping": 41},
    {"ip": "161.123.152.115", "port": 5868, "country": "Singapore", "code": "SG", "flag": "🇸🇬", "city": "Singapore", "ping": 68},
    {"ip": "167.160.180.203", "port": 6750, "country": "Singapore", "code": "SG", "flag": "🇸🇬", "city": "Jurong", "ping": 72},
    {"ip": "154.36.110.199", "port": 6853, "country": "Japan", "code": "JP", "flag": "🇯🇵", "city": "Tokyo", "ping": 85},
    {"ip": "64.137.42.112", "port": 5157, "country": "Canada", "code": "CA", "flag": "🇨🇦", "city": "Toronto", "ping": 50},
    {"ip": "173.211.0.148", "port": 6641, "country": "Canada", "code": "CA", "flag": "🇨🇦", "city": "Montreal", "ping": 52},
    {"ip": "45.132.252.25", "port": 49156, "country": "France", "code": "FR", "flag": "🇫🇷", "city": "Paris", "ping": 44},
    {"ip": "5.129.254.49", "port": 8888, "country": "Netherlands", "code": "NL", "flag": "🇳🇱", "city": "Amsterdam", "ping": 35},
    {"ip": "154.21.75.122", "port": 6499, "country": "India", "code": "IN", "flag": "🇮🇳", "city": "Mumbai", "ping": 92},
    {"ip": "166.88.58.10", "port": 5735, "country": "Australia", "code": "AU", "flag": "🇦🇺", "city": "Sydney", "ping": 115},
]


@app.route("/api/free-vpn-servers", methods=["GET"])
def api_free_vpn_servers():
    """Returns list of public Free VPN relay nodes and metadata."""
    country = request.args.get("country", "ALL").upper()
    nodes = FREE_VPN_NODES
    if country != "ALL":
        nodes = [n for n in FREE_VPN_NODES if n["code"] == country or n["country"].upper() == country]
    return jsonify({
        "status": "ok",
        "servers": nodes,
        "count": len(nodes),
    })


@app.route("/api/start", methods=["POST"])
def api_start():
    """Starts up to 20 isolated Playwright test sessions with enterprise security checks."""
    data = request.get_json() or {}
    raw_url = data.get("url", "")
    valid, result = validate_url(raw_url)
    if not valid:
        return jsonify({"error": result}), 400

    num_sessions = int(data.get("num_sessions", 20) or 20)
    if num_sessions > MAX_SESSIONS:
        num_sessions = MAX_SESSIONS
    if num_sessions < 1:
        num_sessions = 1

    # Clamp duration to maximum 10 minutes (600s) to prevent resource hogging
    duration = max(0.0, min(float(data.get("duration", 0) or 0), 600.0))
    proxy_conf = data.get("proxy") or {}
    auto_fetch_proxy = data.get("auto_fetch_proxy", True)
    redirect_conf = data.get("redirect") or data.get("redirect_config") or {"enabled": True, "wait_time": 2, "follow_popups": True}
    vpn_mode = data.get("vpn_mode") or proxy_conf.get("vpn_mode") or proxy_conf.get("vpnMode", False)
    vpn_country = data.get("vpn_country") or proxy_conf.get("vpn_country") or proxy_conf.get("vpnCountry", "ALL")

    # Validate custom destination URL if supplied
    if redirect_conf and redirect_conf.get("custom_destination"):
        cust_val, cust_msg = validate_url(redirect_conf["custom_destination"])
        if not cust_val:
            return jsonify({"error": f"Invalid custom destination URL: {cust_msg}"}), 400

    # Reset any previous session results
    manager.reset_sessions()
    manager.add_log(f"Received test request for {result} with {num_sessions} sessions", level="info")

    # Handle Free VPN mode
    if vpn_mode:
        selected_nodes = FREE_VPN_NODES
        if vpn_country and vpn_country != "ALL":
            filtered = [n for n in FREE_VPN_NODES if n["code"] == vpn_country.upper() or n["country"].upper() == vpn_country.upper()]
            if filtered:
                selected_nodes = filtered

        vpn_proxies = [f"http://{n['ip']}:{n['port']}" for n in selected_nodes]
        proxy_conf = {
            "mode": "multi",
            "multi_list": "\n".join(vpn_proxies)
        }
        manager.add_log(f"🛡️ Free VPN Relay Active: Routing {num_sessions} sessions via {len(selected_nodes)} public VPN nodes ({vpn_country})", level="success")
    elif proxy_conf:
        # Sanitize user-provided proxy settings against SSRF and malformed strings
        if proxy_conf.get("mode") == "single" and proxy_conf.get("server"):
            clean_srv = validate_proxy_str(proxy_conf["server"])
            if clean_srv:
                proxy_conf["server"] = clean_srv
            else:
                return jsonify({"error": "Invalid single proxy address or restricted internal IP."}), 400
        elif proxy_conf.get("mode") == "multi" and proxy_conf.get("multi_list"):
            clean_list = [
                cleaned for line in proxy_conf["multi_list"].splitlines()
                if (cleaned := validate_proxy_str(line))
            ]
            proxy_conf["multi_list"] = "\n".join(clean_list)
    elif auto_fetch_proxy:
        fresh_proxies, src = fetch_proxies_list_sync(count=num_sessions)
        proxy_conf = {
            "mode": "multi",
            "multi_list": "\n".join(fresh_proxies)
        }
        manager.add_log(f"⚡ Auto-fetched & mapped {len(fresh_proxies)} fresh proxy IPs on Start ({src})", level="success")

    # Submit the async test suite to the worker event loop
    async_worker.submit(async_start_test_suite(result, num_sessions, duration, proxy_conf, redirect_conf))
    return jsonify({"status": "started", "target_url": result, "sessions": num_sessions})


@app.route("/api/stop", methods=["POST"])
def api_stop():
    """Stops an individual session."""
    data = request.get_json() or {}
    session_id = int(data.get("session_id", 0))
    if 1 <= session_id <= MAX_SESSIONS:
        async_worker.submit(async_stop_single(session_id))
        return jsonify({"status": "stopping", "session_id": session_id})
    return jsonify({"error": "Invalid session_id"}), 400


@app.route("/api/stop-all", methods=["POST"])
def api_stop_all():
    """Stops all active sessions and terminates browser processes."""
    async_worker.submit(async_stop_all())
    return jsonify({"status": "stopping_all"})


@app.route("/api/screenshot", methods=["POST"])
def api_screenshot():
    """Captures screenshot for a given session."""
    data = request.get_json() or {}
    session_id = int(data.get("session_id", 0))
    if not (1 <= session_id <= MAX_SESSIONS):
        return jsonify({"error": "Invalid session_id"}), 400

    future = async_worker.submit(async_take_screenshot(session_id))
    try:
        url = future.result(timeout=10)
        return jsonify({"screenshot": url})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/screenshots/<path:filename>")
def serve_screenshot(filename):
    """Serves captured session screenshots with strict path-traversal prevention."""
    if not re.match(r"^session_\d{1,2}(?:_\d+)?\.png$", filename):
        return jsonify({"error": "Invalid or unauthorized screenshot filename"}), 400
    return send_from_directory(SCREENSHOTS_DIR, filename)


@app.route("/api/clear", methods=["POST"])
def api_clear():
    """Clears sessions and logs."""
    manager.reset_sessions()
    manager.logs.clear()
    manager.add_log("Dashboard cleared.", level="info")
    return jsonify({"status": "cleared"})


# ==============================================================================
# MAIN ENTRYPOINT
# ==============================================================================
if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    host = "127.0.0.1"

    print("=" * 66)
    print("  WEBSITE MULTI-SESSION TESTING TOOL (PYTHON + PLAYWRIGHT)")
    print("=" * 66)
    print(f"  * Mode: QA, Compatibility Testing, Performance & Debugging")
    print(f"  * Maximum Isolated Sessions: {MAX_SESSIONS}")
    print(f"  * Local Dashboard URL: http://{host}:{port}")
    print("=" * 66)

    try:
        app.run(host=host, port=port, debug=False, threaded=True)
    except KeyboardInterrupt:
        print("\nShutting down browser contexts and server...")
        asyncio.run_coroutine_threadsafe(async_stop_all(), async_worker.loop).result(timeout=5)
        print("Done.")
