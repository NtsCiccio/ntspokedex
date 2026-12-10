const repo = "NtsCiccio/ntspokedex";
const RELEASES_API = `https://api.github.com/repos/${repo}/releases/latest`;

export const releasesUrl = `https://github.com/${repo}/releases`;

function parts(version: string): number[] {
  return version
    .replace(/^v/, "")
    .split(".")
    .map((part) => Number.parseInt(part, 10) || 0);
}

export function isNewerVersion(latest: string, current: string): boolean {
  const a = parts(latest);
  const b = parts(current);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0);
    if (diff !== 0) return diff > 0;
  }
  return false;
}

export async function fetchLatestVersion(): Promise<string | null> {
  const response = await fetch(RELEASES_API, {
    headers: { Accept: "application/vnd.github+json" },
  });
  if (!response.ok) return null;
  const data = (await response.json()) as { tag_name?: string };
  return data.tag_name ?? null;
}
