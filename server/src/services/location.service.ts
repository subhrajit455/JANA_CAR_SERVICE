export interface DynamicPlaceSuggestion {
  id: string;
  label: string;
  subtitle: string;
  address: string;
  pinCode?: string;
  lat: number;
  lng: number;
  source: 'osm' | 'postal';
}

interface NominatimAddress {
  postcode?: string;
  suburb?: string;
  neighbourhood?: string;
  city_district?: string;
  city?: string;
  town?: string;
  village?: string;
  county?: string;
  state_district?: string;
  state?: string;
}

interface NominatimItem {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
  name?: string;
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

interface PhotonResponse {
  features?: PhotonFeature[];
}

interface OpenMeteoPlace {
  id: number;
  name: string;
  latitude: number;
  longitude: number;
  country_code?: string;
  admin1?: string;
  admin2?: string;
  admin3?: string;
}

interface OpenMeteoResponse {
  results?: OpenMeteoPlace[];
}

interface IndiaPostOffice {
  Name: string;
  District: string;
  State: string;
  Pincode: string;
  Block?: string;
  Division?: string;
}

interface IndiaPostResponseItem {
  Status: string;
  PostOffice?: IndiaPostOffice[] | null;
}

interface BigDataCloudReverseResponse {
  locality?: string;
  city?: string;
  principalSubdivision?: string;
  postcode?: string;
  countryCode?: string;
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const CACHE_TTL_MS = 15 * 60 * 1000;
const MAX_CACHE_ENTRIES = 250;
const UPSTREAM_TIMEOUT_MS = 6000;
const NOMINATIM_TIMEOUT_MS = 2500;
const USER_AGENT = 'JanaCarService/1.0 (location-search)';

const searchCache = new Map<string, CacheEntry<DynamicPlaceSuggestion[]>>();
const reverseCache = new Map<string, CacheEntry<{ address: string; pinCode?: string }>>();
const areaCoordCache = new Map<string, CacheEntry<{ lat: number; lng: number }>>();

function getCached<T>(cache: Map<string, CacheEntry<T>>, key: string): T | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry.value;
}

function setCached<T>(cache: Map<string, CacheEntry<T>>, key: string, value: T): void {
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) {
      cache.delete(oldestKey);
    }
  }
  cache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
}

