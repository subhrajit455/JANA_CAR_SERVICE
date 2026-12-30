export type DiscoveryTripMode = 'One-Way' | 'Round-Trip' | 'Hourly';

export type MapMatchRank = 'exact' | 'partial' | 'corrected' | 'phonetic' | 'nearby_poi';
export type CorrectionType = 'repeat_collapse' | 'fuzzy' | 'phonetic' | 'combined' | null;

export interface MapCoordinates {
  lat: number;
  lng: number;
}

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

export interface RideBookingDraft {
  tripType: DiscoveryTripMode;
  pickupCity: string;
  pickupPincode: string;
  pickupArea: string;
  pickupDistrict: string;
  pickupAddress: string;
  pickupPlaceId?: string;
  pickupCoordinates: MapCoordinates | null;
  destinationCity: string;
  destinationPincode: string;
  destinationArea: string;
  destinationDistrict: string;
  destinationAddress: string;
  destinationPlaceId?: string;
  destinationCoordinates: MapCoordinates | null;
  routeDistanceKm: number | null;
  routeDurationMin: number | null;
  travelDate: string;
  travelTime: string;
  expectedHours: number;
  category?: string;
}
