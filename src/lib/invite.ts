const INVITE_IN_LINK = /#invite=([\w-]+)/;

// The code sits after "#" so that browsers never send it: it stays out of proxy and server logs.
export function inviteLink(serverUrl: string, code: string): string {
  return `${serverUrl}/#invite=${code}`;
}

/** Accepts either the bare code or a whole invite link. */
export function inviteCode(text: string): string {
  return INVITE_IN_LINK.exec(text)?.[1] ?? text.trim();
}

export function inviteFromHash(hash: string): string {
  return INVITE_IN_LINK.exec(hash)?.[1] ?? "";
}