function normalizeText(value: string): string {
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

function cleanAdminName(value?: string): string {
  if (!value) return '';
  return value
    .replace(/\s*[-–]\s*[IVX0-9]+$/i, '')
    .replace(/\b(Block|Subdivision|Division|District|S\.O|B\.O|H\.O)\b/gi, '')
    .trim();
}

function districtsCompatible(a?: string, b?: string): boolean {
  if (!a || !b) return false;
  const na = normalizeText(a);
  const nb = normalizeText(b);
  if (na === nb || na.includes(nb) || nb.includes(na)) return true;
  const coreA = na.replace(/\b(east|west|north|south|24)\b/g, '').trim();
  const coreB = nb.replace(/\b(east|west|north|south|24)\b/g, '').trim();
  return Boolean(coreA && coreB && (coreA.includes(coreB) || coreB.includes(coreA)));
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

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = UPSTREAM_TIMEOUT_MS): Promise<T | null> {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        Accept: 'application/json',
        'User-Agent': USER_AGENT,
      },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

async function queryNominatimSearch(params: URLSearchParams): Promise<NominatimItem[]> {
  const data = await fetchJsonWithTimeout<NominatimItem[]>(
    `https://nominatim.openstreetmap.org/search?${params.toString()}`,
    NOMINATIM_TIMEOUT_MS,
  );
  return Array.isArray(data) ? data : [];
}

async function queryPhotonSearch(query: string, limit = 6): Promise<PhotonFeature[]> {
  const params = new URLSearchParams({ q: query, limit: String(limit) });
  const data = await fetchJsonWithTimeout<PhotonResponse>(
    `https://photon.komoot.io/api/?${params.toString()}`,
  );
  if (!Array.isArray(data?.features)) return [];
  return data.features.filter(
    (f) => !f.properties.countrycode || f.properties.countrycode.toUpperCase() === 'IN',
  );
}

async function queryOpenMeteoSearch(name: string, count = 6): Promise<OpenMeteoPlace[]> {
  const clean = name.trim();
  if (clean.length < 2) return [];
  const params = new URLSearchParams({
    name: clean,
    count: String(count),
    countryCode: 'IN',
  });
  const data = await fetchJsonWithTimeout<OpenMeteoResponse>(
    `https://geocoding-api.open-meteo.com/v1/search?${params.toString()}`,
  );
  return Array.isArray(data?.results) ? data.results : [];
}

async function queryIndiaPostByPincode(pinCode: string): Promise<IndiaPostOffice[]> {
  const data = await fetchJsonWithTimeout<IndiaPostResponseItem[]>(
    `https://api.postalpincode.in/pincode/${encodeURIComponent(pinCode)}`,
  );
  const first = Array.isArray(data) ? data[0] : null;
  return first?.Status === 'Success' && Array.isArray(first.PostOffice) ? first.PostOffice : [];
}

async function queryIndiaPostByName(nameQuery: string): Promise<IndiaPostOffice[]> {
  const clean = nameQuery.trim();
  if (clean.length < 3) return [];
  const data = await fetchJsonWithTimeout<IndiaPostResponseItem[]>(
    `https://api.postalpincode.in/postoffice/${encodeURIComponent(clean)}`,
  );
  const first = Array.isArray(data) ? data[0] : null;
  return first?.Status === 'Success' && Array.isArray(first.PostOffice) ? first.PostOffice : [];
}

function mapNominatimToSuggestion(
  item: NominatimItem,
  fallbackLabel: string,
): DynamicPlaceSuggestion | null {
  const lat = Number(item.lat);
  const lng = Number(item.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

  const parts = item.display_name
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const pinCode = item.address?.postcode?.trim();
  const areaName =
    item.name?.trim() ||
    item.address?.suburb ||
    item.address?.neighbourhood ||
    item.address?.town ||
    item.address?.city ||
    item.address?.village ||
    parts[0] ||
    fallbackLabel;

  const restParts = parts.filter((p) => p !== areaName).slice(0, 3);
  const subtitleBase = restParts.join(', ') || item.display_name;
  const subtitle =
    pinCode && !subtitleBase.includes(pinCode) ? `${subtitleBase} — ${pinCode}` : subtitleBase;

  const shortParts = parts.slice(0, 4);
  const joinedShort = shortParts.join(', ') || item.display_name;
  const address =
    pinCode && !joinedShort.includes(pinCode) ? `${joinedShort} (${pinCode})` : joinedShort;

  return {
    id: `osm-${item.place_id}`,
    label: areaName,
    subtitle,
    address,
    pinCode,
    lat: Number(lat.toFixed(6)),
    lng: Number(lng.toFixed(6)),
    source: 'osm',
  };
}

function mapPhotonToSuggestion(
  feature: PhotonFeature,
  fallbackLabel: string,
): DynamicPlaceSuggestion | null {
  const [lng, lat] = feature.geometry?.coordinates ?? [];
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

  const props = feature.properties;
  const isBarePin = /^\d{6}$/.test(props.name?.trim() || '');
  const pinCode = props.postcode?.trim() || (isBarePin ? props.name?.trim() : undefined);
  const areaName =
    (!isBarePin ? props.name?.trim() : undefined) ||
    props.district ||
    props.city ||
    props.county ||
    props.state ||
    fallbackLabel;

  const locationParts = [props.district, props.city, props.county, props.state]
    .filter((v): v is string => Boolean(v && v.trim() && v !== areaName))
    .filter((v, idx, arr) => arr.indexOf(v) === idx)
    .slice(0, 3);

  const subtitleBase = locationParts.join(', ') || 'India';
  const subtitle =
    pinCode && !subtitleBase.includes(pinCode) ? `${subtitleBase} — ${pinCode}` : subtitleBase;
  const baseAddress = [areaName, ...locationParts].join(', ');
  const address =
    pinCode && !baseAddress.includes(pinCode) ? `${baseAddress} (${pinCode})` : baseAddress;

  return {
    id: `photon-${props.osm_type ?? 'x'}-${props.osm_id ?? `${lat}-${lng}`}`,
    label: areaName,
    subtitle,
    address,
    pinCode,
    lat: Number(lat.toFixed(6)),
    lng: Number(lng.toFixed(6)),
    source: 'osm',
  };
}

function mapOpenMeteoToSuggestion(place: OpenMeteoPlace): DynamicPlaceSuggestion {
  const locationParts = [place.admin3, place.admin2, place.admin1]
    .filter((v): v is string => Boolean(v && v.trim() && normalizeText(v) !== normalizeText(place.name)))
    .filter((v, idx, arr) => arr.indexOf(v) === idx);
  const subtitle = locationParts.join(', ') || 'India';
  const address = [place.name, ...locationParts].join(', ');

  return {
    id: `meteo-${place.id}`,
    label: place.name,
    subtitle,
    address,
    lat: Number(place.latitude.toFixed(6)),
    lng: Number(place.longitude.toFixed(6)),
    source: 'osm',
  };
}

function findMatchingPostalCode(
  item: DynamicPlaceSuggestion,
  postOffices: IndiaPostOffice[],
): string | undefined {
  if (item.pinCode) return item.pinCode;
  if (postOffices.length === 0) return undefined;

  const haystack = normalizeText(`${item.label} ${item.subtitle}`);
  const exactPo = postOffices.find(
    (po) =>
      haystack.includes(normalizeText(po.Name)) &&
      haystack.includes(normalizeText(po.State)) &&
      haystack.includes(normalizeText(po.District)),
  );
  if (exactPo) return exactPo.Pincode;

  const districtPo = postOffices.find(
    (po) =>
      haystack.includes(normalizeText(po.District)) &&
      haystack.includes(normalizeText(po.State)),
  );
  return districtPo?.Pincode;
}

async function resolveStrictPlaceCoords(
  term: string,
  expectedState: string,
  expectedDistrict: string,
  requireDistrictMatch: boolean,
): Promise<{ lat: number; lng: number } | null> {
  const clean = term.trim();
  if (clean.length < 2) return null;

  const stateNorm = normalizeText(expectedState);
  const termNorm = normalizeText(clean);
  const cacheKey = `${termNorm}|${stateNorm}|${requireDistrictMatch ? normalizeText(expectedDistrict) : 'state'}`;
  const cached = getCached(areaCoordCache, cacheKey);
  if (cached) return cached;

  const meteoHits = await queryOpenMeteoSearch(clean, 8);
  const stateHits = meteoHits.filter(
    (m) => m.admin1 && normalizeText(m.admin1) === stateNorm,
  );

  // Strictly match name and state, plus district when resolving a village/sub-post-office
  const exactMatch = stateHits.find((m) => {
    const nameMatch = normalizeText(m.name) === termNorm;
    if (!nameMatch) return false;
    if (!requireDistrictMatch) return true;
    return (
      districtsCompatible(m.admin2, expectedDistrict) ||
      districtsCompatible(m.admin3, expectedDistrict)
    );
  });

  if (exactMatch) {
    const coords = {
      lat: Number(exactMatch.latitude.toFixed(6)),
      lng: Number(exactMatch.longitude.toFixed(6)),
    };
    setCached(areaCoordCache, cacheKey, coords);
    return coords;
  }

  // Try Photon if Open-Meteo missed (for larger blocks/districts)
  if (!requireDistrictMatch) {
    const photonHits = await queryPhotonSearch(`${clean}, ${expectedState}`, 5);
    const photonMatch = photonHits.find((f) => {
      const stateOk =
        !f.properties.state || normalizeText(f.properties.state) === stateNorm;
      const nameOk =
        normalizeText(f.properties.name || '') === termNorm ||
        normalizeText(f.properties.city || '') === termNorm ||
        normalizeText(f.properties.county || '') === termNorm;
      return stateOk && nameOk;
    });
    if (photonMatch) {
      const [lng, lat] = photonMatch.geometry.coordinates;
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        const coords = { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
        setCached(areaCoordCache, cacheKey, coords);
        return coords;
      }
    }
  }

  return null;
}

async function resolvePostOfficeCoordinates(
  po: IndiaPostOffice,
): Promise<{ lat: number; lng: number } | null> {
  const cleanName = cleanAdminName(po.Name);
  const cleanBlock = cleanAdminName(po.Block);
  const cleanDivision = cleanAdminName(po.Division);
  const cleanDistrict = cleanAdminName(po.District);

  // 1. Exact village/town match in the same state + district
  const exactVillage = await resolveStrictPlaceCoords(cleanName, po.State, po.District, true);
  if (exactVillage) return exactVillage;

  // 2. Block / Taluk match in the same state + district (e.g. Pingla, Panskura, Kharagpur, Barasat)
  if (cleanBlock) {
    const blockCoords =
      (await resolveStrictPlaceCoords(cleanBlock, po.State, po.District, true)) ??
      (await resolveStrictPlaceCoords(cleanBlock, po.State, po.District, false));
    if (blockCoords) return blockCoords;
  }

  // 3. Division or District center in the same state (e.g. Midnapore / Medinipur)
  const adminCandidates = [cleanDivision, cleanDistrict, cleanDistrict.replace(/\b(East|West)\b/gi, '').trim()]
    .filter((v, idx, arr) => Boolean(v) && arr.indexOf(v) === idx);

  for (const candidate of adminCandidates) {
    const coords = await resolveStrictPlaceCoords(candidate, po.State, po.District, false);
    if (coords) return coords;
  }

  return null;
}

export async function searchLocations(rawQuery: string): Promise<DynamicPlaceSuggestion[]> {
  const trimmed = rawQuery.trim();
  if (trimmed.length < 2) return [];

  const cacheKey = trimmed.toLowerCase();
  const cached = getCached(searchCache, cacheKey);
  if (cached) return cached;

  const pinMatch = trimmed.match(/\b([1-9]\d{5})\b/);
  const searchedPin = pinMatch?.[1];
  const placeText = searchedPin
    ? trimmed.replace(searchedPin, '').replace(/[,+-]+/g, ' ').trim()
    : trimmed;

  const freeTextParams = new URLSearchParams({
    format: 'jsonv2',
    addressdetails: '1',
    countrycodes: 'in',
    limit: '6',
    q: trimmed,
  });

  const cleanPostOfficeTerm =
    placeText
      .replace(/\b\d+\b/g, '')
      .trim()
      .split(/\s+/)[0] || '';

  const [freeOsmItems, photonFeatures, meteoPlaces, postalOffices] = await Promise.all([
    queryNominatimSearch(freeTextParams),
    queryPhotonSearch(trimmed, 6),
    !searchedPin && cleanPostOfficeTerm.length >= 2
      ? queryOpenMeteoSearch(placeText, 5)
      : Promise.resolve([]),
    searchedPin
      ? queryIndiaPostByPincode(searchedPin)
      : cleanPostOfficeTerm.length >= 3
        ? queryIndiaPostByName(cleanPostOfficeTerm)
        : Promise.resolve([]),
  ]);

  const rawOsmSuggestions: DynamicPlaceSuggestion[] = [];
  const seenOsmIds = new Set<number>();
  for (const item of freeOsmItems) {
    if (seenOsmIds.has(item.place_id)) continue;
    seenOsmIds.add(item.place_id);
    const mapped = mapNominatimToSuggestion(item, trimmed);
    if (mapped) rawOsmSuggestions.push(mapped);
  }

  for (const feature of photonFeatures) {
    const mapped = mapPhotonToSuggestion(feature, trimmed);
    if (!mapped) continue;
    if (searchedPin && mapped.pinCode && mapped.pinCode !== searchedPin) continue;
    if (searchedPin && /^\d{6}$/.test(mapped.label) && mapped.label !== searchedPin) continue;
    rawOsmSuggestions.push(mapped);
  }

  for (const meteo of meteoPlaces) {
    rawOsmSuggestions.push(mapOpenMeteoToSuggestion(meteo));
  }

  const osmSuggestions: DynamicPlaceSuggestion[] = [];
  for (const item of rawOsmSuggestions) {
    const enrichedPin = findMatchingPostalCode(item, postalOffices) ?? item.pinCode;
    if (enrichedPin && !item.pinCode) {
      item.pinCode = enrichedPin;
      if (!item.subtitle.includes(enrichedPin)) {
        item.subtitle = `${item.subtitle} — ${enrichedPin}`;
      }
      if (!item.address.includes(enrichedPin)) {
        item.address = `${item.address} (${enrichedPin})`;
      }
    }
    const duplicate = osmSuggestions.some(
      (existing) =>
        normalizeText(existing.label) === normalizeText(item.label) &&
        haversineKm(existing, item) < 1,
    );
    if (!duplicate) {
      osmSuggestions.push(item);
    }
  }

  const placeTokens = placeText
    .toLowerCase()
    .split(/[\s,()[\]+-]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
  const matchedOffices =
    placeTokens.length > 0
      ? postalOffices.filter((po) => {
          const hay = normalizeText(`${po.Name} ${po.Block ?? ''} ${po.District} ${po.State}`);
          return placeTokens.every((t) => hay.includes(t));
        })
      : postalOffices;

  const topPostalCandidates = (matchedOffices.length > 0 ? matchedOffices : postalOffices).slice(0, 6);

  const postalToResolve = topPostalCandidates.filter((po) => {
    const alreadyCovered = osmSuggestions.some(
      (s) =>
        normalizeText(s.label) === normalizeText(po.Name) &&
        (s.pinCode === po.Pincode || !s.pinCode),
    );
    return !alreadyCovered;
  });

  const postalSuggestions: DynamicPlaceSuggestion[] = [];
  if (postalToResolve.length > 0) {
    // Deduplicate concurrent resolutions sequentially per unique block/district via cache warmup
    const resolvedList = await Promise.all(
      postalToResolve.slice(0, 6).map(async (po): Promise<DynamicPlaceSuggestion | null> => {
        const sameStateOsmAnchor = osmSuggestions.find((s) =>
          normalizeText(s.subtitle).includes(normalizeText(po.State)),
        );
        const coords = (await resolvePostOfficeCoordinates(po)) ?? sameStateOsmAnchor;
        if (!coords) return null;

        const blockPart =
          po.Block && normalizeText(po.Block) !== normalizeText(po.District) ? `${po.Block}, ` : '';
        return {
          id: `postal-${po.Pincode}-${po.Name.toLowerCase().replace(/\s+/g, '-')}`,
          label: po.Name,
          subtitle: `${blockPart}${po.District}, ${po.State} — ${po.Pincode}`,
          address: `${po.Name}, ${blockPart}${po.District}, ${po.State} (${po.Pincode})`,
          pinCode: po.Pincode,
          lat: coords.lat,
          lng: coords.lng,
          source: 'postal',
        };
      }),
    );

    for (const item of resolvedList) {
      if (item) postalSuggestions.push(item);
    }
  }

  const combined: DynamicPlaceSuggestion[] = [...osmSuggestions, ...postalSuggestions];
  const wbNorm = normalizeText('West Bengal');
  const kolkataNorm = normalizeText('Kolkata');
  const queryHasExplicitOtherState =
    placeTokens.length > 0 &&
    !placeTokens.some((t) => wbNorm.includes(t) || kolkataNorm.includes(t)) &&
    postalOffices.length > 0 &&
    !postalOffices.some((po) => normalizeText(po.State) === wbNorm);

  combined.sort((a, b) => {
    const aExactName = placeText && normalizeText(a.label) === normalizeText(placeText) ? 1 : 0;
    const bExactName = placeText && normalizeText(b.label) === normalizeText(placeText) ? 1 : 0;
    if (aExactName !== bExactName) return bExactName - aExactName;

    if (!queryHasExplicitOtherState) {
      const aWb = normalizeText(a.subtitle).includes(wbNorm) ? 1 : 0;
      const bWb = normalizeText(b.subtitle).includes(wbNorm) ? 1 : 0;
      if (aWb !== bWb) return bWb - aWb;
    }

    const aPinMatch = searchedPin && a.pinCode === searchedPin ? 1 : 0;
    const bPinMatch = searchedPin && b.pinCode === searchedPin ? 1 : 0;
    if (aPinMatch !== bPinMatch) return bPinMatch - aPinMatch;

    return 0;
  });

  const deduped: DynamicPlaceSuggestion[] = [];
  for (const entry of combined) {
    const exists = deduped.some(
      (prev) =>
        normalizeText(prev.label) === normalizeText(entry.label) &&
        prev.pinCode === entry.pinCode &&
        haversineKm(prev, entry) < 0.5,
    );
    if (!exists) {
      deduped.push(entry);
    }
  }

  const finalResults = deduped.slice(0, 8);
  setCached(searchCache, cacheKey, finalResults);
  return finalResults;
}

export async function reverseGeocodeLocation(
  lat: number,
  lng: number,
): Promise<{ address: string; pinCode?: string }> {
  const key = `${lat.toFixed(5)},${lng.toFixed(5)}`;
  const cached = getCached(reverseCache, key);
  if (cached) return cached;

  const nominatimParams = new URLSearchParams({
    format: 'jsonv2',
    addressdetails: '1',
    lat: String(lat),
    lon: String(lng),
  });
  const photonParams = new URLSearchParams({
    lat: String(lat),
    lon: String(lng),
  });
  const bdcParams = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lng),
    localityLanguage: 'en',
  });

  const [nominatimData, photonData, bdcData] = await Promise.all([
    fetchJsonWithTimeout<{ display_name?: string; address?: NominatimAddress }>(
      `https://nominatim.openstreetmap.org/reverse?${nominatimParams.toString()}`,
      NOMINATIM_TIMEOUT_MS,
    ),
    fetchJsonWithTimeout<PhotonResponse>(
      `https://photon.komoot.io/reverse?${photonParams.toString()}`,
    ),
    fetchJsonWithTimeout<BigDataCloudReverseResponse>(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?${bdcParams.toString()}`,
    ),
  ]);

  const pinCode = nominatimData?.address?.postcode?.trim();
  if (nominatimData?.display_name) {
    const parts = nominatimData.display_name
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const short = parts.slice(0, 4).join(', ');
    if (short) {
      const address = pinCode && !short.includes(pinCode) ? `${short} (${pinCode})` : short;
      const result = { address, pinCode };
      setCached(reverseCache, key, result);
      return result;
    }
  }

  const photonFeature = photonData?.features?.[0];
  if (photonFeature) {
    const mapped = mapPhotonToSuggestion(photonFeature, 'Pinned Location');
    if (mapped) {
      const result = { address: mapped.address, pinCode: mapped.pinCode };
      setCached(reverseCache, key, result);
      return result;
    }
  }

  if (bdcData?.locality || bdcData?.city) {
    const parts = [bdcData.locality, bdcData.city, bdcData.principalSubdivision]
      .filter((v): v is string => Boolean(v && v.trim()))
      .filter((v, idx, arr) => arr.indexOf(v) === idx);
    const pin = bdcData.postcode?.trim();
    const base = parts.join(', ');
    if (base) {
      const address = pin && !base.includes(pin) ? `${base} (${pin})` : base;
      const result = { address, pinCode: pin };
      setCached(reverseCache, key, result);
      return result;
    }
  }

  return { address: `Pinned (${lat.toFixed(4)}, ${lng.toFixed(4)})` };
}
