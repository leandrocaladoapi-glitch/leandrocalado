// Core of GET /api/weather. Not a route. Global forecast from MET Norway (CC BY 4.0), up to 10 places per call.
// The source asks callers to identify themselves, to keep 4 decimals or fewer, and not to ask again before Expires:
// answers are kept in memory and in the Vercel runtime cache until then, and revalidated with If-Modified-Since.
import tzlookup from 'tz-lookup';
import { getCache } from '@vercel/functions';
import CITIES from './_cities.js';

export const MAX_PLACES = 10;
const SOURCE = 'https://api.met.no/weatherapi/locationforecast/2.0/complete';
const UA = 'leandrocaladoferreira-weather/1.0 https://leandrocaladoferreira.com/agents#weather';
const STALE_MS = 3 * 3600e3; // if the source is down, an answer up to 3 hours past Expires is still sent, marked stale

const fold = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
let index;
// Name -> places, biggest first (GeoNames, 15,000 people or more).
function cities() {
  if (index) return index;
  index = new Map();
  for (const line of CITIES.split('\n')) {
    const [name, country, region, lat, lon] = line.split('|');
    const k = fold(name);
    if (!index.has(k)) index.set(k, []);
    index.get(k).push({ name, country, ...(region ? { region } : {}), lat: Number(lat), lon: Number(lon) });
  }
  return index;
}

// "France" -> FR and "Texas" -> TX: agents write names as often as codes.
const STATES = 'Alabama AL|Alaska AK|Arizona AZ|Arkansas AR|California CA|Colorado CO|Connecticut CT|Delaware DE|District of Columbia DC|Florida FL|Georgia GA|Hawaii HI|Idaho ID|Illinois IL|Indiana IN|Iowa IA|Kansas KS|Kentucky KY|Louisiana LA|Maine ME|Maryland MD|Massachusetts MA|Michigan MI|Minnesota MN|Mississippi MS|Missouri MO|Montana MT|Nebraska NE|Nevada NV|New Hampshire NH|New Jersey NJ|New Mexico NM|New York NY|North Carolina NC|North Dakota ND|Ohio OH|Oklahoma OK|Oregon OR|Pennsylvania PA|Rhode Island RI|South Carolina SC|South Dakota SD|Tennessee TN|Texas TX|Utah UT|Vermont VT|Virginia VA|Washington WA|West Virginia WV|Wisconsin WI|Wyoming WY';
let areas;
// A name can be both a state and a country (Georgia), so it maps to a list of { country } or { region }.
function areasNamed(text) {
  if (!areas) {
    areas = new Map();
    const add = (name, area) => { const k = fold(name); areas.set(k, [...(areas.get(k) || []), area]); };
    const names = new Intl.DisplayNames(['en'], { type: 'region' });
    for (const code of new Set([...cities().values()].flat().map((p) => p.country))) { try { add(names.of(code), { country: code }); } catch { /* not a region code */ } }
    for (const s of STATES.split('|')) add(s.slice(0, -3), { country: 'US', region: s.slice(-2) });
    for (const n of ['USA', 'United States of America']) add(n, { country: 'US' });
    for (const n of ['UK', 'Great Britain', 'England', 'Scotland', 'Wales', 'Northern Ireland']) add(n, { country: 'GB' });
  }
  return areas.get(fold(text)) || [];
}

export function findPlace(raw) {
  const text = raw.trim();
  const c = text.match(/^(-?\d{1,3}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)$/);
  if (c) {
    const lat = Number(c[1]), lon = Number(c[2]);
    return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : { error: 'latitude must be -90 to 90 and longitude -180 to 180' };
  }
  const [name, ...rest] = text.split(',').map((x) => x.trim());
  const hint = rest.filter(Boolean).map((x) => ({ code: x.toUpperCase(), areas: areasNamed(x) }));
  const found = (cities().get(fold(name)) || []).filter((p) => hint.every((h) => h.code === p.country || h.code === p.region
    || h.areas.some((a) => a.country === p.country && (!a.region || a.region === p.region))));
  if (!found.length) return { error: 'place not found; use a city of 15,000 people or more, "City, Country" or "City, CC", or lat,lon' };
  return { ...found[0], ...(found.length > 1 ? { other_matches: found.length - 1 } : {}) };
}

// The names other weather APIs use, read when q is absent: lat and lon, or city (location, name, address) with an optional country.
export function placesFromQuery(sp) {
  const get = (...names) => { for (const n of names) { const v = String(sp.get(n) ?? '').trim(); if (v) return v; } return ''; };
  const q = get('q');
  if (q) return q;
  const lat = get('lat', 'latitude'), lon = get('lon', 'longitude', 'lng');
  if (lat || lon) return `${lat},${lon}`;
  const city = get('city', 'location', 'name', 'address'), country = get('country');
  return city && country && !city.includes(';') ? `${city}, ${country}` : city;
}

export function parsePlaces(value) {
  const parts = value.split(';').map((x) => x.trim()).filter(Boolean);
  if (!parts.length) return { error: 'q is empty' };
  if (parts.length > MAX_PLACES) return { error: `q takes up to ${MAX_PLACES} places, got ${parts.length}` };
  if (parts.some((p) => p.length > 100)) return { error: 'a place has more than 100 characters' };
  const input = parts.map((query) => ({ query, ...findPlace(query) }));
  if (input.every((p) => p.error)) return { error: `no place found: ${input[0].error}` };
  return { input };
}

