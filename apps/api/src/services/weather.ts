import { prisma } from '../lib/prisma';

/**
 * Weather from Open-Meteo (free for non-commercial use, no key; data CC BY 4.0, so the UI links to open-meteo.com).
 * The city is looked up once with the geocoding API and its coordinates are saved in Preferences.
 * One forecast per location is fetched at most every 4 hours and shared by every page and user (identical
 * requests at the same moment share one call). If a refresh fails, the last forecast is shown, marked stale.
 */
export const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
export const GEOCODE_URL = 'https://geocoding-api.open-meteo.com/v1/search';

/** WMO weather codes, as listed in the Open-Meteo docs. */
export const WMO: Record<number, string> = {
  0: 'Clear sky', 1: 'Mainly clear', 2: 'Partly cloudy', 3: 'Overcast', 45: 'Fog', 48: 'Depositing rime fog',
  51: 'Light drizzle', 53: 'Moderate drizzle', 55: 'Dense drizzle', 56: 'Light freezing drizzle', 57: 'Dense freezing drizzle',
  61: 'Slight rain', 63: 'Moderate rain', 65: 'Heavy rain', 66: 'Light freezing rain', 67: 'Heavy freezing rain',
  71: 'Slight snowfall', 73: 'Moderate snowfall', 75: 'Heavy snowfall', 77: 'Snow grains',
  80: 'Slight rain showers', 81: 'Moderate rain showers', 82: 'Violent rain showers', 85: 'Slight snow showers', 86: 'Heavy snow showers',
  95: 'Thunderstorm', 96: 'Thunderstorm with slight hail', 99: 'Thunderstorm with heavy hail',
};

export class WeatherError extends Error {}

// Tests never reach the real service; they pass a mock with setWeatherFetch.
const realFetch: typeof fetch = process.env.VITEST ? async () => { throw new Error('No network in tests'); } : (...a) => fetch(...a);
let fetcher: typeof fetch = realFetch;
export function setWeatherFetch(f: typeof fetch | null) { fetcher = f ?? realFetch; cache.clear(); weatherStats.calls = 0; }
/** Forecast requests actually sent (tests read this). */
export const weatherStats = { calls: 0 };

export interface Weather {
  city: string; timeZone: string;
  current: { temperature: number; feelsLike: number; humidity: number; windKmh: number; code: number; text: string; isDay: boolean; time: string };
  days: Array<{ date: string; max: number; min: number; code: number; text: string; rainChance: number | null; sunrise: string; sunset: string }>;
  /** When this forecast was fetched; `stale` when a refresh failed and this is the last good one. */
  fetchedAt: string;
  stale?: boolean;
}

const cache = new Map<string, { at: number; data: Weather }>();
export const WEATHER_TTL_MS = 4 * 60 * 60 * 1000;
const pending = new Map<string, Promise<Weather>>();

async function getJson<T>(url: string): Promise<T> {
  let res: Response;
  try { res = await fetcher(url, { signal: AbortSignal.timeout(8000) }); } catch { throw new WeatherError('Weather is unavailable right now (no internet?).'); }
  if (!res.ok) throw new WeatherError(`The weather service returned an error (${res.status}).`);
  return (await res.json()) as T;
}

export async function geocode(name: string): Promise<{ name: string; lat: number; lon: number } | null> {
  const j = await getJson<{ results?: Array<{ name: string; latitude: number; longitude: number; admin1?: string; country?: string }> }>(
    `${GEOCODE_URL}?${new URLSearchParams({ name, count: '1', language: 'en', format: 'json' })}`);
  const r = j.results?.[0];
  return r ? { name: r.name, lat: r.latitude, lon: r.longitude } : null;
}

export async function weatherFor(userId: string): Promise<Weather> {
  const prefs = await prisma.preferences.findUnique({ where: { userId } });
  const city = prefs?.weatherCity ?? 'Visakhapatnam';
  let lat = prefs?.weatherLat ?? null, lon = prefs?.weatherLon ?? null;
  if (lat === null || lon === null) {
    const g = await geocode(city);
    if (!g) throw new WeatherError(`Couldn't find "${city}". Check the city name in Settings.`);
    lat = g.lat; lon = g.lon;
    await prisma.preferences.upsert({ where: { userId }, create: { userId, weatherLat: lat, weatherLon: lon }, update: { weatherLat: lat, weatherLon: lon } });
  }
  const key = `${lat.toFixed(3)},${lon.toFixed(3)}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < WEATHER_TTL_MS) return { ...hit.data, city };
  let p = pending.get(key);
  if (!p) {
    p = fetchForecast(lat, lon, city).finally(() => pending.delete(key));
    pending.set(key, p);
  }
  try {
    const data = await p;
    cache.set(key, { at: Date.now(), data });
    return { ...data, city };
  } catch (e) {
    // Refresh failed: keep showing the last forecast we have, marked as stale.
    if (hit) return { ...hit.data, city, stale: true };
    throw e;
  }
}

async function fetchForecast(lat: number, lon: number, city: string): Promise<Weather> {
  weatherStats.calls++;
  const q = new URLSearchParams({
    latitude: String(lat), longitude: String(lon), timezone: 'auto', forecast_days: '5',
    current: 'temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m,is_day',
    daily: 'temperature_2m_max,temperature_2m_min,weather_code,precipitation_probability_max,sunrise,sunset',
  });
  const j = await getJson<{
    timezone: string;
    current: { time: string; temperature_2m: number; relative_humidity_2m: number; apparent_temperature: number; weather_code: number; wind_speed_10m: number; is_day: number };
    daily: { time: string[]; temperature_2m_max: number[]; temperature_2m_min: number[]; weather_code: number[]; precipitation_probability_max?: Array<number | null>; sunrise: string[]; sunset: string[] };
  }>(`${FORECAST_URL}?${q}`);
  const c = j.current;
  return {
    city, timeZone: j.timezone, fetchedAt: new Date().toISOString(),
    current: { temperature: Math.round(c.temperature_2m), feelsLike: Math.round(c.apparent_temperature), humidity: Math.round(c.relative_humidity_2m), windKmh: Math.round(c.wind_speed_10m), code: c.weather_code, text: WMO[c.weather_code] ?? 'Unknown', isDay: c.is_day === 1, time: c.time },
    days: j.daily.time.map((date, i) => ({
      date, max: Math.round(j.daily.temperature_2m_max[i]!), min: Math.round(j.daily.temperature_2m_min[i]!), code: j.daily.weather_code[i]!, text: WMO[j.daily.weather_code[i]!] ?? 'Unknown',
      rainChance: j.daily.precipitation_probability_max?.[i] ?? null, sunrise: j.daily.sunrise[i]!, sunset: j.daily.sunset[i]!,
    })),
  };
}
