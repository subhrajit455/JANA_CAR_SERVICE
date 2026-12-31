import { ENV } from '../config/env.js';
import { DriverProfileModel } from '../models/driver-profile.model.js';

export type MapMatchRank = 'exact' | 'partial' | 'corrected' | 'phonetic' | 'nearby_poi';
export type CorrectionType = 'repeat_collapse' | 'fuzzy' | 'phonetic' | 'combined' | null;

export interface MapAutocompleteItem {
  placeId: string;
  title: string;
  category?: string;
  address: string;
  area: string;
  city: string;
  district: string;
  state: string;
  country: string;
  pincode: string;
  lat: number;
  lng: number;
  source: 'configured' | 'geo';
  matchType: MapMatchRank;
}

export interface MapAutocompleteResponse {
  results: MapAutocompleteItem[];
  originalQuery: string;
  correctedQuery: string;
  correctionApplied: boolean;
  correctionType: CorrectionType;
  total: number;
  page: number;
  hasMore: boolean;
}

export interface ReverseGeocodeResult {
  formattedAddress: string;
  locality: string;
  city: string;
  district: string;
  state: string;
  country: string;
  pincode: string;
}

export interface DrivingRouteAlternative {
  distanceKm: number;
  durationMinutes: number;
  geometry: [number, number][];
}

export interface DrivingRouteResult extends DrivingRouteAlternative {
  alternatives: DrivingRouteAlternative[];
}

interface NominatimAddress {
  postcode?: string;
  suburb?: string;
  neighbourhood?: string;
  quarter?: string;
  road?: string;
  city_district?: string;
  city?: string;
  town?: string;
  village?: string;
  county?: string;
  state_district?: string;
  state?: string;
  country?: string;
}

interface NominatimItem {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
  name?: string;
  type?: string;
  class?: string;
  address?: NominatimAddress;
}

interface PhotonFeature {
  properties: {
    osm_id?: number;
    osm_type?: string;
    osm_key?: string;
    osm_value?: string;
    name?: string;
    street?: string;
    district?: string;
    city?: string;
    county?: string;
    state?: string;
    country?: string;
    countrycode?: string;
    postcode?: string;
  };
  geometry: {
    coordinates: [number, number];
  };
}

interface OpenMeteoPlace {
  id: number;
  name: string;
  latitude: number;
  longitude: number;
  admin1?: string;
  admin2?: string;
  admin3?: string;
}

interface IndiaPostOffice {
  Name: string;
  District: string;
  State: string;
  Pincode: string;
  Block?: string;
  Division?: string;
}

interface OverpassElement {
  id: number;
  type: 'node' | 'way' | 'relation';
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string | undefined>;
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const MATCH_RANK_ORDER: Record<MapMatchRank, number> = {
  exact: 0,
  partial: 1,
  corrected: 2,
  phonetic: 3,
  nearby_poi: 4,
};

const AUTOCOMPLETE_TTL_MS = 15 * 60 * 1000;
const OVERPASS_TTL_MS = 30 * 60 * 1000;
const CONFIGURED_TTL_MS = 5 * 60 * 1000;
const REVERSE_TTL_MS = 15 * 60 * 1000;
const NOMINATIM_MIN_GAP_MS = 1050;
const UPSTREAM_TIMEOUT_MS = 5000;
const USER_AGENT = 'JanaCarService/1.0 (maps-pipeline)';

const GENERIC_GEO_DESCRIPTORS = [
  'station',
  'railway',
  'airport',
  'hospital',
  'college',
  'school',
  'market',
  'bazar',
  'bazaar',
  'crossing',
  'nagar',
  'sector',
  'colony',
  'street',
  'bridge',
  'bypass',
  'park',
  'more',
  'bus',
  'stand',
];

const OVERPASS_MIRRORS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];

const autocompleteCache = new Map<string, CacheEntry<Omit<MapAutocompleteResponse, 'page' | 'hasMore'>>>();
const overpassCache = new Map<string, CacheEntry<MapAutocompleteItem[]>>();
const reverseCache = new Map<string, CacheEntry<ReverseGeocodeResult>>();
const areaCoordCache = new Map<string, CacheEntry<{ lat: number; lng: number }>>();
const dynamicVocab = new Set<string>(GENERIC_GEO_DESCRIPTORS);
let configuredCache: CacheEntry<MapAutocompleteItem[]> | null = null;
let lastNominatimCallAt = 0;
let nominatimQueue: Promise<unknown> = Promise.resolve();

function getCached<T>(cache: Map<string, CacheEntry<T>>, key: string): T | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry.value;
}

function setCached<T>(cache: Map<string, CacheEntry<T>>, key: string, value: T, ttlMs: number): void {
  if (cache.size >= 300) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) cache.delete(oldestKey);
  }
  cache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

export function normalizeGeoText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\bmedinipur\b/g, 'midnapore')
    .replace(/\bpurba\b/g, 'east')
    .replace(/\bpaschim\b/g, 'west')
    .replace(/\bbarrackpur\b/g, 'barrackpore')
    .trim();
}

export function collapseRepeatedChars(word: string): string {
  return word.replace(/([a-z])\1+/gi, '$1');
}

