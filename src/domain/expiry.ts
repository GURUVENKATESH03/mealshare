export function expiryLabel(expiry: string, now: number, pickupEnd?: string | null): string {
  const times = [Date.parse(expiry), pickupEnd ? Date.parse(pickupEnd) : Infinity];
  const end = Math.min(...times);
  if (!Number.isFinite(end)) return 'Expiry unavailable';
  const remaining = end - now;
  if (remaining <= 0) return 'Expired';
  const minutes = Math.ceil(remaining / 60000);
  return minutes < 60 ? `Expires in ${minutes}m` : minutes < 1440 ? `Expires in ${Math.floor(minutes / 60)}h ${minutes % 60}m` : `Expires in ${Math.floor(minutes / 1440)}d`;
}
