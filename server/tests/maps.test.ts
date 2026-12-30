import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import {
  collapseRepeatedChars,
  correctQuerySpelling,
  levenshteinDistance,
  phoneticKey,
} from '../src/services/map.service.js';

describe('Maps Pipeline & API Endpoints', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('corrects repeated characters, fuzzy typos, and phonetic variants without hardcoding place names', () => {
    expect(collapseRepeatedChars('kolkkatta')).toBe('kolkata');
    expect(levenshteinDistance('kolkata', 'kolkatta')).toBe(1);
    expect(phoneticKey('kalighat')).toBe(phoneticKey('kaligat'));

    const repeatAttempt = correctQuerySpelling('kolkkatta', ['Kolkata']);
    expect(repeatAttempt.changed).toBe(true);
    expect(repeatAttempt.correctedQuery).toBe('kolkata');
    expect(repeatAttempt.correctionType).toBe('repeat_collapse');

    const fuzzyAttempt = correctQuerySpelling('ballygunj', ['Ballygunge']);
    expect(fuzzyAttempt.changed).toBe(true);
    expect(fuzzyAttempt.correctedQuery).toBe('ballygunge');
    expect(fuzzyAttempt.correctionType).toBe('fuzzy');

    const phoneticAttempt = correctQuerySpelling('kaligat', ['Kalighat']);
    expect(phoneticAttempt.changed).toBe(true);
    expect(phoneticAttempt.correctedQuery).toBe('kalighat');
    expect(['fuzzy', 'phonetic']).toContain(phoneticAttempt.correctionType);
  });

  it('validates and executes /api/maps/autocomplete with typo fallback and exact=1 bypass', async () => {
    globalThis.fetch = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('nominatim.openstreetmap.org/search')) {
        const u = new URL(url);
        const q = u.searchParams.get('q') ?? '';
        if (q.toLowerCase() === 'kolkata') {
          return new Response(
            JSON.stringify([
              {
                place_id: 101,
                display_name: 'Kolkata, West Bengal, India',
                lat: '22.5726',
                lon: '88.3639',
                name: 'Kolkata',
                type: 'city',
                class: 'place',
                address: {
                  city: 'Kolkata',
                  state: 'West Bengal',
                  country: 'India',
                  postcode: '700001',
                },
              },
            ]),
            { status: 200 },
          );
        }
        return new Response(JSON.stringify([]), { status: 200 });
      }
      if (url.includes('overpass')) {
        return new Response(JSON.stringify({ elements: [] }), { status: 200 });
      }
      return new Response(JSON.stringify([]), { status: 200 });
    }) as typeof fetch;

    const app = createApp();

    const invalidRes = await request(app).get('/api/maps/autocomplete').query({ text: '' });
    expect(invalidRes.status).toBe(400);

    const correctedRes = await request(app)
      .get('/api/maps/autocomplete')
      .query({ text: 'kolkkatta', role: 'pickup', page: 1, limit: 10 });
    expect(correctedRes.status).toBe(200);
    expect(correctedRes.body.success).toBe(true);
    expect(correctedRes.body.data.correctionApplied).toBe(true);
    expect(correctedRes.body.data.correctedQuery).toBe('kolkata');
    expect(correctedRes.body.data.results.length).toBeGreaterThan(0);

    const exactRes = await request(app)
      .get('/api/maps/autocomplete')
      .query({ text: 'kolkkatta', exact: '1' });
    expect(exactRes.status).toBe(200);
    expect(exactRes.body.data.correctionApplied).toBe(false);
  });

  it('validates and serves /api/maps/reverse-geocode and POST /api/maps/route', async () => {
    globalThis.fetch = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('nominatim.openstreetmap.org/reverse')) {
        return new Response(
          JSON.stringify({
            display_name: 'Park Street, Kolkata, West Bengal, 700016, India',
            address: {
              suburb: 'Park Street',
              city: 'Kolkata',
              state_district: 'Kolkata',
              state: 'West Bengal',
              country: 'India',
              postcode: '700016',
            },
          }),
          { status: 200 },
        );
      }
      if (url.includes('router.project-osrm.org/route')) {
        return new Response(
          JSON.stringify({
            code: 'Ok',
            routes: [
              {
                distance: 10400,
                duration: 1440,
                geometry: {
                  coordinates: [
                    [88.352, 22.555],
                    [88.434, 22.579],
                  ],
                },
              },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({}), { status: 200 });
    }) as typeof fetch;

    const app = createApp();

    const revRes = await request(app)
      .get('/api/maps/reverse-geocode')
      .query({ lat: 22.555, lng: 88.352 });
    expect(revRes.status).toBe(200);
    expect(revRes.body.data.pincode).toBe('700016');
    expect(revRes.body.data.city).toBe('Kolkata');

    const routeRes = await request(app)
      .post('/api/maps/route')
      .send({
        pickup: { lat: 22.555, lng: 88.352 },
        destination: { lat: 22.579, lng: 88.434 },
      });
    expect(routeRes.status).toBe(200);
    expect(routeRes.body.data.distanceKm).toBe(10.4);
    expect(routeRes.body.data.durationMinutes).toBe(24);
    expect(routeRes.body.data.geometry).toHaveLength(2);
  });
});