export function phoneticKey(word: string): string {
  const clean = normalizeGeoText(word).replace(/[^a-z0-9]/g, '');
  if (!clean) return '';
  return clean
    .replace(/ph/g, 'f')
    .replace(/bh/g, 'b')
    .replace(/gh/g, 'g')
    .replace(/dh/g, 'd')
    .replace(/th/g, 't')
    .replace(/kh/g, 'k')
    .replace(/sh|chh/g, 's')
    .replace(/oo|ou/g, 'u')
    .replace(/ee|ea/g, 'i')
    .replace(/aa/g, 'a')
    .replace(/[cq]/g, 'k')
    .replace(/w/g, 'v')
    .replace(/z/g, 'j')
    .replace(/([a-z])\1+/g, '$1')
    .replace(/(?!^)[aeiou]/g, '');
}

export function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = i - 1;
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j] ?? 0;
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min((dp[j] ?? 0) + 1, (dp[j - 1] ?? 0) + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[n] ?? m;
}

function registerVocabFromText(text?: string): void {
  if (!text) return;
  const words = normalizeGeoText(text)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3);
  for (const w of words) {
    if (dynamicVocab.size < 1500) {
      dynamicVocab.add(w);
    }
  }
}

export function correctQuerySpelling(
  rawQuery: string,
  extraVocab: string[] = [],
): { correctedQuery: string; correctionType: CorrectionType; changed: boolean } {
  const tokens = rawQuery.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) {
    return { correctedQuery: rawQuery.trim(), correctionType: null, changed: false };
  }

  const vocabList = Array.from(
    new Set([
      ...dynamicVocab,
      ...extraVocab.flatMap((v) =>
        normalizeGeoText(v)
          .split(/[^a-z0-9]+/)
          .filter((w) => w.length >= 3),
      ),
    ]),
  );

  let usedRepeat = false;
  let usedFuzzy = false;
  let usedPhonetic = false;

  const correctedTokens = tokens.map((token) => {
    if (/^\d+$/.test(token) || token.length < 3) return token;
    const norm = normalizeGeoText(token);
    if (vocabList.includes(norm)) return token;

    const collapsed = collapseRepeatedChars(norm);
    const repeatChanged = collapsed !== norm;
    if (repeatChanged && vocabList.includes(collapsed)) {
      usedRepeat = true;
      return collapsed;
    }

    const findBestFuzzy = (input: string): string | null => {
      const maxDist = input.length >= 7 ? 2 : 1;
      let best: string | null = null;
      let bestDist = Infinity;
      for (const candidate of vocabList) {
        if (Math.abs(candidate.length - input.length) > 2) continue;
        const d = levenshteinDistance(input, candidate);
        if (d <= maxDist && d < bestDist) {
          bestDist = d;
          best = candidate;
        }
      }
      return best;
    };

    const fuzzyDirect = findBestFuzzy(norm);
    if (fuzzyDirect) {
      usedFuzzy = true;
      return fuzzyDirect;
    }

    if (repeatChanged) {
      const fuzzyCollapsed = findBestFuzzy(collapsed);
      if (fuzzyCollapsed) {
        usedRepeat = true;
        usedFuzzy = true;
        return fuzzyCollapsed;
      }
    }

    const tokenPhonetic = phoneticKey(norm);
    if (tokenPhonetic.length >= 3) {
      const phoneticHit = vocabList.find((candidate) => {
        if (Math.abs(candidate.length - norm.length) > 3) return false;
        return phoneticKey(candidate) === tokenPhonetic;
      });
      if (phoneticHit) {
        usedPhonetic = true;
        return phoneticHit;
      }
    }

    if (/([a-z])\1{2,}/i.test(norm)) {
      usedRepeat = true;
      return collapsed;
    }

    return token;
  });

  const correctedQuery = correctedTokens.join(' ');
  const changed = normalizeGeoText(correctedQuery) !== normalizeGeoText(rawQuery);
  if (!changed) {
    return { correctedQuery: rawQuery.trim(), correctionType: null, changed: false };
  }

  let correctionType: CorrectionType = null;
  const activeModes = [usedRepeat, usedFuzzy, usedPhonetic].filter(Boolean).length;
  if (activeModes > 1) correctionType = 'combined';
  else if (usedRepeat) correctionType = 'repeat_collapse';
  else if (usedFuzzy) correctionType = 'fuzzy';
  else if (usedPhonetic) correctionType = 'phonetic';

  return { correctedQuery, correctionType, changed };
}

function deduplicateAddressParts(parts: Array<string | undefined>): string {
  const seen = new Set<string>();
  const clean: string[] = [];
  for (const part of parts) {
    const trimmed = part?.trim();
    if (!trimmed) continue;
    const key = normalizeGeoText(trimmed);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    clean.push(trimmed);
  }
  return clean.join(', ');
}

function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * (2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h)));
}

