export const USER_ROLES = ['customer', 'driver', 'admin'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const DRIVER_STATUSES = ['pending', 'approved', 'rejected', 'deactivated'] as const;
export type DriverStatus = (typeof DRIVER_STATUSES)[number];

export const TRIP_TYPES = ['single', 'round', 'hourly'] as const;
export type TripType = (typeof TRIP_TYPES)[number];

export const MARKUP_TYPES = ['fixed', 'percentage'] as const;
export type MarkupType = (typeof MARKUP_TYPES)[number];

export const BOOKING_STATUSES = [
  'PENDING_PAYMENT',
  'CONFIRMED',
  'ACCEPTED',
  'STARTED',
  'ENDED',
  'PAID',
  'SETTLED',
  'CANCELLED',
  'REJECTED',
  'REFUNDED',
] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const BALANCE_PAYMENT_MODES = ['qr', 'cash'] as const;
export type BalancePaymentMode = (typeof BALANCE_PAYMENT_MODES)[number];

export const PAYMENT_STATUSES = [
  'pending',
  'paid',
  'failed',
  'refund_pending',
  'refunded',
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const PAYMENT_TYPES = ['advance', 'balance', 'refund'] as const;
export type PaymentType = (typeof PAYMENT_TYPES)[number];

export const SETTLEMENT_DIRECTIONS = ['admin_to_driver', 'driver_to_admin'] as const;
export type SettlementDirection = (typeof SETTLEMENT_DIRECTIONS)[number];

export const SETTLEMENT_MODES = ['upi', 'bank_transfer', 'cash', 'adjustment'] as const;
export type SettlementMode = (typeof SETTLEMENT_MODES)[number];

export const TERMS_AUDIENCES = ['customer', 'driver'] as const;
export type TermsAudience = (typeof TERMS_AUDIENCES)[number];

export const OTP_PURPOSES = ['login', 'cash'] as const;
export type OtpPurpose = (typeof OTP_PURPOSES)[number];

export const FUEL_TYPES = ['petrol', 'diesel', 'cng', 'electric', 'hybrid'] as const;
export type FuelType = (typeof FUEL_TYPES)[number];

export const TRANSMISSION_TYPES = ['manual', 'automatic'] as const;
export type TransmissionType = (typeof TRANSMISSION_TYPES)[number];

export const WHATSAPP_STATUSES = ['mocked', 'sent', 'failed'] as const;
export type WhatsAppStatus = (typeof WHATSAPP_STATUSES)[number];

export const DRIVER_DOCUMENT_KEYS = ['aadhaar', 'pan', 'licence', 'photo'] as const;
export type DriverDocumentKey = (typeof DRIVER_DOCUMENT_KEYS)[number];

export const DOCUMENT_VERIFICATION_STATUSES = ['pending', 'verified', 'rejected'] as const;
export type DocumentVerificationStatus = (typeof DOCUMENT_VERIFICATION_STATUSES)[number];

export const BOOKING_BUFFER_MINUTES = 30;
export const SINGLE_TRIP_WINDOW_HOURS = 2;
export const ROUND_TRIP_WINDOW_HOURS = 4;
export const MAX_OTP_ATTEMPTS = 5;
export const CASH_OTP_EXPIRY_MINUTES = 5;
export const LOGIN_OTP_EXPIRY_MINUTES = 5;
