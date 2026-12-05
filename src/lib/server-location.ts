import { isWithinOfficeRadius, OFFICE_LOCATION_LABEL } from './location';

/**
 * Returns Vastu Shikhar Office label if within 50m of office coordinates,
 * otherwise performs best-effort reverse geocoding via OpenStreetMap Nominatim.
 */
export async function reverseGeocodeLocation(lat: number, lng: number): Promise<string> {
  if (isWithinOfficeRadius(lat, lng)) {
    return OFFICE_LOCATION_LABEL;
  }
  const fallback = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
      lat
    )}&lon=${encodeURIComponent(lng)}&zoom=16&addressdetails=1`;

    const res = await fetch(url, {
      headers: {
        'User-Agent': 'MangoTreeDailyWorkPortal/1.0',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(2500),
    });

    if (!res.ok) return fallback;
    const data = (await res.json()) as {
      display_name?: string;
      address?: Record<string, string | undefined>;
    };

    const a = data?.address;
    if (a) {
      const area =
        a.suburb ||
        a.neighbourhood ||
        a.road ||
        a.residential ||
        a.village ||
        a.town;
      const city = a.city || a.state_district || a.town || a.county;
      const state = a.state;

      const parts = [area, city, state].filter(
        (part, index, self) => Boolean(part) && self.indexOf(part) === index
      );
      if (parts.length > 0) {
        return parts.slice(0, 3).join(', ');
      }
    }

    if (data?.display_name) {
      return data.display_name.split(',').slice(0, 3).join(',').trim();
    }
    return fallback;
  } catch {
    return fallback;
  }
}
