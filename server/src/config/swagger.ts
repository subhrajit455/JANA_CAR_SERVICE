import type { JsonObject } from 'swagger-ui-express';
import {
  BALANCE_PAYMENT_MODES,
  BOOKING_STATUSES,
  DOCUMENT_VERIFICATION_STATUSES,
  DRIVER_DOCUMENT_KEYS,
  DRIVER_STATUSES,
  FUEL_TYPES,
  MARKUP_TYPES,
  PAYMENT_STATUSES,
  PAYMENT_TYPES,
  SETTLEMENT_DIRECTIONS,
  SETTLEMENT_MODES,
  TERMS_AUDIENCES,
  TRANSMISSION_TYPES,
  TRIP_TYPES,
} from '../constants/enums.js';
import { ENV } from './env.js';

type SchemaObject = Record<string, unknown>;
type OperationObject = Record<string, unknown>;

const AUTH_SECURITY = [{ cookieAuth: [] }, { bearerAuth: [] }];

function jsonBody(schema: SchemaObject, required = true): Record<string, unknown> {
  return {
    required,
    content: {
      'application/json': { schema },
    },
  };
}

function multipartBody(
  properties: Record<string, SchemaObject>,
  requiredFields: string[] = [],
): Record<string, unknown> {
  return {
    required: true,
    content: {
      'multipart/form-data': {
        schema: {
          type: 'object',
          ...(requiredFields.length ? { required: requiredFields } : {}),
          properties,
        },
      },
    },
  };
}

function pathParam(name: string, description: string): Record<string, unknown> {
  return {
    name,
    in: 'path',
    required: true,
    description,
    schema: { type: 'string' },
  };
}

function queryParam(
  name: string,
  schema: SchemaObject,
  description: string,
  required = false,
): Record<string, unknown> {
  return {
    name,
    in: 'query',
    required,
    description,
    schema,
  };
}

function op(
  tag: string,
  summary: string,
  options: {
    auth?: boolean;
    parameters?: Record<string, unknown>[];
    requestBody?: Record<string, unknown>;
    successCode?: string;
    description?: string;
    contentType?: string;
  } = {},
): OperationObject {
  const {
    auth = true,
    parameters,
    requestBody,
    successCode = '200',
    description,
    contentType = 'application/json',
  } = options;

  return {
    tags: [tag],
    summary,
    ...(description ? { description } : {}),
    ...(auth ? { security: AUTH_SECURITY } : {}),
    ...(parameters?.length ? { parameters } : {}),
    ...(requestBody ? { requestBody } : {}),
    responses: {
      [successCode]: {
        description: 'Successful response',
        content: {
          [contentType]: {
            schema:
              contentType === 'application/json'
                ? { $ref: '#/components/schemas/ApiEnvelope' }
                : { type: 'string' },
          },
        },
      },
      '400': { $ref: '#/components/responses/ErrorResponse' },
      '401': { $ref: '#/components/responses/ErrorResponse' },
      '403': { $ref: '#/components/responses/ErrorResponse' },
      '404': { $ref: '#/components/responses/ErrorResponse' },
    },
  };
}

/**
 * OpenAPI 3.0 specification for all Jana Car Service API endpoints.
 * Configured with cookie (`jcs_token`) and Bearer JWT auth for interactive Swagger UI testing.
 */
