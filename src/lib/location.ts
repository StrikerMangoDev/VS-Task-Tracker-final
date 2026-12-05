export interface CapturedLocation {
  lat: number;
  lng: number;
  accuracy?: number;
}

// 28°35'49.6"N 77°02'31.9"E — Office Geofence (50m radius)
export const OFFICE_LAT = 28 + 35 / 60 + 49.6 / 3600;
export const OFFICE_LNG = 77 + 2 / 60 + 31.9 / 3600;
export const OFFICE_RADIUS_METERS = 50;
export const OFFICE_LOCATION_LABEL = 'Vastu Shikhar Office, Dwarka';

export function isValidCoordinatePair(lat: unknown, lng: unknown): boolean {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

/**
 * Computes great-circle distance in meters using the Haversine formula.
 */
export function getDistanceMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6_371_000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function isWithinOfficeRadius(lat?: number | null, lng?: number | null): boolean {
  if (!isValidCoordinatePair(lat, lng)) return false;
  return getDistanceMeters(lat as number, lng as number, OFFICE_LAT, OFFICE_LNG) <= OFFICE_RADIUS_METERS;
}

export function buildGoogleMapsUrl(lat?: number | null, lng?: number | null): string | null {
  if (!isValidCoordinatePair(lat, lng)) return null;
  return `https://maps.google.com/?q=${lat},${lng}`;
}

export function formatShortLocation(
  address?: string | null,
  lat?: number | null,
  lng?: number | null
): string {
  if (isWithinOfficeRadius(lat, lng)) {
    return OFFICE_LOCATION_LABEL;
  }
  if (address?.trim()) return address.trim();
  if (isValidCoordinatePair(lat, lng)) {
    return `${(lat as number).toFixed(4)}, ${(lng as number).toFixed(4)}`;
  }
  return '';
}

function geolocationErrorMessage(code: number): string {
  if (code === 1) {
    return "Location access is blocked. Please click the lock/site-settings icon in your browser's address bar, set Location to 'Allow', and try again.";
  }
  if (code === 2) {
    return 'Unable to detect your GPS location. Please turn on device Location / Wi-Fi services and try again.';
  }
  if (code === 3) {
    return 'Location request timed out. Please ensure Location is enabled and try again.';
  }
  return 'Could not get your location. Please allow browser location access and try again.';
}

/**
 * Requests current browser geolocation.
 * - `required: true`: throws a user-friendly Error if blocked or unavailable.
 * - `required: false`: resolves cleanly to null on error/timeout (used for auto check-out).
 */
export async function getBrowserLocation(options?: {
  required?: boolean;
  timeoutMs?: number;
}): Promise<CapturedLocation | null> {
  const required = options?.required ?? true;
  const timeoutMs = options?.timeoutMs ?? (required ? 12000 : 3500);

  if (typeof window === 'undefined' || typeof navigator === 'undefined' || !navigator.geolocation) {
    if (required) {
      throw new Error('Browser location access is not supported or requires HTTPS.');
    }
    return null;
  }

  return new Promise<CapturedLocation | null>((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          accuracy: Math.round(position.coords.accuracy || 0),
        });
      },
      (err) => {
        if (required) {
          reject(new Error(geolocationErrorMessage(err.code)));
        } else {
          resolve(null);
        }
      },
      {
        enableHighAccuracy: true,
        timeout: timeoutMs,
        maximumAge: 30_000,
      }
    );
  });
}
