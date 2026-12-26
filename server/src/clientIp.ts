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

// Forwarded headers are only meaningful when the direct peer is a configured proxy.
export function getClientIp(
  headers: Headers,
  remoteAddress: string | undefined,
  trustedProxies: string[],
): string {
  if (remoteAddress && isTrustedProxy(remoteAddress, trustedProxies)) {
    const forwarded = headers.get("x-forwarded-for");
    const first = forwarded?.split(",")[0]?.trim();
    if (first) return normalizeAddress(first);
  }
  if (remoteAddress) return normalizeAddress(remoteAddress);
  return "unknown";
}
