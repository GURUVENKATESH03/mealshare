export type Coordinates = { latitude: number; longitude: number };

// Device-local discovery location. Nearby alerts separately save a location with explicit opt-in.
const LOCATION_KEY = 'mealshare-location';

export function parseCoordinates(latitude: string, longitude: string): Coordinates | null {
  if (!latitude.trim() || !longitude.trim()) return null;
  const lat = Number(latitude), lng = Number(longitude);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) return null;
  return { latitude: lat, longitude: lng };
}

export function loadLocation(storage: Pick<Storage, 'getItem'>): Coordinates | null {
  try {
    const raw = storage.getItem(LOCATION_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw);
    if (typeof value?.latitude !== 'number' || typeof value?.longitude !== 'number') return null;
    return parseCoordinates(String(value.latitude), String(value.longitude));
  } catch { return null; }
}

export function saveLocation(storage: Pick<Storage, 'setItem'>, value: Coordinates): void {
  try { storage.setItem(LOCATION_KEY, JSON.stringify(value)); } catch { /* Location remains available in memory. */ }
}

export function clearLocation(storage: Pick<Storage, 'removeItem'>): void {
  try { storage.removeItem(LOCATION_KEY); } catch { /* Location is still cleared from the page. */ }
}
