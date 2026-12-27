/**
 * Auto IP Changer & Session Proxy Rotator Engine
 * Supports Single Shared VPN across all 100 sessions (default) as well as rotating VPN/Multi-Proxy pools.
 */

import { SessionData, ProxyConfig } from '../types';
import { getVpnForSession, getSharedVpnServer, getVpnServersByCountry, FreeVpnServer } from './freeVpn';
import { autoPickBestNodes } from './autoFinder';

/**
 * Rotates an array by a given cycle offset, ensuring fresh ordering on every iteration.
 */
export function rotateArray<T>(arr: T[], offset: number): T[] {
  if (!arr || arr.length === 0) return [];
  const n = arr.length;
  const normalized = ((offset % n) + n) % n;
  return [...arr.slice(normalized), ...arr.slice(0, normalized)];
}

export interface RotatedSessionAssignment {
  sessionId: number;
  newProxy: string;
  previousProxy?: string | null;
  ipChanged: boolean;
  vpnInfo?: SessionData['vpnInfo'];
}

/**
 * Assigns or rotates IPs for all sessions for the current run cycle.
 * When VPN mode is enabled with vpnSameForAll !== false, ALL sessions receive the exact same single VPN relay.
 */
export function rotateSessionIps(
  numSessions: number,
  cycle: number,
  proxyConfig: ProxyConfig,
  currentSessions: SessionData[],
  liveRelays?: FreeVpnServer[],
  forceNewSharedNode = false
): {
  assignments: Map<number, RotatedSessionAssignment>;
  summaryText: string;
  uniqueIpsCount: number;
  sharedVpnServer?: FreeVpnServer;
} {
  const assignments = new Map<number, RotatedSessionAssignment>();

  const rawList = (proxyConfig.multiProxyList || '')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  // If VPN mode is enabled
  if (proxyConfig.vpnMode) {
    const country = proxyConfig.vpnCountry || 'ALL';
    const sameVpnForAll = proxyConfig.vpnSameForAll !== false;

    if (sameVpnForAll) {
      let nextOffset = forceNewSharedNode ? cycle : 0;
      if (forceNewSharedNode && proxyConfig.vpnServerId) {
        const countryList = getVpnServersByCountry(country, liveRelays);
        const currentIdx = countryList.findIndex((s) => s.id === proxyConfig.vpnServerId);
        if (currentIdx !== -1 && countryList.length > 1) {
          nextOffset = (currentIdx + 1) % countryList.length;
        }
      }
      const sharedVpn = getSharedVpnServer(
        country,
        forceNewSharedNode ? undefined : proxyConfig.vpnServerId,
        nextOffset,
        liveRelays
      );

      for (let id = 1; id <= numSessions; id++) {
        const prev = currentSessions.find((s) => s.id === id);
        const prevProxy = prev?.assignedProxy;
        const isChanged = prevProxy !== sharedVpn.endpoint;

        assignments.set(id, {
          sessionId: id,
          newProxy: sharedVpn.endpoint,
          previousProxy: prevProxy || null,
          ipChanged: isChanged,
          vpnInfo: {
            country: sharedVpn.country,
            countryCode: sharedVpn.countryCode,
            flag: sharedVpn.flag,
            city: sharedVpn.city,
            ping: sharedVpn.pingMs,
            protocol: sharedVpn.protocol,
          },
        });
      }

      return {
        assignments,
        summaryText: `Single Shared VPN (Cycle #${cycle}): All ${numSessions} sessions locked to ${sharedVpn.flag} ${sharedVpn.country} (${sharedVpn.endpoint} • ${sharedVpn.pingMs}ms).`,
        uniqueIpsCount: 1,
        sharedVpnServer: sharedVpn,
      };
    }

    for (let id = 1; id <= numSessions; id++) {
      const prev = currentSessions.find((s) => s.id === id);
      const vpnNode = getVpnForSession(id - 1, country, cycle * 3, liveRelays);
      const prevProxy = prev?.assignedProxy;
      const isChanged = prevProxy !== vpnNode.endpoint;

      assignments.set(id, {
        sessionId: id,
        newProxy: vpnNode.endpoint,
        previousProxy: prevProxy || null,
        ipChanged: isChanged,
        vpnInfo: {
          country: vpnNode.country,
          countryCode: vpnNode.countryCode,
          flag: vpnNode.flag,
          city: vpnNode.city,
          ping: vpnNode.pingMs,
          protocol: vpnNode.protocol,
        },
      });
    }

    const uniqueIps = new Set(Array.from(assignments.values()).map((a) => a.newProxy)).size;
    return {
      assignments,
      summaryText: `Auto IP Changer (Cycle #${cycle}): Rotated ${numSessions} sessions through verified VPN Relays (${uniqueIps} unique IP endpoints).`,
      uniqueIpsCount: uniqueIps,
    };
  }

  // If user provided a multi-proxy list or auto-fetched
  let pool = rawList;
  if (pool.length === 0) {
    const topNodes = autoPickBestNodes(Math.max(numSessions, 100));
    pool = topNodes.map((n) => n.endpoint);
  }

  const rotatedPool = rotateArray(pool, cycle * 2 + 1);

  for (let id = 1; id <= numSessions; id++) {
    const prev = currentSessions.find((s) => s.id === id);
    const assignedIndex = (id - 1) % rotatedPool.length;
    const newEndpoint = rotatedPool[assignedIndex];
    const prevProxy = prev?.assignedProxy;
    const isChanged = prevProxy !== newEndpoint;

    assignments.set(id, {
      sessionId: id,
      newProxy: newEndpoint,
      previousProxy: prevProxy || null,
      ipChanged: isChanged,
    });
  }

  const uniqueIps = new Set(Array.from(assignments.values()).map((a) => a.newProxy)).size;

  return {
    assignments,
    summaryText: `Auto IP Changer (Cycle #${cycle}): Rotated ${numSessions} sessions to fresh proxy nodes (${uniqueIps} unique IPs).`,
    uniqueIpsCount: uniqueIps,
  };
}
