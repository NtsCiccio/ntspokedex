import { isIPv6 } from "node:net";

function normalizeAddress(address: string): string {
  const trimmed = address.trim();
  if (trimmed.startsWith("::ffff:")) return trimmed.slice("::ffff:".length);
  return trimmed;
}

function ipv4ToInt(address: string): number | null {
  const parts = address.split(".");
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const octet = Number(part);
    if (octet > 255) return null;
    value = (value << 8) | octet;
  }
  return value >>> 0;
}

function matchesIpv4Cidr(address: string, cidr: string): boolean {
  const [network, bitsRaw] = cidr.split("/");
  if (bitsRaw === undefined) return false;
  const bits = Number(bitsRaw);
  if (!Number.isInteger(bits) || bits < 0 || bits > 32) return false;
  const ip = ipv4ToInt(address);
  const base = ipv4ToInt(network);
  if (ip === null || base === null) return false;
  if (bits === 0) return true;
  const mask = (0xffffffff << (32 - bits)) >>> 0;
  return (ip & mask) === (base & mask);
}

export function isTrustedProxy(remoteAddress: string, trustedProxies: string[]): boolean {
  const address = normalizeAddress(remoteAddress);
  return trustedProxies.some((entry) => {
    const proxy = normalizeAddress(entry);
    if (proxy.includes("/")) return matchesIpv4Cidr(address, proxy);
    return proxy === address;
  });
}

// Forwarded headers are only meaningful when the direct peer is a configured proxy. Proxies append
// to X-Forwarded-For, so anything left of the last untrusted hop was written by the client itself.
export function getClientIp(
  headers: Headers,
  remoteAddress: string | undefined,
  trustedProxies: string[],
): string {
  if (!remoteAddress) return "unknown";
  if (isTrustedProxy(remoteAddress, trustedProxies)) {
    const hops = (headers.get("x-forwarded-for") ?? "")
      .split(",")
      .map(normalizeAddress)
      .filter((hop) => hop.length > 0)
      .reverse();
    const client = hops.find((hop) => !isTrustedProxy(hop, trustedProxies)) ?? hops.at(-1);
    if (client) return client;
  }
  return normalizeAddress(remoteAddress);
}

// An IPv6 customer owns at least a /64: limiting single addresses would let one client use billions.
export function rateLimitAddress(ip: string): string {
  if (!isIPv6(ip)) return ip;
  const [head, tail] = ip.split("%")[0].split("::");
  const groups = head === "" ? [] : head.split(":");
  if (tail !== undefined) {
    const last = tail === "" ? [] : tail.split(":");
    while (groups.length + last.length < 8) groups.push("0");
    groups.push(...last);
  }
  return `${groups
    .slice(0, 4)
    .map((group) => Number.parseInt(group, 16).toString(16))
    .join(":")}::/64`;
}
