/**
 * Automated Bug Fixer & Self-Healing Diagnostic Engine
 * Analyzes current session state, URLs, proxy pools, and network configurations.
 * Provides 1-click automated remediation and continuous self-healing during test runs.
 */

import type { Dispatch, SetStateAction } from 'react';
import { SessionData, ProxyConfig, RedirectConfig } from '../types';
import { validateUrl, validateProxyString } from './tester';
import { autoPickBestNodes, formatNodesAsMultiProxyList } from './autoFinder';

export type IssueSeverity = 'critical' | 'warning' | 'info';
export type IssueCategory = 'url' | 'proxy' | 'security' | 'redirect' | 'session';

export interface DiagnosticIssue {
  id: string;
  category: IssueCategory;
  severity: IssueSeverity;
  title: string;
  description: string;
  affectedTarget?: string;
  autoFixAvailable: boolean;
  autoFixDescription: string;
}

export interface FixResult {
  issueId: string;
  title: string;
  actionTaken: string;
  status: 'fixed' | 'skipped' | 'manual_required';
}

export interface DiagnosticReport {
  healthScore: number; // 0 - 100
  status: 'healthy' | 'issues_detected' | 'critical_errors';
  issues: DiagnosticIssue[];
  scannedAt: string;
}

/**
 * Modern realistic anti-bot User-Agent pool for stealth emulation
 */
export const STEALTH_USER_AGENTS = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:125.0) Gecko/20100101 Firefox/125.0',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 14.4; rv:125.0) Gecko/20100101 Firefox/125.0',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_4_1) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4.1 Safari/605.1.15',
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
  'Mozilla/5.0 (Linux; Android 14; SM-S928B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.6367.82 Mobile Safari/537.36',
];

/**
 * Scans the entire system configuration and detects active or potential bugs
 */