async function fetchJsonWithTimeout<T>(
  url: string,
  init?: RequestInit,
  timeoutMs = UPSTREAM_TIMEOUT_MS,
): Promise<T | null> {
  try {
    const res = await fetch(url, {
      ...init,
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        Accept: 'application/json',
        'User-Agent': USER_AGENT,
        ...init?.headers,
      },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

async function scheduleNominatim<T>(task: () => Promise<T>): Promise<T> {
  const run = nominatimQueue.then(async () => {
    const waitMs = Math.max(0, NOMINATIM_MIN_GAP_MS - (Date.now() - lastNominatimCallAt));
    if (waitMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
    lastNominatimCallAt = Date.now();
    return task();
  });
  nominatimQueue = run.catch(() => undefined);
  return run;
}

async function getConfiguredServiceLocations(): Promise<MapAutocompleteItem[]> {
  if (configuredCache && Date.now() < configuredCache.expiresAt) {
    return configuredCache.value;
  }

  const items: MapAutocompleteItem[] = [];
  const defaultCityLat = ENV.DEFAULT_CITY_LAT;
  const defaultCityLng = ENV.DEFAULT_CITY_LNG;
  const defaultCity = ENV.DEFAULT_CITY;

  items.push({
    placeId: `configured-hub-${normalizeGeoText(defaultCity)}`,
    title: defaultCity,
    category: 'City',
    address: `${defaultCity}, West Bengal, India`,
    area: defaultCity,
    city: defaultCity,
    district: defaultCity,
    state: 'West Bengal',
    country: 'India',
    pincode: '',
    lat: defaultCityLat,
    lng: defaultCityLng,
    source: 'configured',
    matchType: 'exact',
  });
  registerVocabFromText(defaultCity);

  try {
    const drivers = await DriverProfileModel.find({ status: 'approved' })
      .select('address location')
      .limit(100)
      .lean();

    const seenKeys = new Set<string>();
    for (const drv of drivers) {
      const addr = drv.address;
      const coords = drv.location?.coordinates;
      if (!addr || !coords || coords.length < 2) continue;
      const key = `${normalizeGeoText(addr.area)}|${normalizeGeoText(addr.city)}|${addr.pinCode}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);

      registerVocabFromText(`${addr.area} ${addr.city} ${addr.district} ${addr.state}`);
      items.push({
        placeId: `configured-${normalizeGeoText(addr.area).replace(/\s+/g, '-')}-${addr.pinCode}`,
        title: addr.area,
        category: 'Service Area',
        address: deduplicateAddressParts([
          addr.area,
          addr.city,
          addr.district,
          addr.state,
          'India',
          addr.pinCode,
        ]),
        area: addr.area,
        city: addr.city,
        district: addr.district,
        state: addr.state,
        country: 'India',
        pincode: addr.pinCode,
        lat: Number(coords[1].toFixed(6)),
        lng: Number(coords[0].toFixed(6)),
        source: 'configured',
        matchType: 'partial',
      });
    }
  } catch {
    // DB unavailable during standalone unit tests; keep default hub only
  }

  configuredCache = { value: items, expiresAt: Date.now() + CONFIGURED_TTL_MS };
  return items;
}

async function queryNominatimSearch(query: string): Promise<NominatimItem[]> {
  const params = new URLSearchParams({
    format: 'jsonv2',
    addressdetails: '1',
    countrycodes: 'in',
    limit: '8',
    q: query,
  });
  return scheduleNominatim(async () => {
    const data = await fetchJsonWithTimeout<NominatimItem[]>(
      `https://nominatim.openstreetmap.org/search?${params.toString()}`,
      undefined,
      3000,
    );
    return Array.isArray(data) ? data : [];
  });
}

async function queryPhotonSearch(query: string): Promise<PhotonFeature[]> {
  const params = new URLSearchParams({ q: query, limit: '8' });
  const data = await fetchJsonWithTimeout<{ features?: PhotonFeature[] }>(
    `https://photon.komoot.io/api/?${params.toString()}`,
  );
  if (!Array.isArray(data?.features)) return [];
  return data.features.filter(
    (f) => !f.properties.countrycode || f.properties.countrycode.toUpperCase() === 'IN',
  );
}

async function queryOpenMeteoSearch(name: string): Promise<OpenMeteoPlace[]> {
  const clean = name.trim();
  if (clean.length < 2) return [];
  const params = new URLSearchParams({ name: clean, count: '6', countryCode: 'IN' });
  const data = await fetchJsonWithTimeout<{ results?: OpenMeteoPlace[] }>(
    `https://geocoding-api.open-meteo.com/v1/search?${params.toString()}`,
  );
  return Array.isArray(data?.results) ? data.results : [];
}

async function queryIndiaPostByPincode(pinCode: string): Promise<IndiaPostOffice[]> {
  const data = await fetchJsonWithTimeout<
    Array<{ Status: string; PostOffice?: IndiaPostOffice[] | null }>
  >(`https://api.postalpincode.in/pincode/${encodeURIComponent(pinCode)}`);
  const first = Array.isArray(data) ? data[0] : null;
  return first?.Status === 'Success' && Array.isArray(first.PostOffice) ? first.PostOffice : [];
}

async function queryIndiaPostByName(placeName: string): Promise<IndiaPostOffice[]> {
  const clean = placeName.trim();
  if (clean.length < 3) return [];
  const data = await fetchJsonWithTimeout<
    Array<{ Status: string; PostOffice?: IndiaPostOffice[] | null }>
  >(`https://api.postalpincode.in/postoffice/${encodeURIComponent(clean)}`);
  const first = Array.isArray(data) ? data[0] : null;
  return first?.Status === 'Success' && Array.isArray(first.PostOffice) ? first.PostOffice : [];
}

function classifyOsmCategory(cls?: string, type?: string): string | undefined {
  if (!cls && !type) return undefined;
  const key = `${cls ?? ''}:${type ?? ''}`.toLowerCase();
  if (key.includes('school')) return 'School';
  if (key.includes('college') || key.includes('university')) return 'College';
  if (key.includes('hospital') || key.includes('clinic')) return 'Hospital';
  if (key.includes('marketplace') || key.includes('mall') || key.includes('supermarket')) return 'Market';
  if (key.includes('bus_station')) return 'Bus Stand';
  if (key.includes('railway') || key.includes('station')) return 'Railway Station';
  if (key.includes('aerodrome')) return 'Airport';
  if (key.includes('hotel')) return 'Hotel';
  if (key.includes('government')) return 'Government Office';
  if (type === 'city' || type === 'town' || type === 'village' || type === 'suburb') {
    return type.charAt(0).toUpperCase() + type.slice(1);
  }
  return undefined;
}

function classifyOverpassCategory(tags: Record<string, string | undefined>): string {
  if (tags.amenity === 'school') return 'School';
  if (tags.amenity === 'college' || tags.amenity === 'university') return 'College';
  if (tags.amenity === 'hospital' || tags.amenity === 'clinic') return 'Hospital';
  if (tags.amenity === 'marketplace' || tags.shop === 'mall' || tags.shop === 'supermarket') return 'Market';
  if (tags.amenity === 'bus_station') return 'Bus Stand';
  if (tags.railway === 'station' || tags.railway === 'halt') return 'Railway Station';
  if (tags.tourism === 'hotel') return 'Hotel';
  if (tags.office === 'government') return 'Government Office';
  if (tags.aeroway === 'aerodrome') return 'Airport';
  return 'Landmark';
}

async function queryOverpassPois(
  lat: number,
  lng: number,
  cityLabel: string,
  stateLabel: string,
): Promise<MapAutocompleteItem[]> {
  const cacheKey = `${lat.toFixed(2)},${lng.toFixed(2)}`;
  const cached = getCached(overpassCache, cacheKey);
  if (cached) return cached;

  const ql = `[out:json][timeout:6];(node["name"]["amenity"~"^(school|college|university|hospital|marketplace|bus_station)$"](around:3500,${lat},${lng});node["name"]["railway"~"^(station|halt)$"](around:3500,${lat},${lng});node["name"]["tourism"~"^(hotel|attraction)$"](around:3500,${lat},${lng});node["name"]["office"="government"](around:3500,${lat},${lng});node["name"]["shop"~"^(mall|supermarket)$"](around:3500,${lat},${lng}););out body 25;`;

  let elements: OverpassElement[] = [];
  for (const endpoint of OVERPASS_MIRRORS) {
    const res = await fetchJsonWithTimeout<{ elements?: OverpassElement[] }>(
      endpoint,
      {
        method: 'POST',
        body: `data=${encodeURIComponent(ql)}`,
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      },
      4500,
    );
    if (res?.elements && res.elements.length > 0) {
      elements = res.elements;
      break;
    }
  }

  const results: MapAutocompleteItem[] = [];
  for (const el of elements) {
    const tags = el.tags;
    const name = tags?.name?.trim();
    const elLat = el.lat ?? el.center?.lat;
    const elLng = el.lon ?? el.center?.lon;
    if (!name || elLat === undefined || elLng === undefined) continue;

    registerVocabFromText(name);
    const category = classifyOverpassCategory(tags ?? {});
    const area = tags?.['addr:suburb'] || tags?.['addr:street'] || name;
    const city = tags?.['addr:city'] || cityLabel;
    const district = tags?.['addr:district'] || cityLabel;
    const state = tags?.['addr:state'] || stateLabel;
    const pincode = tags?.['addr:postcode'] || '';

    results.push({
      placeId: `overpass-${el.type}-${el.id}`,
      title: name,
      category,
      address: deduplicateAddressParts([area, city, district, state, 'India', pincode]),
      area,
      city,
      district,
      state,
      country: 'India',
      pincode,
      lat: Number(elLat.toFixed(6)),
      lng: Number(elLng.toFixed(6)),
      source: 'geo',
      matchType: 'nearby_poi',
    });
  }

  setCached(overpassCache, cacheKey, results, OVERPASS_TTL_MS);
  return results;
}

async function resolveStrictStateCoords(
  terms: string[],
  expectedState: string,
  expectedDistrict: string,
): Promise<{ lat: number; lng: number } | null> {
  const stateNorm = normalizeGeoText(expectedState);
  for (let i = 0; i < terms.length; i++) {
    const clean = terms[i]?.trim();
    if (!clean || clean.length < 2) continue;
    const requireDistrict = i === 0;
    const cacheKey = `${normalizeGeoText(clean)}|${stateNorm}|${requireDistrict ? normalizeGeoText(expectedDistrict) : 'state'}`;
    const cached = getCached(areaCoordCache, cacheKey);
    if (cached) return cached;

    const meteo = await queryOpenMeteoSearch(clean);
    const stateHits = meteo.filter((m) => m.admin1 && normalizeGeoText(m.admin1) === stateNorm);
    const match = stateHits.find((m) => {
      if (normalizeGeoText(m.name) !== normalizeGeoText(clean)) return false;
      if (!requireDistrict) return true;
      const distNorm = normalizeGeoText(expectedDistrict);
      const a2 = normalizeGeoText(m.admin2 ?? '');
      const a3 = normalizeGeoText(m.admin3 ?? '');
      return a2.includes(distNorm) || distNorm.includes(a2) || a3.includes(distNorm);
    });
    if (match) {
      const coords = {
        lat: Number(match.latitude.toFixed(6)),
        lng: Number(match.longitude.toFixed(6)),
      };
      setCached(areaCoordCache, cacheKey, coords, AUTOCOMPLETE_TTL_MS);
      return coords;
    }

    if (!requireDistrict) {
      const photon = await queryPhotonSearch(`${clean}, ${expectedState}`);
      const pMatch = photon.find(
        (f) => !f.properties.state || normalizeGeoText(f.properties.state) === stateNorm,
      );
      if (pMatch) {
        const coords = {
          lat: Number(pMatch.geometry.coordinates[1].toFixed(6)),
          lng: Number(pMatch.geometry.coordinates[0].toFixed(6)),
        };
        setCached(areaCoordCache, cacheKey, coords, AUTOCOMPLETE_TTL_MS);
        return coords;
      }
    }
  }
  return null;
}

function scoreMatchType(queryText: string, candidateTitle: string, isCorrectionPass: boolean, correctionType: CorrectionType): MapMatchRank {
  if (isCorrectionPass) {
    return correctionType === 'phonetic' ? 'phonetic' : 'corrected';
  }
  const qNorm = normalizeGeoText(queryText);
  const tNorm = normalizeGeoText(candidateTitle);
  if (tNorm === qNorm) return 'exact';
  if (tNorm.includes(qNorm) || qNorm.includes(tNorm)) return 'partial';
  return 'partial';
}

function mapRawGeoResults(
  queryText: string,
  osmItems: NominatimItem[],
  photonFeatures: PhotonFeature[],
  meteoPlaces: OpenMeteoPlace[],
  postalOffices: IndiaPostOffice[],
  isCorrectionPass: boolean,
  correctionType: CorrectionType,
  searchedPin?: string,
): MapAutocompleteItem[] {
  const mapped: MapAutocompleteItem[] = [];

  for (const item of osmItems) {
    const lat = Number(item.lat);
    const lng = Number(item.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const addr = item.address ?? {};
    const title =
      item.name?.trim() ||
      addr.suburb ||
      addr.neighbourhood ||
      addr.town ||
      addr.city ||
      addr.village ||
      item.display_name.split(',')[0]?.trim() ||
      queryText;
    const area = addr.suburb || addr.neighbourhood || addr.road || title;
    const city = addr.city || addr.town || addr.village || addr.county || title;
    const district = addr.state_district || addr.county || city;
    const state = addr.state || '';
    const country = addr.country || 'India';
    const pincode = addr.postcode?.trim() || '';

    registerVocabFromText(`${title} ${area} ${city} ${district}`);
    mapped.push({
      placeId: `osm-${item.place_id}`,
      title,
      category: classifyOsmCategory(item.class, item.type),
      address: deduplicateAddressParts([area, city, district, state, country, pincode]),
      area,
      city,
      district,
      state,
      country,
      pincode,
      lat: Number(lat.toFixed(6)),
      lng: Number(lng.toFixed(6)),
      source: 'geo',
      matchType: scoreMatchType(queryText, title, isCorrectionPass, correctionType),
    });
  }

  for (const feature of photonFeatures) {
    const [lng, lat] = feature.geometry?.coordinates ?? [];
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const props = feature.properties;
    const isBarePin = /^\d{6}$/.test(props.name?.trim() || '');
    const pincode = props.postcode?.trim() || (isBarePin ? props.name?.trim() : '') || '';
    if (searchedPin && pincode && pincode !== searchedPin) continue;
    if (searchedPin && isBarePin && props.name?.trim() !== searchedPin) continue;

    const title =
      (!isBarePin ? props.name?.trim() : undefined) ||
      props.district ||
      props.city ||
      props.county ||
      props.state ||
      queryText;
    const area = props.district || props.street || title;
    const city = props.city || props.county || title;
    const district = props.county || city;
    const state = props.state || '';
    const country = props.country || 'India';

    registerVocabFromText(`${title} ${area} ${city} ${district}`);
    mapped.push({
      placeId: `photon-${props.osm_type ?? 'n'}-${props.osm_id ?? `${lat}-${lng}`}`,
      title,
      category: classifyOsmCategory(props.osm_key, props.osm_value),
      address: deduplicateAddressParts([area, city, district, state, country, pincode]),
      area,
      city,
      district,
      state,
      country,
      pincode,
      lat: Number(lat.toFixed(6)),
      lng: Number(lng.toFixed(6)),
      source: 'geo',
      matchType: scoreMatchType(queryText, title, isCorrectionPass, correctionType),
    });
  }

  for (const meteo of meteoPlaces) {
    const title = meteo.name;
    const city = meteo.admin3 || meteo.admin2 || title;
    const district = meteo.admin2 || city;
    const state = meteo.admin1 || '';
    registerVocabFromText(`${title} ${city} ${district}`);
    mapped.push({
      placeId: `meteo-${meteo.id}`,
      title,
      category: 'Town',
      address: deduplicateAddressParts([title, city, district, state, 'India']),
      area: title,
      city,
      district,
      state,
      country: 'India',
      pincode: '',
      lat: Number(meteo.latitude.toFixed(6)),
      lng: Number(meteo.longitude.toFixed(6)),
      source: 'geo',
      matchType: scoreMatchType(queryText, title, isCorrectionPass, correctionType),
    });
  }

  // Enrich missing PIN codes from same-state & same-district India Post hits
  for (const item of mapped) {
    if (item.pincode || postalOffices.length === 0) continue;
    const hay = normalizeGeoText(`${item.title} ${item.address}`);
    const poMatch = postalOffices.find(
      (po) =>
        hay.includes(normalizeGeoText(po.Name)) &&
        hay.includes(normalizeGeoText(po.State)) &&
        hay.includes(normalizeGeoText(po.District)),
    );
    if (poMatch) {
      item.pincode = poMatch.Pincode;
      item.address = deduplicateAddressParts([item.address, poMatch.Pincode]);
    }
  }

  return mapped;
}

export async function autocompleteLocations(params: {
  text: string;
  role?: 'pickup' | 'destination';
  page?: number;
  limit?: number;
  exact?: boolean;
}): Promise<MapAutocompleteResponse> {
  const originalQuery = params.text.trim();
  const page = params.page ?? 1;
  const limit = params.limit ?? 20;
  const exactOnly = Boolean(params.exact);

  const cacheKey = `${originalQuery.toLowerCase()}|${params.role ?? 'pickup'}|${exactOnly ? 'exact' : 'auto'}`;
  const cached = getCached(autocompleteCache, cacheKey);
  if (cached) {
    const start = (page - 1) * limit;
    const slice = cached.results.slice(start, start + limit);
    return {
      ...cached,
      results: slice,
      page,
      hasMore: start + limit < cached.total,
    };
  }

  const configured = await getConfiguredServiceLocations();
  const pinMatch = originalQuery.match(/\b(\d{6})\b/);
  const searchedPin = pinMatch?.[1];

  const runSearchPipeline = async (
    queryStr: string,
    isCorrectionPass: boolean,
    correctionType: CorrectionType,
  ): Promise<MapAutocompleteItem[]> => {
    const qNorm = normalizeGeoText(queryStr);
    const localMatches: MapAutocompleteItem[] = [];
    for (const loc of configured) {
      const hay = normalizeGeoText(`${loc.title} ${loc.address} ${loc.pincode}`);
      if (hay.includes(qNorm) || (searchedPin && loc.pincode === searchedPin)) {
        localMatches.push({
          ...loc,
          matchType:
            normalizeGeoText(loc.title) === qNorm || loc.pincode === queryStr
              ? 'exact'
              : isCorrectionPass
                ? 'corrected'
                : 'partial',
        });
      }
    }

    if (queryStr.length < 3 && !searchedPin) {
      return localMatches.slice(0, 6);
    }

    const qPinMatch = queryStr.match(/\b(\d{6})\b/);
    const activePin = qPinMatch?.[1];
    const cleanText = activePin
      ? queryStr.replace(activePin, '').replace(/[,()[\]+-]+/g, ' ').trim()
      : queryStr;
    const firstWord = cleanText.split(/\s+/)[0] || '';

    const [osmItems, photonItems, meteoItems, postalOffices] = await Promise.all([
      queryNominatimSearch(queryStr),
      queryPhotonSearch(queryStr),
      !activePin && firstWord.length >= 2 ? queryOpenMeteoSearch(cleanText) : Promise.resolve([]),
      activePin
        ? queryIndiaPostByPincode(activePin)
        : firstWord.length >= 3
          ? queryIndiaPostByName(firstWord)
          : Promise.resolve([]),
    ]);

    for (const po of postalOffices) {
      registerVocabFromText(`${po.Name} ${po.Block ?? ''} ${po.District} ${po.State}`);
    }

    const geoItems = mapRawGeoResults(
      cleanText || queryStr,
      osmItems,
      photonItems,
      meteoItems,
      postalOffices,
      isCorrectionPass,
      correctionType,
      activePin,
    );

    // Resolve India Post area/village records for exact PINs or missing items
    const textTokens = cleanText
      .toLowerCase()
      .split(/[\s,()[\]+-]+/)
      .filter((t) => t.length >= 2);
    const filteredPo =
      textTokens.length > 0
        ? postalOffices.filter((po) => {
            const hay = normalizeGeoText(`${po.Name} ${po.Block ?? ''} ${po.District} ${po.State}`);
            return textTokens.every((t) => hay.includes(t));
          })
        : postalOffices;
    const targetPos = (filteredPo.length > 0 ? filteredPo : postalOffices).slice(0, 10);

    const postalResolved = await Promise.all(
      targetPos.map(async (po): Promise<MapAutocompleteItem | null> => {
        const alreadyInGeo = geoItems.some(
          (g) =>
            normalizeGeoText(g.title) === normalizeGeoText(po.Name) &&
            (g.pincode === po.Pincode || !g.pincode),
        );
        if (alreadyInGeo) return null;

        const cleanBlock = (po.Block ?? '').replace(/\s*[-–]\s*[IVX0-9]+$/i, '').trim();
        const anchor = geoItems.find((g) => normalizeGeoText(g.state) === normalizeGeoText(po.State));
        const coords =
          (await resolveStrictStateCoords(
            [po.Name, cleanBlock, po.Division ?? '', po.District],
            po.State,
            po.District,
          )) ?? (anchor ? { lat: anchor.lat, lng: anchor.lng } : null);

        if (!coords) return null;
        return {
          placeId: `postal-${po.Pincode}-${normalizeGeoText(po.Name).replace(/\s+/g, '-')}`,
          title: po.Name,
          category: 'Area',
          address: deduplicateAddressParts([
            po.Name,
            cleanBlock,
            po.District,
            po.State,
            'India',
            po.Pincode,
          ]),
          area: po.Name,
          city: cleanBlock || po.District,
          district: po.District,
          state: po.State,
          country: 'India',
          pincode: po.Pincode,
          lat: coords.lat,
          lng: coords.lng,
          source: 'geo',
          matchType: scoreMatchType(cleanText || queryStr, po.Name, isCorrectionPass, correctionType),
        };
      }),
    );

    const combined = [...localMatches, ...geoItems];
    for (const poItem of postalResolved) {
      if (poItem) combined.push(poItem);
    }

    // Spatial Overpass POI enrichment around top anchor
    const anchorItem = combined.find((item) => item.lat && item.lng);
    if (anchorItem && !activePin && queryStr.length >= 3) {
      const pois = await queryOverpassPois(
        anchorItem.lat,
        anchorItem.lng,
        anchorItem.city,
        anchorItem.state,
      );
      const queryPoiTokens = normalizeGeoText(queryStr)
        .split(/\s+/)
        .filter((t) => t.length >= 3);
      for (const poi of pois) {
        const poiHay = normalizeGeoText(`${poi.title} ${poi.category ?? ''}`);
        const matchesPoi =
          queryPoiTokens.some((t) => poiHay.includes(t)) ||
          poiHay.includes(normalizeGeoText(anchorItem.city));
        if (matchesPoi) {
          combined.push(poi);
        }
      }
    }

    return combined;
  };

  let rawResults = await runSearchPipeline(originalQuery, false, null);
  let correctedQuery = originalQuery;
  let correctionApplied = false;
  let correctionType: CorrectionType = null;

  if (!exactOnly && originalQuery.length >= 3 && !searchedPin) {
    const attempt = correctQuerySpelling(originalQuery, [
      ...rawResults.map((r) => `${r.title} ${r.city} ${r.area}`),
    ]);
    if (attempt.changed && (rawResults.length === 0 || attempt.correctionType === 'repeat_collapse')) {
      const correctedResults = await runSearchPipeline(
        attempt.correctedQuery,
        true,
        attempt.correctionType,
      );
      if (correctedResults.length > 0) {
        rawResults = [...rawResults, ...correctedResults];
        correctedQuery = attempt.correctedQuery;
        correctionApplied = true;
        correctionType = attempt.correctionType;
      }
    }
  }

  // Deduplicate by placeId or coordinate proximity + rank strictly
  rawResults.sort((a, b) => {
    const rankDiff = MATCH_RANK_ORDER[a.matchType] - MATCH_RANK_ORDER[b.matchType];
    if (rankDiff !== 0) return rankDiff;
    if (a.source !== b.source) return a.source === 'configured' ? -1 : 1;
    const wbNorm = normalizeGeoText(ENV.DEFAULT_CITY) === 'kolkata' ? 'west bengal' : '';
    if (wbNorm) {
      const aWb = normalizeGeoText(a.state).includes(wbNorm) ? 1 : 0;
      const bWb = normalizeGeoText(b.state).includes(wbNorm) ? 1 : 0;
      if (aWb !== bWb) return bWb - aWb;
    }
    return 0;
  });

  const deduped: MapAutocompleteItem[] = [];
  const seenIds = new Set<string>();
  for (const item of rawResults) {
    if (seenIds.has(item.placeId)) continue;
    const nearDuplicate = deduped.some(
      (prev) =>
        normalizeGeoText(prev.title) === normalizeGeoText(item.title) &&
        haversineKm(prev, item) < 0.25,
    );
    if (nearDuplicate) continue;
    seenIds.add(item.placeId);
    deduped.push(item);
  }

  const basePayload = {
    results: deduped,
    originalQuery,
    correctedQuery,
    correctionApplied,
    correctionType,
    total: deduped.length,
  };
  setCached(autocompleteCache, cacheKey, basePayload, AUTOCOMPLETE_TTL_MS);

  const start = (page - 1) * limit;
  return {
    ...basePayload,
    results: deduped.slice(start, start + limit),
    page,
    hasMore: start + limit < deduped.length,
  };
}

export async function reverseGeocode(lat: number, lng: number): Promise<ReverseGeocodeResult> {
  const key = `${lat.toFixed(5)},${lng.toFixed(5)}`;
  const cached = getCached(reverseCache, key);
  if (cached) return cached;

  const nominatimParams = new URLSearchParams({
    format: 'jsonv2',
    addressdetails: '1',
    lat: String(lat),
    lon: String(lng),
  });

  const [nominatim, photon, bdc] = await Promise.all([
    scheduleNominatim(() =>
      fetchJsonWithTimeout<{ display_name?: string; address?: NominatimAddress }>(
        `https://nominatim.openstreetmap.org/reverse?${nominatimParams.toString()}`,
        undefined,
        3000,
      ),
    ),
    fetchJsonWithTimeout<{ features?: PhotonFeature[] }>(
      `https://photon.komoot.io/reverse?lat=${lat}&lon=${lng}`,
    ),
    fetchJsonWithTimeout<{
      locality?: string;
      city?: string;
      principalSubdivision?: string;
      countryName?: string;
      postcode?: string;
    }>(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lng}&localityLanguage=en`,
    ),
  ]);

  if (nominatim?.address) {
    const a = nominatim.address;
    const locality = a.suburb || a.neighbourhood || a.road || a.village || a.town || '';
    const city = a.city || a.town || a.village || a.county || '';
    const district = a.state_district || a.county || city;
    const state = a.state || '';
    const country = a.country || 'India';
    const pincode = a.postcode?.trim() || '';
    const formattedAddress =
      deduplicateAddressParts([locality, city, district, state, country, pincode]) ||
      nominatim.display_name ||
      `Pinned (${lat.toFixed(4)}, ${lng.toFixed(4)})`;

    const result: ReverseGeocodeResult = {
      formattedAddress,
      locality: locality || city,
      city: city || locality,
      district,
      state,
      country,
      pincode,
    };
    setCached(reverseCache, key, result, REVERSE_TTL_MS);
    return result;
  }

  const pFeature = photon?.features?.[0]?.properties;
  if (pFeature) {
    const locality = pFeature.name || pFeature.street || pFeature.district || '';
    const city = pFeature.city || pFeature.county || locality;
    const district = pFeature.county || city;
    const state = pFeature.state || '';
    const country = pFeature.country || 'India';
    const pincode = pFeature.postcode?.trim() || '';
    const formattedAddress = deduplicateAddressParts([
      locality,
      city,
      district,
      state,
      country,
      pincode,
    ]);
    if (formattedAddress) {
      const result: ReverseGeocodeResult = {
        formattedAddress,
        locality,
        city,
        district,
        state,
        country,
        pincode,
      };
      setCached(reverseCache, key, result, REVERSE_TTL_MS);
      return result;
    }
  }

  if (bdc?.locality || bdc?.city) {
    const locality = bdc.locality || bdc.city || '';
    const city = bdc.city || locality;
    const state = bdc.principalSubdivision || '';
    const country = bdc.countryName || 'India';
    const pincode = bdc.postcode?.trim() || '';
    const formattedAddress = deduplicateAddressParts([locality, city, state, country, pincode]);
    const result: ReverseGeocodeResult = {
      formattedAddress,
      locality,
      city,
      district: city,
      state,
      country,
      pincode,
    };
    setCached(reverseCache, key, result, REVERSE_TTL_MS);
    return result;
  }

  return {
    formattedAddress: `Pinned (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
    locality: '',
    city: '',
    district: '',
    state: '',
    country: 'India',
    pincode: '',
  };
}

export async function calculateDrivingRoute(
  pickup: { lat: number; lng: number },
  destination: { lat: number; lng: number },
): Promise<DrivingRouteResult | null> {
  const url = `https://router.project-osrm.org/route/v1/driving/${pickup.lng},${pickup.lat};${destination.lng},${destination.lat}?overview=full&geometries=geojson&alternatives=true`;
  const data = await fetchJsonWithTimeout<{
    code?: string;
    routes?: Array<{
      distance: number;
      duration: number;
      geometry?: { coordinates: [number, number][] };
    }>;
  }>(url);

  if (data?.code === 'Ok' && data.routes && data.routes.length > 0) {
    const mapped: DrivingRouteAlternative[] = data.routes.map((r) => ({
      distanceKm: Number((r.distance / 1000).toFixed(1)),
      durationMinutes: Math.max(1, Math.round(r.duration / 60)),
      geometry:
        r.geometry?.coordinates?.map(([lng, lat]): [number, number] => [lat, lng]) ?? [
          [pickup.lat, pickup.lng],
          [destination.lat, destination.lng],
        ],
    }));
    const [primary, ...alternatives] = mapped;
    if (!primary) return null;
    return {
      ...primary,
      alternatives,
    };
  }

  return null;
}

export async function resolveRouteDistanceKm(
  pickup: { lat: number; lng: number },
  destination: { lat: number; lng: number },
): Promise<number> {
  const straightApprox = (() => {
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const dLat = toRad(destination.lat - pickup.lat);
    const dLng = toRad(destination.lng - pickup.lng);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(pickup.lat)) *
        Math.cos(toRad(destination.lat)) *
        Math.sin(dLng / 2) ** 2;
    const straight = 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return straight <= 0.05 ? 0 : Number((straight * 1.25).toFixed(1));
  })();

  if (process.env.NODE_ENV === 'test') {
    return straightApprox;
  }

  try {
    const route = await Promise.race([
      calculateDrivingRoute(pickup, destination),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500)),
    ]);
    if (route && Number.isFinite(route.distanceKm)) {
      return route.distanceKm;
    }
  } catch {
    // Fallback cleanly to road-adjusted straight-line estimate
  }

  return straightApprox;
}
