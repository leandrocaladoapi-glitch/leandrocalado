// GET /api/weather?q=Berlin;New York;-33.87,151.21 — one paid call for up to 10 places. Core in _weather.js.
// Also ?city= (with &country=) and ?lat=&lon=, the names other weather APIs on the x402 Bazaar use.
import { paidGet } from './_sell.js';
import { after } from './_items.js';
import { parsePlaces, placesFromQuery, forecast } from './_weather.js';

export const DESCRIPTION = 'Weather forecast by city name or coordinates: current weather, the next 24 hours and a daily forecast, for one city or up to 10 cities in one call, worldwide. GET ?city=Paris, ?lat=48.85&lon=2.35 or ?q=Berlin;New York;Tokyo. Per place: temperature in C and F, feels-like, humidity, wind, cloud, pressure, rain and UV, plus daily high, low and rain in the local calendar. Data: MET Norway. US$0.001 per call, not per place, in USDC on Base. If no place can be answered, no charge.';
export const PARAM = { type: 'string', description: 'One place or up to 10 separated by ";": a city (15,000 people or more), "City, CC" or "City, Country" ("Portland, ME" and "Austin, Texas" work for US states), or lat,lon' };
const s = (type, description) => ({ type, description });
export const QUERY = {
  city: s('string', 'City name, for example Paris, "Paris, France" or "Austin, Texas"; up to 10 separated by ";". Same as q; location, name and address work too'),
  country: s('string', 'Optional with one city: 2-letter country code'),
  lat: s('number', 'Latitude -90 to 90, with lon, instead of a city; latitude works too'),
  lon: s('number', 'Longitude -180 to 180, with lat; longitude works too'),
};
export default paidGet({
  links: after('weather'), service: 'weather', name: 'Weather forecast by city', amount: '1000', launchPrice: true, description: DESCRIPTION, param: 'q', paramSchema: PARAM,
  tags: ['weather forecast', 'current weather', 'weather by city', 'temperature', 'batch weather'], example: 'Berlin',
  queryProps: QUERY, read: placesFromQuery,
  // Real answer for the saved source file in scripts/weather, cut to one hour and one day; test.mjs compares it.
  exampleOut: {"paid":true,"places_ok":1,"places_failed":0,"results":[{"query":"Berlin","ok":true,"place":{"name":"Berlin","country":"DE","lat":52.5244,"lon":13.4105},"timezone":"Europe/Berlin","forecast_updated_at":"2026-12-29T17:18:22Z","now":{"time":"2026-12-29T18:00:00Z","temp_c":6.7,"temp_f":44.1,"feels_like_c":3.3,"humidity_pct":77.4,"wind_ms":5.2,"wind_from_deg":248.4,"cloud_pct":100,"pressure_hpa":1012.7,"uv_index_clear_sky":0,"precip_mm":0,"precip_hours":1,"condition":"cloudy"},"hourly":[{"time":"2026-12-29T19:00:00Z","temp_c":6.6,"temp_f":43.9,"feels_like_c":3.2,"humidity_pct":77.9,"wind_ms":5.3,"wind_from_deg":245.8,"cloud_pct":100,"pressure_hpa":1012.4,"uv_index_clear_sky":0,"precip_mm":0,"precip_hours":1,"condition":"cloudy"}],"daily":[{"date":"2026-12-30","min_c":5.8,"max_c":9.8,"min_f":42.4,"max_f":49.6,"precip_mm":3,"max_wind_ms":6.1,"partial":false}]}]},
  parse: parsePlaces, run: forecast,
  // ?health=1 answers one place for real, so an outage of the source shows before a buyer meets it.
  ready: async () => { const r = (await forecast(parsePlaces('Berlin').input)).body.results[0]; return { source_ok: r.ok, forecast_updated_at: r.forecast_updated_at || null, days: r.daily?.length || 0, ...(r.error ? { error: r.error } : {}) }; },
});