export function runSystemDiagnostics(
  targetUrl: string,
  proxyConfig: ProxyConfig,
  redirectConfig: RedirectConfig,
  sessions: SessionData[]
): DiagnosticReport {
  const issues: DiagnosticIssue[] = [];

  // 1. Target URL Analysis
  const trimmedUrl = (targetUrl || '').trim();
  if (!trimmedUrl) {
    issues.push({
      id: 'url-empty',
      category: 'url',
      severity: 'critical',
      title: 'Target URL is Empty',
      description: 'No target address is set. Multi-session testing cannot launch without a valid endpoint.',
      autoFixAvailable: true,
      autoFixDescription: 'Set target URL to default safe endpoint (https://example.com)',
    });
  } else if (!/^https?:\/\//i.test(trimmedUrl)) {
    issues.push({
      id: 'url-missing-protocol',
      category: 'url',
      severity: 'critical',
      title: 'Missing URL Protocol Scheme (http/https)',
      description: `Target address "${trimmedUrl}" does not start with https:// or http://. This causes network protocol errors.`,
      affectedTarget: trimmedUrl,
      autoFixAvailable: true,
      autoFixDescription: `Automatically prepend "https://${trimmedUrl}"`,
    });
  } else {
    const urlValidation = validateUrl(trimmedUrl);
    if (!urlValidation.valid) {
      issues.push({
        id: 'url-invalid-format',
        category: 'url',
        severity: 'critical',
        title: 'Malformed URL Syntax',
        description: urlValidation.message || 'URL contains invalid domain or port syntax.',
        affectedTarget: trimmedUrl,
        autoFixAvailable: true,
        autoFixDescription: 'Sanitize URL, remove illegal trailing characters or whitespace',
      });
    }

    // SSRF / Localhost warning
    if (/localhost|127\.0\.0\.1|0\.0\.0\.0|169\.254\./i.test(trimmedUrl)) {
      issues.push({
        id: 'url-ssrf-local',
        category: 'security',
        severity: 'warning',
        title: 'Localhost / Private Network Target Warning',
        description: 'Target points to loopback or private network which may fail inside sandboxed environments.',
        affectedTarget: trimmedUrl,
        autoFixAvailable: true,
        autoFixDescription: 'Switch to public test sandbox (https://httpbin.org/ip)',
      });
    }

    // Known iframe frame-ancestors blockers
    if (/github\.com|google\.com|twitter\.com|x\.com|facebook\.com/i.test(trimmedUrl)) {
      issues.push({
        id: 'url-iframe-blocked',
        category: 'security',
        severity: 'info',
        title: 'Strict X-Frame-Options / CSP Detected',
        description: `${trimmedUrl} blocks standard browser iframe embedding via security headers.`,
        autoFixAvailable: true,
        autoFixDescription: 'Auto-configure QA Snapshot visual capture mode for preview verification',
      });
    }
  }

  // 2. Proxy Configuration Analysis
  if (proxyConfig.mode === 'multi') {
    const rawList = proxyConfig.multiProxyList || '';
    const lines = rawList.split('\n').map((l) => l.trim()).filter(Boolean);

    if (lines.length === 0) {
      issues.push({
        id: 'proxy-multi-empty',
        category: 'proxy',
        severity: 'warning',
        title: 'Multi-Proxy Pool is Empty',
        description: 'Multi-Proxy Mode is active, but no proxies are configured in the pool.',
        autoFixAvailable: true,
        autoFixDescription: 'Auto-find and load up to 100 verified high-speed global proxies into pool',
      });
    } else {
      let invalidCount = 0;
      for (const line of lines) {
        const val = validateProxyString(line);
        if (!val.valid) invalidCount++;
      }

      if (invalidCount > 0) {
        issues.push({
          id: 'proxy-syntax-errors',
          category: 'proxy',
          severity: 'critical',
          title: `Detected ${invalidCount} Malformed Proxy Line${invalidCount > 1 ? 's' : ''}`,
          description: 'Invalid IP or port formatting detected in the proxy list which will break connections.',
          autoFixAvailable: true,
          autoFixDescription: 'Remove invalid entries and replenish pool with verified live nodes',
        });
      }
    }
  } else if (proxyConfig.mode === 'single' && proxyConfig.server) {
    const val = validateProxyString(proxyConfig.server);
    if (!val.valid) {
      issues.push({
        id: 'proxy-single-invalid',
        category: 'proxy',
        severity: 'critical',
        title: 'Invalid Single Proxy Server',
        description: val.error || 'Single proxy address is improperly formatted.',
        autoFixAvailable: true,
        autoFixDescription: 'Replace with lowest-latency verified free VPN relay',
      });
    }
  }

  // 3. Redirect Configuration Analysis
  if (redirectConfig.enabled) {
    if (redirectConfig.waitTime < 1.5) {
      issues.push({
        id: 'redirect-delay-too-short',
        category: 'redirect',
        severity: 'warning',
        title: 'Redirect Wait Time Is Too Low (< 1.5s)',
        description: `Current wait time (${redirectConfig.waitTime}s) is often too fast to allow single-page apps or JavaScript redirect hooks to resolve.`,
        autoFixAvailable: true,
        autoFixDescription: 'Increase wait delay to optimal 3.5s for seamless redirect tracking',
      });
    }

    if (redirectConfig.customDestination && !/^https?:\/\//i.test(redirectConfig.customDestination)) {
      issues.push({
        id: 'redirect-dest-missing-scheme',
        category: 'redirect',
        severity: 'warning',
        title: 'Custom Destination URL Missing Scheme',
        description: 'Redirect target is missing http:// or https:// protocol.',
        autoFixAvailable: true,
        autoFixDescription: `Prepend https:// to custom destination (${redirectConfig.customDestination})`,
      });
    }
  }

  // 4. Session Health & Failure Analysis
  const failedSessions = sessions.filter((s) => s.status === 'FAILED');
  if (failedSessions.length > 0) {
    const has403 = failedSessions.some((s) => s.httpStatus === 403 || (s.error && s.error.includes('403')));
    const hasTimeout = failedSessions.some((s) => s.error && /timeout|timed_out/i.test(s.error));

    issues.push({
      id: 'sessions-failed-detected',
      category: 'session',
      severity: has403 ? 'critical' : 'warning',
      title: `${failedSessions.length} Test Session${failedSessions.length > 1 ? 's' : ''} Encountered Errors`,
      description: has403
        ? 'Target returned HTTP 403 Forbidden (Bot Block / WAF). User-Agents or IPs were flagged.'
        : hasTimeout
        ? 'Sessions timed out waiting for server response. Proxy latency or congestion detected.'
        : `Errors: ${failedSessions.map((s) => s.error || 'Connection dropped').slice(0, 2).join(', ')}`,
      autoFixAvailable: true,
      autoFixDescription: has403
        ? 'Rotate to Stealth Anti-Bot User-Agents and swap to clean VPN nodes'
        : 'Reassign fresh fast proxies and clear error states ready for retry',
    });
  }

  // Calculate Health Score (100 base)
  let healthScore = 100;
  issues.forEach((issue) => {
    if (issue.severity === 'critical') healthScore -= 30;
    else if (issue.severity === 'warning') healthScore -= 15;
    else if (issue.severity === 'info') healthScore -= 5;
  });
  healthScore = Math.max(0, Math.min(100, healthScore));

  let status: DiagnosticReport['status'] = 'healthy';
  if (issues.some((i) => i.severity === 'critical')) status = 'critical_errors';
  else if (issues.length > 0) status = 'issues_detected';

  return {
    healthScore,
    status,
    issues,
    scannedAt: new Date().toLocaleTimeString(),
  };
}

/**
 * Executes 1-click automated repair for all identified bugs
 */