export function buildSwaggerSpec(): JsonObject {
  const paths: Record<string, Record<string, OperationObject>> = {
    '/api/v1/health': {
      get: op('Health', 'API health check', { auth: false }),
    },

    // Auth
    '/api/v1/auth/register/customer': {
      post: op('Auth', 'Register a new customer account', {
        auth: false,
        successCode: '201',
        requestBody: jsonBody({
          type: 'object',
          required: ['name', 'email', 'phone', 'password'],
          properties: {
            name: { type: 'string', example: 'Test Customer' },
            email: { type: 'string', format: 'email', example: 'newcustomer@janacar.demo' },
            phone: { type: 'string', example: '9876543210' },
            password: { type: 'string', minLength: 6, example: 'Customer@123' },
            defaultAddress: { type: 'string', example: 'Park Street, Kolkata' },
            acceptedTerms: { type: 'boolean', example: true },
          },
        }),
      }),
    },
    '/api/v1/auth/register/driver': {
      post: op('Auth', 'Register a new driver account with KYC files', {
        auth: false,
        successCode: '201',
        requestBody: multipartBody(
          {
            photo: { type: 'string', format: 'binary' },
            aadhaarDoc: { type: 'string', format: 'binary' },
            panDoc: { type: 'string', format: 'binary' },
            licenceDoc: { type: 'string', format: 'binary' },
            name: { type: 'string', example: 'Ramesh Das' },
            email: { type: 'string', format: 'email', example: 'newdriver@janacar.demo' },
            phone: { type: 'string', example: '9876543211' },
            password: { type: 'string', minLength: 6, example: 'Driver@123' },
            dob: { type: 'string', format: 'date', example: '1992-05-14' },
            aadhaarNumber: { type: 'string', example: '123456789012' },
            panNumber: { type: 'string', example: 'ABCDE1234F' },
            licenceNumber: { type: 'string', example: 'WB01-2020-123456' },
            licenceExpiry: { type: 'string', format: 'date', example: '2030-12-31' },
            house: { type: 'string', example: '12A' },
            street: { type: 'string', example: 'Park Street' },
            area: { type: 'string', example: 'Park Street' },
            city: { type: 'string', example: 'Kolkata' },
            district: { type: 'string', example: 'Kolkata' },
            state: { type: 'string', example: 'West Bengal' },
            pinCode: { type: 'string', example: '700016' },
            lat: { type: 'number', example: 22.5726 },
            lng: { type: 'number', example: 88.3639 },
            upiId: { type: 'string', example: 'driver@okaxis' },
            singleTripChargeRupees: { type: 'number', example: 500 },
            roundTripChargeRupees: { type: 'number', example: 900 },
            acceptedTerms: { type: 'boolean', example: true },
          },
          [
            'photo',
            'aadhaarDoc',
            'panDoc',
            'licenceDoc',
            'name',
            'email',
            'phone',
            'password',
            'dob',
            'aadhaarNumber',
            'panNumber',
            'licenceNumber',
            'licenceExpiry',
            'house',
            'street',
            'area',
            'city',
            'district',
            'state',
            'pinCode',
            'lat',
            'lng',
            'upiId',
          ],
        ),
      }),
    },
    '/api/v1/auth/login': {
      post: op('Auth', 'Login with email or phone + password (sets jcs_token cookie)', {
        auth: false,
        description:
          'Demo logins after seed: Admin (`admin@janacar.demo` / `Admin@123`), Driver (`driver1@janacar.demo` / `Driver@123`), Customer (`customer1@janacar.demo` / `Customer@123`).',
        requestBody: jsonBody({
          type: 'object',
          required: ['identifier', 'password'],
          properties: {
            identifier: { type: 'string', example: 'admin@janacar.demo' },
            password: { type: 'string', example: 'Admin@123' },
          },
        }),
      }),
    },
    '/api/v1/auth/otp/send': {
      post: op('Auth', 'Send login OTP to Indian 10-digit mobile number', {
        auth: false,
        requestBody: jsonBody({
          type: 'object',
          required: ['phone'],
          properties: {
            phone: { type: 'string', example: '9700000201' },
          },
        }),
      }),
    },
    '/api/v1/auth/otp/verify': {
      post: op('Auth', 'Verify login OTP and set session cookie', {
        auth: false,
        requestBody: jsonBody({
          type: 'object',
          required: ['phone', 'otp'],
          properties: {
            phone: { type: 'string', example: '9700000201' },
            otp: { type: 'string', example: '123456' },
            name: { type: 'string', example: 'Customer Name' },
          },
        }),
      }),
    },
    '/api/v1/auth/logout': {
      post: op('Auth', 'Clear auth cookie and log out', { auth: false }),
    },
    '/api/v1/auth/me': {
      get: op('Auth', 'Get currently authenticated user profile'),
    },
    '/api/v1/auth/change-password': {
      post: op('Auth', 'Change current user password', {
        requestBody: jsonBody({
          type: 'object',
          required: ['currentPassword', 'newPassword'],
          properties: {
            currentPassword: { type: 'string', example: 'Admin@123' },
            newPassword: { type: 'string', minLength: 6, example: 'NewPass@123' },
          },
        }),
      }),
    },

    // Terms
    '/api/v1/terms/{audience}': {
      get: op('Terms', 'Get active public terms for customer or driver', {
        auth: false,
        parameters: [
          {
            name: 'audience',
            in: 'path',
            required: true,
            schema: { type: 'string', enum: [...TERMS_AUDIENCES] },
          },
        ],
      }),
    },
    '/api/v1/terms/status/me': {
      get: op('Terms', 'Check if current user accepted latest active terms'),
    },
    '/api/v1/terms/accept': {
      post: op('Terms', 'Accept current terms version', {
        requestBody: jsonBody(
          {
            type: 'object',
            properties: {
              termsId: { type: 'string' },
            },
          },
          false,
        ),
      }),
    },

    // Locations
    '/api/v1/locations/search': {
      get: op('Locations', 'Autocomplete / search locations via Nominatim', {
        auth: false,
        parameters: [queryParam('q', { type: 'string', minLength: 2 }, 'Search query', true)],
      }),
    },
    '/api/v1/locations/reverse': {
      get: op('Locations', 'Reverse geocode latitude and longitude', {
        auth: false,
        parameters: [
          queryParam('lat', { type: 'number', example: 22.5726 }, 'Latitude', true),
          queryParam('lng', { type: 'number', example: 88.3639 }, 'Longitude', true),
        ],
      }),
    },

    // Customers
    '/api/v1/customers/settings': {
      get: op('Customers', 'Get public platform pricing/booking settings'),
    },
    '/api/v1/customers/profile': {
      get: op('Customers', 'Get authenticated customer profile'),
      patch: op('Customers', 'Update authenticated customer profile', {
        requestBody: jsonBody({
          type: 'object',
          properties: {
            name: { type: 'string' },
            phone: { type: 'string' },
            defaultAddress: { type: 'string' },
            lat: { type: 'number' },
            lng: { type: 'number' },
          },
        }),
      }),
    },
    '/api/v1/customers/cars': {
      get: op('Customers', 'List customer cars'),
      post: op('Customers', 'Add a car (optional photo upload)', {
        successCode: '201',
        requestBody: multipartBody(
          {
            photo: { type: 'string', format: 'binary' },
            make: { type: 'string', example: 'Maruti Suzuki' },
            modelName: { type: 'string', example: 'Swift' },
            registrationNumber: { type: 'string', example: 'WB02AB1234' },
            fuel: { type: 'string', enum: [...FUEL_TYPES], example: 'petrol' },
            transmission: { type: 'string', enum: [...TRANSMISSION_TYPES], example: 'manual' },
          },
          ['make', 'modelName', 'registrationNumber', 'fuel', 'transmission'],
        ),
      }),
    },
    '/api/v1/customers/cars/{carId}': {
      put: op('Customers', 'Update a car (optional photo upload)', {
        parameters: [pathParam('carId', 'Car ID')],
        requestBody: multipartBody(
          {
            photo: { type: 'string', format: 'binary' },
            make: { type: 'string' },
            modelName: { type: 'string' },
            registrationNumber: { type: 'string' },
            fuel: { type: 'string', enum: [...FUEL_TYPES] },
            transmission: { type: 'string', enum: [...TRANSMISSION_TYPES] },
          },
          ['make', 'modelName', 'registrationNumber', 'fuel', 'transmission'],
        ),
      }),
      delete: op('Customers', 'Delete a customer car', {
        parameters: [pathParam('carId', 'Car ID')],
      }),
    },
    '/api/v1/customers/saved-places': {
      get: op('Customers', 'List saved customer places'),
      post: op('Customers', 'Create a saved place', {
        successCode: '201',
        requestBody: jsonBody({
          type: 'object',
          required: ['label', 'address', 'lat', 'lng'],
          properties: {
            label: { type: 'string', example: 'Home' },
            address: { type: 'string', example: 'Park Street, Kolkata' },
            lat: { type: 'number', example: 22.555 },
            lng: { type: 'number', example: 88.352 },
          },
        }),
      }),
    },
    '/api/v1/customers/saved-places/{placeId}': {
      delete: op('Customers', 'Delete a saved place', {
        parameters: [pathParam('placeId', 'Saved place ID')],
      }),
    },
    '/api/v1/customers/search-drivers': {
      get: op('Customers', 'Search available nearby drivers with fare estimates', {
        parameters: [
          queryParam('lat', { type: 'number', example: 22.5726 }, 'Pickup latitude', true),
          queryParam('lng', { type: 'number', example: 88.3639 }, 'Pickup longitude', true),
          queryParam(
            'tripType',
            { type: 'string', enum: [...TRIP_TYPES], default: 'hourly' },
            'Trip type',
          ),
          queryParam(
            'startTime',
            { type: 'string', format: 'date-time', example: '2026-12-30T14:00:00.000Z' },
            'Requested start time (ISO 8601)',
            true,
          ),
          queryParam('expectedHours', { type: 'number', default: 2 }, 'Expected hours'),
          queryParam(
            'sortBy',
            { type: 'string', enum: ['nearest', 'cheapest', 'best_match'], default: 'best_match' },
            'Sort order',
          ),
          queryParam('maxTotalRupees', { type: 'number' }, 'Maximum total fare in INR'),
          queryParam('maxDistanceKm', { type: 'number' }, 'Maximum distance in km'),
          queryParam('minRating', { type: 'number', minimum: 0, maximum: 5 }, 'Minimum rating'),
        ],
      }),
    },

    // Drivers
    '/api/v1/drivers/profile': {
      get: op('Drivers', 'Get authenticated driver profile'),
      patch: op('Drivers', 'Update driver profile and/or KYC files', {
        requestBody: multipartBody({
          photo: { type: 'string', format: 'binary' },
          aadhaarDoc: { type: 'string', format: 'binary' },
          panDoc: { type: 'string', format: 'binary' },
          licenceDoc: { type: 'string', format: 'binary' },
          name: { type: 'string' },
          dob: { type: 'string', format: 'date' },
          upiId: { type: 'string' },
          aadhaarNumber: { type: 'string' },
          panNumber: { type: 'string' },
          licenceNumber: { type: 'string' },
          licenceExpiry: { type: 'string', format: 'date' },
          house: { type: 'string' },
          street: { type: 'string' },
          area: { type: 'string' },
          city: { type: 'string' },
          district: { type: 'string' },
          state: { type: 'string' },
          pinCode: { type: 'string' },
          lat: { type: 'number' },
          lng: { type: 'number' },
        }),
      }),
    },
    '/api/v1/drivers/pricing': {
      patch: op('Drivers', 'Update single & round trip base charges (INR)', {
        requestBody: jsonBody({
          type: 'object',
          required: ['singleTripChargeRupees', 'roundTripChargeRupees'],
          properties: {
            singleTripChargeRupees: { type: 'number', example: 500 },
            roundTripChargeRupees: { type: 'number', example: 900 },
          },
        }),
      }),
    },
    '/api/v1/drivers/availability': {
      patch: op('Drivers', 'Toggle driver online/offline status & update location', {
        requestBody: jsonBody({
          type: 'object',
          required: ['isOnline'],
          properties: {
            isOnline: { type: 'boolean', example: true },
            lat: { type: 'number', example: 22.5726 },
            lng: { type: 'number', example: 88.3639 },
          },
        }),
      }),
    },
    '/api/v1/drivers/ledger': {
      get: op('Drivers', 'Get driver earnings and settlement ledger', {
        parameters: [
          queryParam('from', { type: 'string', format: 'date' }, 'Filter start date'),
          queryParam('to', { type: 'string', format: 'date' }, 'Filter end date'),
        ],
      }),
    },
    '/api/v1/drivers/ledger/export': {
      get: op('Drivers', 'Export driver ledger as CSV', {
        contentType: 'text/csv',
        parameters: [
          queryParam('from', { type: 'string', format: 'date' }, 'Filter start date'),
          queryParam('to', { type: 'string', format: 'date' }, 'Filter end date'),
        ],
      }),
    },

    // Bookings
    '/api/v1/bookings': {
      get: op('Bookings', 'List bookings for authenticated customer or driver'),
      post: op('Bookings', 'Create a booking (customer)', {
        successCode: '201',
        requestBody: jsonBody({
          type: 'object',
          required: [
            'driverId',
            'carId',
            'pickupAddress',
            'lat',
            'lng',
            'dropAddress',
            'dropLat',
            'dropLng',
            'startTime',
          ],
          properties: {
            driverId: { type: 'string' },
            carId: { type: 'string' },
            tripType: { type: 'string', enum: [...TRIP_TYPES], default: 'hourly' },
            pickupAddress: { type: 'string', example: 'Park Street, Kolkata' },
            lat: { type: 'number', example: 22.555 },
            lng: { type: 'number', example: 88.352 },
            dropAddress: { type: 'string', example: 'Salt Lake Sector V, Kolkata' },
            dropLat: { type: 'number', example: 22.579 },
            dropLng: { type: 'number', example: 88.434 },
            startTime: { type: 'string', format: 'date-time' },
            expectedHours: { type: 'number', minimum: 1, maximum: 72, default: 2 },
          },
        }),
      }),
    },
    '/api/v1/bookings/{bookingId}': {
      get: op('Bookings', 'Get booking details (customer, driver, or admin)', {
        parameters: [pathParam('bookingId', 'Booking ID')],
      }),
    },
    '/api/v1/bookings/{bookingId}/accept': {
      post: op('Bookings', 'Accept a confirmed booking (driver)', {
        parameters: [pathParam('bookingId', 'Booking ID')],
      }),
    },
    '/api/v1/bookings/{bookingId}/reject': {
      post: op('Bookings', 'Reject a confirmed booking (driver)', {
        parameters: [pathParam('bookingId', 'Booking ID')],
        requestBody: jsonBody({
          type: 'object',
          required: ['reason'],
          properties: { reason: { type: 'string', example: 'Vehicle issue' } },
        }),
      }),
    },
    '/api/v1/bookings/{bookingId}/arriving': {
      post: op('Bookings', 'Notify customer that driver is arriving (driver)', {
        parameters: [pathParam('bookingId', 'Booking ID')],
      }),
    },
    '/api/v1/bookings/{bookingId}/location': {
      patch: op('Bookings', 'Update driver live coordinates for active booking', {
        parameters: [pathParam('bookingId', 'Booking ID')],
        requestBody: jsonBody({
          type: 'object',
          required: ['lat', 'lng'],
          properties: {
            lat: { type: 'number', example: 22.5726 },
            lng: { type: 'number', example: 88.3639 },
          },
        }),
      }),
    },
    '/api/v1/bookings/{bookingId}/start': {
      post: op('Bookings', 'Start trip with 6-digit trip OTP (driver)', {
        parameters: [pathParam('bookingId', 'Booking ID')],
        requestBody: jsonBody({
          type: 'object',
          required: ['otp'],
          properties: { otp: { type: 'string', example: '123456' } },
        }),
      }),
    },
    '/api/v1/bookings/{bookingId}/end': {
      post: op('Bookings', 'End trip and compute final charges (driver)', {
        parameters: [pathParam('bookingId', 'Booking ID')],
      }),
    },
    '/api/v1/bookings/{bookingId}/cash/initiate': {
      post: op('Bookings', 'Generate cash collection OTP for customer (driver)', {
        parameters: [pathParam('bookingId', 'Booking ID')],
      }),
    },
    '/api/v1/bookings/{bookingId}/cash/confirm': {
      post: op('Bookings', 'Confirm balance cash payment using 6-digit OTP (driver)', {
        parameters: [pathParam('bookingId', 'Booking ID')],
        requestBody: jsonBody({
          type: 'object',
          required: ['otp'],
          properties: { otp: { type: 'string', example: '123456' } },
        }),
      }),
    },
    '/api/v1/bookings/{bookingId}/qr/confirm': {
      post: op('Bookings', 'Confirm balance paid via UPI QR (driver)', {
        parameters: [pathParam('bookingId', 'Booking ID')],
      }),
    },
    '/api/v1/bookings/{bookingId}/cancel': {
      post: op('Bookings', 'Cancel booking (customer or admin)', {
        parameters: [pathParam('bookingId', 'Booking ID')],
        requestBody: jsonBody({
          type: 'object',
          required: ['reason'],
          properties: { reason: { type: 'string', example: 'Plan changed' } },
        }),
      }),
    },
    '/api/v1/bookings/{bookingId}/review': {
      post: op('Bookings', 'Submit driver rating & review after trip (customer)', {
        parameters: [pathParam('bookingId', 'Booking ID')],
        requestBody: jsonBody({
          type: 'object',
          required: ['rating'],
          properties: {
            rating: { type: 'integer', minimum: 1, maximum: 5, example: 5 },
            comment: { type: 'string', maxLength: 500, example: 'Punctual and safe driving' },
          },
        }),
      }),
    },

    // Payments & Webhooks
    '/api/v1/payments/orders': {
      post: op('Payments', 'Create advance payment order for a booking (customer)', {
        successCode: '201',
        requestBody: jsonBody({
          type: 'object',
          required: ['bookingId'],
          properties: { bookingId: { type: 'string' } },
        }),
      }),
    },
    '/api/v1/payments/{paymentId}/refund-done': {
      post: op('Payments', 'Mark pending refund as completed (admin)', {
        parameters: [pathParam('paymentId', 'Payment ID')],
      }),
    },
    '/api/v1/webhooks/razorpay': {
      post: op('Webhooks', 'Razorpay payment webhook receiver', {
        auth: false,
        parameters: [
          {
            name: 'x-razorpay-signature',
            in: 'header',
            required: false,
            schema: { type: 'string' },
            description: 'HMAC-SHA256 webhook signature',
          },
          {
            name: 'x-razorpay-event-id',
            in: 'header',
            required: false,
            schema: { type: 'string' },
            description: 'Idempotency event ID',
          },
        ],
        requestBody: jsonBody({
          type: 'object',
          properties: {
            event: { type: 'string', example: 'payment.captured' },
            payload: { type: 'object', additionalProperties: true },
          },
        }),
      }),
    },

    // Notifications
    '/api/v1/notifications': {
      get: op('Notifications', 'List notifications for current user'),
    },
    '/api/v1/notifications/{notificationId}/read': {
      patch: op('Notifications', 'Mark a notification as read', {
        parameters: [pathParam('notificationId', 'Notification ID')],
      }),
    },
    '/api/v1/notifications/read-all': {
      post: op('Notifications', 'Mark all notifications as read'),
    },

    // Uploads
    '/api/v1/uploads/{filename}': {
      get: op('Uploads', 'Fetch a protected photo or KYC document', {
        contentType: 'application/octet-stream',
        parameters: [
          pathParam('filename', 'Stored filename, e.g. seed-aadhaar.svg or default-avatar.png'),
        ],
      }),
    },

    // Admin
    '/api/v1/admin/dashboard': {
      get: op('Admin', 'Get admin dashboard metrics'),
    },
    '/api/v1/admin/drivers': {
      get: op('Admin', 'List all drivers', {
        parameters: [
          queryParam('status', { type: 'string', enum: [...DRIVER_STATUSES] }, 'Filter by status'),
        ],
      }),
      post: op('Admin', 'Create an approved driver directly as admin', {
        successCode: '201',
        requestBody: jsonBody({
          type: 'object',
          required: [
            'name',
            'email',
            'phone',
            'dob',
            'aadhaarNumber',
            'panNumber',
            'licenceNumber',
            'licenceExpiry',
            'house',
            'street',
            'area',
            'city',
            'district',
            'state',
            'pinCode',
            'lat',
            'lng',
          ],
          properties: {
            name: { type: 'string', example: 'Suresh Roy' },
            email: { type: 'string', format: 'email', example: 'suresh@janacar.demo' },
            phone: { type: 'string', example: '9876543212' },
            dob: { type: 'string', format: 'date', example: '1990-01-15' },
            aadhaarNumber: { type: 'string', example: '123456789012' },
            panNumber: { type: 'string', example: 'ABCDE1234F' },
            licenceNumber: { type: 'string', example: 'WB01-2020-999999' },
            licenceExpiry: { type: 'string', format: 'date', example: '2030-12-31' },
            house: { type: 'string', example: '10B' },
            street: { type: 'string', example: 'Ballygunge Circular Rd' },
            area: { type: 'string', example: 'Ballygunge' },
            city: { type: 'string', example: 'Kolkata' },
            district: { type: 'string', example: 'Kolkata' },
            state: { type: 'string', example: 'West Bengal' },
            pinCode: { type: 'string', example: '700019' },
            lat: { type: 'number', example: 22.528 },
            lng: { type: 'number', example: 88.365 },
            upiId: { type: 'string', default: 'driver@okaxis' },
            singleTripChargeRupees: { type: 'number', default: 500 },
            roundTripChargeRupees: { type: 'number', default: 900 },
          },
        }),
      }),
    },
    '/api/v1/admin/drivers/{driverId}': {
      get: op('Admin', 'Get driver full profile & documents', {
        parameters: [pathParam('driverId', 'Driver user ID or profile ID')],
      }),
      patch: op('Admin', 'Update driver pricing, UPI ID, or licence expiry', {
        parameters: [pathParam('driverId', 'Driver user ID')],
        requestBody: jsonBody({
          type: 'object',
          properties: {
            upiId: { type: 'string' },
            singleTripChargeRupees: { type: 'number', minimum: 0, maximum: 50000 },
            roundTripChargeRupees: { type: 'number', minimum: 0, maximum: 50000 },
            licenceExpiry: { type: 'string', format: 'date' },
          },
        }),
      }),
    },
    '/api/v1/admin/drivers/{driverId}/approve': {
      post: op('Admin', 'Approve a pending driver', {
        parameters: [pathParam('driverId', 'Driver user ID')],
      }),
    },
    '/api/v1/admin/drivers/{driverId}/reject': {
      post: op('Admin', 'Reject a driver application', {
        parameters: [pathParam('driverId', 'Driver user ID')],
        requestBody: jsonBody({
          type: 'object',
          required: ['reason'],
          properties: { reason: { type: 'string', example: 'Blurry licence document' } },
        }),
      }),
    },
    '/api/v1/admin/drivers/{driverId}/activate': {
      post: op('Admin', 'Reactivate a deactivated driver', {
        parameters: [pathParam('driverId', 'Driver user ID')],
      }),
    },
    '/api/v1/admin/drivers/{driverId}/deactivate': {
      post: op('Admin', 'Deactivate an active driver', {
        parameters: [pathParam('driverId', 'Driver user ID')],
      }),
    },
    '/api/v1/admin/drivers/{driverId}/ledger': {
      get: op('Admin', 'Get a specific driver ledger', {
        parameters: [
          pathParam('driverId', 'Driver user ID'),
          queryParam('from', { type: 'string', format: 'date' }, 'Filter start date'),
          queryParam('to', { type: 'string', format: 'date' }, 'Filter end date'),
        ],
      }),
    },
    '/api/v1/admin/drivers/{driverId}/bookings': {
      get: op('Admin', 'Get booking history for a specific driver', {
        parameters: [
          pathParam('driverId', 'Driver user ID'),
          queryParam('status', { type: 'string', enum: [...BOOKING_STATUSES] }, 'Booking status'),
          queryParam('from', { type: 'string', format: 'date' }, 'Start date'),
          queryParam('to', { type: 'string', format: 'date' }, 'End date'),
        ],
      }),
    },
    '/api/v1/admin/drivers/{driverId}/payments': {
      get: op('Admin', 'Get payment history and totals for a specific driver', {
        parameters: [
          pathParam('driverId', 'Driver user ID'),
          queryParam('status', { type: 'string', enum: [...PAYMENT_STATUSES] }, 'Payment status'),
          queryParam('type', { type: 'string', enum: [...PAYMENT_TYPES] }, 'Payment type'),
          queryParam('from', { type: 'string', format: 'date' }, 'Start date'),
          queryParam('to', { type: 'string', format: 'date' }, 'End date'),
        ],
      }),
    },
    '/api/v1/admin/drivers/{driverId}/documents': {
      get: op('Admin', 'View uploaded KYC documents and verification status for a driver', {
        parameters: [pathParam('driverId', 'Driver user ID')],
      }),
    },
    '/api/v1/admin/drivers/{driverId}/documents/{documentId}': {
      patch: op('Admin', 'Update verification status for a driver document', {
        parameters: [
          pathParam('driverId', 'Driver user ID'),
          {
            name: 'documentId',
            in: 'path',
            required: true,
            description: 'Document key',
            schema: { type: 'string', enum: [...DRIVER_DOCUMENT_KEYS] },
          },
        ],
        requestBody: jsonBody({
          type: 'object',
          required: ['status'],
          properties: {
            status: { type: 'string', enum: [...DOCUMENT_VERIFICATION_STATUSES] },
            rejectionReason: {
              type: 'string',
              example: 'Document photo is blurry or cropped',
            },
          },
        }),
      }),
    },
    '/api/v1/admin/drivers/{driverId}/earnings': {
      get: op('Admin', 'Get earnings, trip counts, ledger, and monthly summary for a driver', {
        parameters: [
          pathParam('driverId', 'Driver user ID'),
          queryParam('from', { type: 'string', format: 'date' }, 'Start date'),
          queryParam('to', { type: 'string', format: 'date' }, 'End date'),
        ],
      }),
    },
    '/api/v1/admin/customers': {
      get: op('Admin', 'List customers', {
        parameters: [queryParam('search', { type: 'string' }, 'Filter by name/email/phone')],
      }),
    },
    '/api/v1/admin/customers/{customerId}': {
      get: op('Admin', 'Get customer details', {
        parameters: [pathParam('customerId', 'Customer user ID')],
      }),
    },
    '/api/v1/admin/customers/{customerId}/block': {
      post: op('Admin', 'Block customer account', {
        parameters: [pathParam('customerId', 'Customer user ID')],
      }),
    },
    '/api/v1/admin/customers/{customerId}/unblock': {
      post: op('Admin', 'Unblock customer account', {
        parameters: [pathParam('customerId', 'Customer user ID')],
      }),
    },
    '/api/v1/admin/bookings': {
      get: op('Admin', 'List all platform bookings', {
        parameters: [
          queryParam('status', { type: 'string', enum: [...BOOKING_STATUSES] }, 'Booking status'),
          queryParam('driverId', { type: 'string' }, 'Filter by driver ID'),
          queryParam('customerId', { type: 'string' }, 'Filter by customer ID'),
          queryParam('from', { type: 'string', format: 'date' }, 'Start date'),
          queryParam('to', { type: 'string', format: 'date' }, 'End date'),
        ],
      }),
    },
    '/api/v1/admin/bookings/{bookingId}': {
      get: op('Admin', 'Get complete booking details, payments, ledger, and audit logs', {
        parameters: [pathParam('bookingId', 'Booking ID')],
      }),
    },
    '/api/v1/admin/bookings/{bookingId}/status': {
      patch: op('Admin', 'Update booking status when administratively permitted', {
        parameters: [pathParam('bookingId', 'Booking ID')],
        requestBody: jsonBody({
          type: 'object',
          required: ['status'],
          properties: {
            status: { type: 'string', enum: [...BOOKING_STATUSES] },
            reason: {
              type: 'string',
              example: 'Force-closing stuck trip or administrative refund',
            },
            balanceMode: { type: 'string', enum: [...BALANCE_PAYMENT_MODES], example: 'qr' },
          },
        }),
      }),
    },
    '/api/v1/admin/bookings/{bookingId}/cancel': {
      post: op('Admin', 'Cancel a booking as admin (refunds paid advance if applicable)', {
        parameters: [pathParam('bookingId', 'Booking ID')],
        requestBody: jsonBody({
          type: 'object',
          required: ['reason'],
          properties: {
            reason: { type: 'string', example: 'Driver unavailable due to emergency' },
          },
        }),
      }),
    },
    '/api/v1/admin/bookings/{bookingId}/payments': {
      get: op('Admin', 'Get payment history and totals for a specific booking', {
        parameters: [pathParam('bookingId', 'Booking ID')],
      }),
    },
    '/api/v1/admin/bookings/{bookingId}/ledger': {
      get: op('Admin', 'Get booking-specific financial breakdown, ledger entry, and settlement', {
        parameters: [pathParam('bookingId', 'Booking ID')],
      }),
    },
    '/api/v1/admin/payments': {
      get: op('Admin', 'List all platform payments', {
        parameters: [
          queryParam('status', { type: 'string', enum: [...PAYMENT_STATUSES] }, 'Payment status'),
        ],
      }),
    },
    '/api/v1/admin/settlements': {
      get: op('Admin', 'List driver settlements'),
      post: op('Admin', 'Record a settlement payment', {
        successCode: '201',
        requestBody: jsonBody({
          type: 'object',
          required: ['driverId', 'direction', 'amountRupees', 'mode', 'reference', 'settledDate'],
          properties: {
            driverId: { type: 'string' },
            direction: { type: 'string', enum: [...SETTLEMENT_DIRECTIONS] },
            amountRupees: { type: 'number', example: 500 },
            mode: { type: 'string', enum: [...SETTLEMENT_MODES] },
            reference: { type: 'string', example: 'UPI-REF-12345' },
            settledDate: { type: 'string', format: 'date', example: '2026-12-30' },
            note: { type: 'string' },
          },
        }),
      }),
    },
    '/api/v1/admin/settings': {
      get: op('Admin', 'Get platform settings'),
      patch: op('Admin', 'Update platform pricing and policy settings', {
        requestBody: jsonBody({
          type: 'object',
          properties: {
            markupType: { type: 'string', enum: [...MARKUP_TYPES] },
            markupValue: { type: 'number' },
            hourlyRatePaise: { type: 'number' },
            minimumHours: { type: 'number', minimum: 1, maximum: 24 },
            extraHourRatePaise: { type: 'number' },
            advancePercent: { type: 'number', minimum: 10, maximum: 20 },
            driverResponseMinutes: { type: 'number', minimum: 1, maximum: 60 },
            freeCancelHoursBeforePickup: { type: 'number', minimum: 0, maximum: 48 },
            searchRadiusKm: { type: 'number', minimum: 1, maximum: 200 },
            adminUpiId: { type: 'string' },
            adminUpiName: { type: 'string' },
          },
        }),
      }),
    },
    '/api/v1/admin/terms': {
      get: op('Admin', 'List all published terms versions'),
      post: op('Admin', 'Publish a new terms version', {
        successCode: '201',
        requestBody: jsonBody({
          type: 'object',
          required: ['audience', 'title', 'content'],
          properties: {
            audience: { type: 'string', enum: [...TERMS_AUDIENCES] },
            title: { type: 'string', example: 'Customer Terms v2' },
            content: { type: 'string', minLength: 10 },
          },
        }),
      }),
    },
    '/api/v1/admin/broadcast': {
      post: op('Admin', 'Broadcast notice to users', {
        requestBody: jsonBody({
          type: 'object',
          required: ['audience', 'title', 'message'],
          properties: {
            audience: { type: 'string', enum: ['all', 'customer', 'driver'] },
            title: { type: 'string', example: 'Holiday Schedule Notice' },
            message: { type: 'string', example: 'Expect high demand during New Year Eve.' },
          },
        }),
      }),
    },
    '/api/v1/admin/reports/bookings': {
      get: op('Admin', 'Export bookings report CSV', { contentType: 'text/csv' }),
    },
    '/api/v1/admin/reports/payments': {
      get: op('Admin', 'Export payments report CSV', { contentType: 'text/csv' }),
    },
    '/api/v1/admin/reports/settlements': {
      get: op('Admin', 'Export settlements report CSV', { contentType: 'text/csv' }),
    },
    '/api/v1/admin/audit-logs': {
      get: op('Admin', 'List admin audit logs'),
    },
    '/api/v1/admin/whatsapp-logs': {
      get: op('Admin', 'List mocked/sent WhatsApp logs'),
    },
  };

  return {
    openapi: '3.0.3',
    info: {
      title: 'Jana Car Service API',
      version: '1.0.0',
      description:
        'Interactive API documentation for Jana Car Service. Execute `POST /api/v1/auth/login` or `POST /api/v1/auth/otp/verify` first to authenticate via the `jcs_token` session cookie, or click **Authorize** to pass a Bearer JWT.',
    },
    servers: [
      {
        url: `http://localhost:${ENV.PORT}`,
        description: 'Local development server',
      },
    ],
    tags: [
      { name: 'Health' },
      { name: 'Auth' },
      { name: 'Terms' },
      { name: 'Locations' },
      { name: 'Customers' },
      { name: 'Drivers' },
      { name: 'Bookings' },
      { name: 'Payments' },
      { name: 'Webhooks' },
      { name: 'Notifications' },
      { name: 'Uploads' },
      { name: 'Admin' },
    ],
    components: {
      securitySchemes: {
        cookieAuth: {
          type: 'apiKey',
          in: 'cookie',
          name: 'jcs_token',
        },
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
        },
      },
      schemas: {
        ApiEnvelope: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            data: { nullable: true },
            error: {
              nullable: true,
              type: 'object',
              properties: {
                message: { type: 'string' },
                code: { type: 'string' },
                details: { nullable: true },
              },
            },
          },
        },
      },
      responses: {
        ErrorResponse: {
          description: 'Error response',
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/ApiEnvelope' },
            },
          },
        },
      },
    },
    paths,
  };
}