const memory = new Map();
const shared = () => { try { return getCache({ namespace: 'weather' }); } catch { return null; } };
async function load(lat, lon, fetcher, now) {
  const key = `${lat},${lon}`;
  let hit = memory.get(key);
  if (!hit || hit.expires <= now) {
    const s = await shared()?.get(key).catch(() => null);
    if (s && (!hit || s.expires > hit.expires)) hit = s;
  }
  if (hit && hit.expires > now) return hit;
  try {
    const r = await fetcher(`${SOURCE}?lat=${lat}&lon=${lon}`, { headers: { 'user-agent': UA, ...(hit?.modified ? { 'if-modified-since': hit.modified } : {}) }, signal: AbortSignal.timeout(8000) });
    if (r.status !== 304 && r.status !== 200 && r.status !== 203) throw new Error(`source answered ${r.status}`);
    const expires = Math.max(Date.parse(r.headers.get('expires')) || 0, now + 60e3);
    if (r.status === 304 && !hit) throw new Error('source answered 304');
    const fresh = r.status === 304 ? { ...hit, expires } : { data: (await r.json()).properties, modified: r.headers.get('last-modified'), expires };
    if (memory.size > 300) memory.delete(memory.keys().next().value);
    memory.set(key, fresh);
    await shared()?.set(key, fresh, { ttl: Math.ceil((expires - now + STALE_MS) / 1000) }).catch(() => {});
    return fresh;
  } catch (e) {
    if (hit && now - hit.expires < STALE_MS) return { ...hit, stale: true };
    throw e;
  }
}

const f = (c) => (c == null ? null : Math.round((c * 9 / 5 + 32) * 10) / 10);
const n = (v) => (v == null ? null : v);
const r1 = (v) => Math.round(v * 10) / 10;

// Raw forecast -> now, next 24 hours, and days in the local calendar of the place.
export function shape(data, tz, now) {
  const t = data.timeseries.map((x) => ({ at: Date.parse(x.time), i: x.data.instant.details, h1: x.data.next_1_hours, h6: x.data.next_6_hours }));
  const row = (x) => ({
    time: new Date(x.at).toISOString().replace('.000', ''), temp_c: n(x.i.air_temperature), temp_f: f(x.i.air_temperature),
    feels_like_c: n(x.i.apparent_air_temperature), humidity_pct: n(x.i.relative_humidity), wind_ms: n(x.i.wind_speed),
    wind_from_deg: n(x.i.wind_from_direction), cloud_pct: n(x.i.cloud_area_fraction), pressure_hpa: n(x.i.air_pressure_at_sea_level),
    uv_index_clear_sky: n(x.i.ultraviolet_index_clear_sky),
    precip_mm: n((x.h1 || x.h6)?.details?.precipitation_amount), precip_hours: x.h1 ? 1 : x.h6 ? 6 : null,
    condition: (x.h1 || x.h6)?.summary?.symbol_code ?? null,
  });
  const from = Math.max(0, t.findLastIndex((x) => x.at <= now));
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' });
  const days = new Map();
  for (let k = from; k < t.length; k++) {
    const x = t[k], d = day.format(x.at);
    if (!days.has(d)) days.set(d, { date: d, hours: 0, min: [], max: [], precip: 0, wind: 0 });
    const o = days.get(d);
    o.min.push(x.i.air_temperature); o.max.push(x.i.air_temperature); o.wind = Math.max(o.wind, x.i.wind_speed || 0);
    // Hourly steps use the 1-hour amount. Longer steps use the 6-hour one, which also carries the period's min and max.
    const step = k + 1 < t.length ? (t[k + 1].at - x.at) / 3600e3 : 6;
    const p = step <= 1 && x.h1 ? x.h1 : x.h6;
    if (!p) continue;
    const hours = p === x.h1 ? 1 : 6;
    o.hours += hours; o.precip += p.details?.precipitation_amount || 0;
    if (hours === 6 && p.details?.air_temperature_min != null) { o.min.push(p.details.air_temperature_min); o.max.push(p.details.air_temperature_max); }
  }
  const daily = [...days.values()].slice(0, 8).map((o) => ({
    date: o.date, min_c: Math.min(...o.min), max_c: Math.max(...o.max), min_f: f(Math.min(...o.min)), max_f: f(Math.max(...o.max)),
    precip_mm: r1(o.precip), max_wind_ms: o.wind, partial: o.hours < 18,
  }));
  return { now: row(t[from]), hourly: t.slice(from + 1, from + 25).map(row), daily };
}

export async function forecast(places, { fetcher = fetch, now = Date.now() } = {}) {
  const out = await Promise.all(places.map(async (p) => {
    if (p.error) return { query: p.query, ok: false, error: p.error };
    const { query, ...place } = p;
    // 2 decimals (about 1 km) is finer than the global model and lets nearby requests share one answer.
    const lat = Number(p.lat.toFixed(2)), lon = Number(p.lon.toFixed(2));
    try {
      const { data, stale } = await load(lat, lon, fetcher, now);
      const timezone = tzlookup(lat, lon);
      return { query, ok: true, place, timezone, forecast_updated_at: data.meta.updated_at, ...(stale ? { stale: true } : {}), ...shape(data, timezone, now) };
    } catch (e) { return { query, ok: false, error: `forecast not available: ${String(e.message).slice(0, 80)}` }; }
  }));
  const ok = out.filter((x) => x.ok).length;
  return { delivered: ok > 0, body: { places_ok: ok, places_failed: out.length - ok, results: out,
    attribution: 'Based on data from MET Norway (CC BY 4.0), https://api.met.no/, reshaped. Place names: GeoNames (CC BY 4.0).',
    note: 'Times are UTC; each day in daily follows the local calendar. Not for safety-critical use: check official warnings.' } };
}
