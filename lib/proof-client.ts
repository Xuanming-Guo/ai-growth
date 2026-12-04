/** An anonymous card's claim secret stays in this browser tab, never in a share URL. */
export function saveProofClaim(id: string, token: string | undefined) {
  if (!token) return;
  try { sessionStorage.setItem(`sendwise-proof-${id}`, token); } catch { /* Private browsing may block storage. */ }
}

export function readProofClaim(id: string): string | undefined {
  try { return sessionStorage.getItem(`sendwise-proof-${id}`) || undefined; } catch { return undefined; }
}
