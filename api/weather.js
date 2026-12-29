// GET /api/weather?q=Berlin;New York;-33.87,151.21 — one paid call for up to 10 places. Core in _weather.js.
import { paidGet } from './_sell.js';
import { parsePlaces, forecast } from './_weather.js';

export const DESCRIPTION = 'Weather now, next 24 hours and daily forecast for up to 10 places in one call, worldwide. GET ?q=Berlin;New York;-33.87,151.21 (a city, a city with country code, or lat,lon; semicolons between places). Per place: temperature in C and F, feels-like, humidity, wind, cloud, pressure, rain and condition, plus daily min, max and rain in the local calendar. Data: MET Norway. US$0.002 per call, not per place, in USDC on Base. If no place can be answered, no charge.';
export const PARAM = { type: 'string', description: 'One place or up to 10 separated by ";": a city (15,000 people or more), "City, CC" with a 2-letter country code ("Portland, ME" works for US states), or lat,lon' };
export default paidGet({
  service: 'weather', name: 'Weather', amount: '2000', launchPrice: true, description: DESCRIPTION, param: 'q', paramSchema: PARAM,
  tags: ['weather', 'forecast', 'temperature', 'batch', 'data'], example: 'Berlin',
  // Real answer for the saved source file in scripts/weather, cut to one hour and one day; test.mjs compares it.
  exampleOut: {"paid":true,"places_ok":1,"places_failed":0,"results":[{"query":"Berlin","ok":true,"place":{"name":"Berlin","country":"DE","lat":52.5244,"lon":13.4105},"timezone":"Europe/Berlin","forecast_updated_at":"2026-12-29T17:18:22Z","now":{"time":"2026-12-29T18:00:00Z","temp_c":6.7,"temp_f":44.1,"feels_like_c":3.3,"humidity_pct":77.4,"wind_ms":5.2,"wind_from_deg":248.4,"cloud_pct":100,"pressure_hpa":1012.7,"precip_mm":0,"precip_hours":1,"condition":"cloudy"},"hourly":[{"time":"2026-12-29T19:00:00Z","temp_c":6.6,"temp_f":43.9,"feels_like_c":3.2,"humidity_pct":77.9,"wind_ms":5.3,"wind_from_deg":245.8,"cloud_pct":100,"pressure_hpa":1012.4,"precip_mm":0,"precip_hours":1,"condition":"cloudy"}],"daily":[{"date":"2026-12-30","min_c":5.8,"max_c":9.8,"min_f":42.4,"max_f":49.6,"precip_mm":3,"max_wind_ms":6.1,"partial":false}]}]},
  parse: parsePlaces, run: forecast,
  // ?health=1 answers one place for real, so an outage of the source shows before a buyer meets it.
  ready: async () => { const r = (await forecast(parsePlaces('Berlin').input)).body.results[0]; return { source_ok: r.ok, forecast_updated_at: r.forecast_updated_at || null, days: r.daily?.length || 0, ...(r.error ? { error: r.error } : {}) }; },
});