export function executeAutoFix(
  report: DiagnosticReport,
  params: {
    targetUrl: string;
    setTargetUrl: (url: string) => void;
    proxyConfig: ProxyConfig;
    setProxyConfig: Dispatch<SetStateAction<ProxyConfig>>;
    redirectConfig: RedirectConfig;
    setRedirectConfig: Dispatch<SetStateAction<RedirectConfig>>;
    sessions: SessionData[];
    setSessions: Dispatch<SetStateAction<SessionData[]>>;
    onAddLog?: (msg: string, level?: 'info' | 'success' | 'warning' | 'error') => void;
  }
): FixResult[] {
  const results: FixResult[] = [];
  const {
    targetUrl,
    setTargetUrl,
    proxyConfig,
    setProxyConfig,
    redirectConfig,
    setRedirectConfig,
    sessions,
    setSessions,
    onAddLog,
  } = params;

  // Fix 1: Target URL issues
  let fixedUrl = targetUrl.trim();
  const urlIssue = report.issues.find((i) => i.category === 'url' || i.id === 'url-ssrf-local');
  if (urlIssue) {
    if (urlIssue.id === 'url-empty') {
      fixedUrl = 'https://example.com';
      setTargetUrl(fixedUrl);
      results.push({
        issueId: urlIssue.id,
        title: urlIssue.title,
        actionTaken: 'Initialized default target URL: https://example.com',
        status: 'fixed',
      });
    } else if (urlIssue.id === 'url-missing-protocol') {
      fixedUrl = `https://${fixedUrl}`;
      setTargetUrl(fixedUrl);
      results.push({
        issueId: urlIssue.id,
        title: urlIssue.title,
        actionTaken: `Prepended secure protocol: ${fixedUrl}`,
        status: 'fixed',
      });
    } else if (urlIssue.id === 'url-ssrf-local') {
      fixedUrl = 'https://httpbin.org/ip';
      setTargetUrl(fixedUrl);
      results.push({
        issueId: urlIssue.id,
        title: urlIssue.title,
        actionTaken: 'Replaced local/private address with public test endpoint https://httpbin.org/ip',
        status: 'fixed',
      });
    }
  }

  // Fix 2: Proxy issues
  const proxyIssue = report.issues.find((i) => i.category === 'proxy');
  if (proxyIssue) {
    const bestNodes = autoPickBestNodes(100);
    const formatted = formatNodesAsMultiProxyList(bestNodes);

    setProxyConfig((prev) => ({
      ...prev,
      mode: 'multi',
      multiProxyList: formatted,
      vpnMode: true,
      vpnSameForAll: false,
      autoFetchOnStart: false,
      vpnCountry: 'ALL',
    }));

    results.push({
      issueId: proxyIssue.id,
      title: proxyIssue.title,
      actionTaken: `Auto-injected ${bestNodes.length} verified low-ping proxies/VPN nodes into multi-proxy pool`,
      status: 'fixed',
    });
  }

  // Fix 3: Redirect configuration
  const redirectIssue = report.issues.find((i) => i.category === 'redirect');
  if (redirectIssue) {
    setRedirectConfig((prev) => {
      let dest = (prev.customDestination || '').trim();
      if (dest && !/^https?:\/\//i.test(dest)) {
        const candidate = `https://${dest}`;
        dest = validateUrl(candidate).valid ? candidate : '';
      } else if (dest && !validateUrl(dest).valid) {
        dest = '';
      }
      return {
        ...prev,
        waitTime: Math.max(3.5, prev.waitTime),
        customDestination: dest,
      };
    });

    results.push({
      issueId: redirectIssue.id,
      title: redirectIssue.title,
      actionTaken: 'Optimized redirect wait time to 3.5s and validated destination URL scheme',
      status: 'fixed',
    });
  }

  // Fix 4: Session errors & Anti-Bot Protection
  const sessionIssue = report.issues.find((i) => i.category === 'session');
  if (sessionIssue) {
    const bestNodes = autoPickBestNodes(sessions.length);

    setSessions((prev) =>
      prev.map((s, idx) => {
        if (s.status !== 'FAILED') return s;
        const replacementProxy = bestNodes.length > 0 ? bestNodes[idx % bestNodes.length] : undefined;
        const stealthUA = STEALTH_USER_AGENTS[idx % STEALTH_USER_AGENTS.length];

        return {
          ...s,
          status: 'WAITING',
          error: null,
          config: {
            ...s.config,
            userAgent: stealthUA,
          },
          assignedProxy: replacementProxy ? replacementProxy.endpoint : s.assignedProxy,
          vpnInfo: replacementProxy
            ? {
                country: replacementProxy.country,
                countryCode: replacementProxy.countryCode,
                flag: replacementProxy.flag,
                city: replacementProxy.city,
                ping: replacementProxy.pingMs,
                protocol: replacementProxy.protocol,
              }
            : s.vpnInfo,
        };
      })
    );

    results.push({
      issueId: sessionIssue.id,
      title: sessionIssue.title,
      actionTaken:
        'Rotated User-Agents on failed sessions, swapped dead node IPs, and reset failed session states',
      status: 'fixed',
    });
  }

  const remainingManual = report.issues.length - results.length;
  if (onAddLog) {
    onAddLog(
      remainingManual > 0
        ? `Auto Bug Fixer: Repaired ${results.length} issue(s); ${remainingManual} issue(s) need manual review.`
        : `Auto Bug Fixer: Repaired ${results.length} system issue(s) automatically.`,
      remainingManual > 0 ? 'warning' : 'success'
    );
  }

  return results;
}
