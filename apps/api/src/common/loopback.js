import { isIPv4 } from 'node:net';

/**
 * Loopback checks of a local installation (ADR-003): what listens on, or is
 * addressed by, one of these is reachable only from this computer.
 */

/** A loopback IP address: `127.0.0.0/8` or `::1`. Names are not addresses, not even `localhost`. */
export function isLoopbackAddress(value) {
  return value === '::1' || (isIPv4(value) && value.startsWith('127.'));
}

/** A host name as `URL.hostname` gives it: `localhost`, `127.x.x.x` or `[::1]`. */
function isLoopbackHostname(hostname) {
  return hostname === 'localhost' || hostname === '[::1]' || isLoopbackAddress(hostname);
}

/** An origin (`scheme://host[:port]`) on this computer. */
export function isLoopbackOrigin(origin) {
  return URL.canParse(origin) && isLoopbackHostname(new URL(origin).hostname);
}

/** A `Host` header value (`host[:port]`) that names this computer. */
export function isLoopbackHostHeader(value) {
  if (typeof value !== 'string' || !/^[\w.:[\]-]+$/.test(value)) return false;
  return isLoopbackOrigin(`http://${value}`);
}
