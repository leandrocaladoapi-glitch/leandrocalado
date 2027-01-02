// One address per currency pair and per city, each answering one value with no input: /api/exchange-rate/usd-eur,
// /api/weather/tokyo-jp. Same work, source and price per call as the batch endpoint or less. Not a route (Vercel skips api/_*.js).
import { paidGet } from './_sell.js';
import { parsePairs, exchange } from './_web-checks.js';
import { parsePlaces, forecast } from './_weather.js';
import cities from './_cities.js';

export const CURRENCIES = ['EUR', 'USD', 'JPY', 'CZK', 'DKK', 'GBP', 'HUF', 'PLN', 'RON', 'SEK', 'CHF', 'ISK', 'NOK', 'TRY', 'AUD', 'BRL', 'CAD', 'CNY', 'HKD', 'IDR', 'ILS', 'INR', 'KRW', 'MXN', 'MYR', 'NZD', 'PHP', 'SGD', 'THB', 'ZAR'];
const slugOf = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// The biggest cities, one address per place: another name for the same point (Mumbai, Bombay) is not a second address.
const TOP = 300, places = new Map(), points = new Set();
for (const line of cities.split('\n')) {
  const [name, country, , lat, lon] = line.split('|'), at = `${lat},${lon}`, slug = `${slugOf(name)}-${country.toLowerCase()}`;
  if (points.has(at) || places.has(slug) || !/^[a-z]/.test(slug)) continue;
  points.add(at); places.set(slug, { name, country, at });
  if (places.size === TOP) break;
}

const PATHS = {
  'exchange-rate': CURRENCIES.flatMap((a) => CURRENCIES.filter((b) => b !== a).map((b) => `/api/exchange-rate/${a}-${b}`.toLowerCase())),
  weather: [...places.keys()].map((s) => `/api/weather/${s}`),
};
// Addresses to try next, a different handful for each page, so a crawler that follows them reaches the whole list.
const SITE = 'https://leandrocaladoferreira.com', LIST = `${SITE}/.well-known/x402`;
export const after = (family, slug) => {
  const all = PATHS[family], i = all.indexOf(`/api/${family}/${slug}`);
  return { count: all.length, price_usd: family === 'weather' ? '0.001' : '0.005', input: 'none', try: [1, 2, 3, 4, 5].map((n) => SITE + all[(i + n) % all.length]), list: LIST };
};
const pair = (from, to) => paidGet({
  links: after('exchange-rate', `${from}-${to}`.toLowerCase()),
  service: 'exchange-rate', name: `${from} to ${to} rate`, amount: '5000', item: { slug: `${from}-${to}`.toLowerCase(), value: `${from}-${to}` },
  description: `${from} to ${to} exchange rate: the official daily rate, the inverse and its date, as JSON. GET, no input. From the European Central Bank reference rates, free on its site. Not for trading. US$0.005 per call in USDC on Base. Several pairs: /api/exchange-rate takes 20 in one call for US$0.01.`,
  tags: ['exchange-rate', 'currency', 'forex', from.toLowerCase(), to.toLowerCase()],
  exampleOut: { paid: true, date: '2026-12-29', results: [{ from: 'USD', to: 'EUR', ok: true, rate: 0.9379103, inverse: 1.0662 }] }, // a real answer, for the fields
  parse: parsePairs, run: (input) => exchange(input),
});
const city = (slug, { name, country, at }) => paidGet({
  links: after('weather', slug),
  service: 'weather', name: `Weather ${name}`.slice(0, 32), amount: '1000', item: { slug, value: at },
  description: `Weather in ${name}, ${country}: current weather, the next 24 hours and a daily forecast, as JSON. GET, no input. Temperature in C and F, feels-like, humidity, wind, cloud, pressure, rain and UV. Data: MET Norway. US$0.001 per call in USDC on Base. Several cities: /api/weather takes 10 in one call for the same price.`,
  tags: ['weather', 'weather-forecast', 'forecast', 'temperature', slugOf(name).slice(0, 32)],
  exampleOut: { paid: true, places_ok: 1, places_failed: 0, results: [{ query: at, ok: true, now: {}, hourly: [], daily: [] }] },
  parse: parsePlaces, run: forecast,
});

// The handler for one address, or null. Any case works; a code outside the list, or a pair of one currency, is not an address.
export function itemFor(family, slug) {
  const s = String(slug || '').toLowerCase();
  if (family === 'weather') return places.has(s) ? city(s, places.get(s)) : null;
  if (family !== 'exchange-rate') return null;
  const [from, to, more] = s.toUpperCase().split('-');
  return !more && from !== to && CURRENCIES.includes(from) && CURRENCIES.includes(to) ? pair(from, to) : null;
}
export const itemPaths = () => [...PATHS['exchange-rate'], ...PATHS.weather];
