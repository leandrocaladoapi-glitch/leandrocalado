// node scripts/weather/compare.mjs — runs the /api/weather core on 30 real cities (MET Norway) and compares the same
// hours and days with Open-Meteo (https://open-meteo.com, best_match models), a second open forecast. Needs network.
// This measures how far two forecasts agree, not how right either one is: nobody knows yet what the weather will do.
import { parsePlaces, forecast } from '../../api/_weather.js';

export const CITIES = ['Berlin', 'London', 'Paris', 'Madrid', 'Rome', 'Moscow', 'Istanbul', 'Cairo', 'Lagos', 'Nairobi',
  'Johannesburg', 'Dubai', 'Mumbai', 'Delhi', 'Singapore', 'Bangkok', 'Tokyo', 'Seoul', 'Beijing', 'Sydney',
  'Auckland', 'Los Angeles', 'New York', 'Chicago', 'Mexico City', 'Bogota', 'Lima', 'São Paulo', 'Buenos Aires', 'Toronto'];

const OM = 'https://api.open-meteo.com/v1/forecast';
async function openMeteo(lat, lon, tz, fetcher) {
  const u = `${OM}?latitude=${lat}&longitude=${lon}&hourly=temperature_2m&daily=temperature_2m_max,temperature_2m_min,precipitation_sum`
    + `&timezone=${encodeURIComponent(tz)}&forecast_days=9&timeformat=unixtime`;
  for (let t = 0; t < 3; t++) {
    try { const r = await fetcher(u, { signal: AbortSignal.timeout(10000) }); if (r.status === 200) return await r.json(); } catch { /* retry */ }
    await new Promise((ok) => { setTimeout(ok, 1500); });
  }
  return null;
}

const stats = (a) => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y), q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
  const r1 = (v) => Math.round(v * 10) / 10;
  return { n: a.length, mean: r1(a.reduce((x, y) => x + y, 0) / a.length), median: r1(q(0.5)), p90: r1(q(0.9)), max: r1(s.at(-1)),
    within_2c_pct: Math.round((a.filter((x) => x <= 2).length / a.length) * 100) };
};

export async function compare({ fetcher = fetch, now = Date.now(), cities = CITIES } = {}) {
  const ours = [];
  for (let i = 0; i < cities.length; i += 10) {
    const { input, error } = parsePlaces(cities.slice(i, i + 10).join(';'));
    if (error) throw new Error(error);
    ours.push(...(await forecast(input, { fetcher, now })).body.results);
  }
  const hourly = [], dayMax = { '1-2': [], '3-5': [], '6-7': [] }, dayMin = { '1-2': [], '3-5': [], '6-7': [] };
  let rainDays = 0, rainSame = 0;
  const notes = [], worst = [];
  for (const r of ours) {
    if (!r.ok) { notes.push(`${r.query}: ours failed (${r.error})`); continue; }
    const lat = Number(r.place.lat.toFixed(2)), lon = Number(r.place.lon.toFixed(2));
    const om = await openMeteo(lat, lon, r.timezone, fetcher);
    if (!om) { notes.push(`${r.query}: Open-Meteo did not answer`); continue; }
    const at = new Map(om.hourly.time.map((t, k) => [t * 1000, om.hourly.temperature_2m[k]]));
    for (const h of r.hourly) {
      const o = at.get(Date.parse(h.time));
      if (o == null || h.temp_c == null) continue;
      const d = Math.abs(h.temp_c - o); hourly.push(d); worst.push({ city: r.query, time: h.time, ours: h.temp_c, open_meteo: o, diff: Math.round(d * 10) / 10 });
    }
    const days = new Map(om.daily.time.map((t, k) => [new Date((t + om.utc_offset_seconds) * 1000).toISOString().slice(0, 10), k]));
    r.daily.forEach((d, lead) => {
      const k = days.get(d.date);
      if (d.partial || k == null || lead === 0) return;
      const band = lead <= 2 ? '1-2' : lead <= 5 ? '3-5' : '6-7';
      if (lead > 7) return;
      dayMax[band].push(Math.abs(d.max_c - om.daily.temperature_2m_max[k]));
      dayMin[band].push(Math.abs(d.min_c - om.daily.temperature_2m_min[k]));
      const p = om.daily.precipitation_sum[k];
      if (p != null) { rainDays++; if ((d.precip_mm >= 1) === (p >= 1)) rainSame++; }
    });
  }
  worst.sort((a, b) => b.diff - a.diff);
  return {
    run_at: new Date(now).toISOString(), cities: cities.length, cities_compared: ours.length - notes.length,
    hourly_temp_c: stats(hourly),
    daily_max_c: Object.fromEntries(Object.entries(dayMax).map(([k, v]) => [`days_${k}`, stats(v)])),
    daily_min_c: Object.fromEntries(Object.entries(dayMin).map(([k, v]) => [`days_${k}`, stats(v)])),
    wet_day_agreement: { days: rainDays, same: rainSame, pct: rainDays ? Math.round((rainSame / rainDays) * 100) : null, threshold_mm: 1 },
    largest_hourly_gaps: worst.slice(0, 5), notes,
  };
}

if (import.meta.url === `file://${process.argv[1]}`) console.log(JSON.stringify(await compare(), null, 1));
