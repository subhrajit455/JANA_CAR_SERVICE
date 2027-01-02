export type UserRole = 'customer' | 'driver' | 'admin';
export type DriverStatus = 'pending' | 'approved' | 'rejected' | 'deactivated';
export type TripType = 'single' | 'round' | 'hourly';
export type MarkupType = 'fixed' | 'percentage';

export type BookingStatus =
  | 'PENDING_PAYMENT'
  | 'CONFIRMED'
  | 'ACCEPTED'
  | 'STARTED'
  | 'ENDED'
  | 'PAID'
  | 'SETTLED'
  | 'CANCELLED'
  | 'REJECTED'
  | 'REFUNDED';

export interface User {
  _id: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  isBlocked: boolean;
  mustChangePassword?: boolean;
  createdAt?: string;
}

export interface DriverProfile {
  _id: string;
  userId: string | User;
  dob: string;
  photoPath: string;
  aadhaarMasked: string;
  panMasked: string;
  licenceNumber: string;
  licenceExpiry: string;
  documents: {
    aadhaarDocPath: string;
    panDocPath: string;
    licenceDocPath: string;
  };
  address: {
    house: string;
    street: string;
    area: string;
    city: string;
    district: string;
    state: string;
    pinCode: string;
  };
  location: {
    type: 'Point';
    coordinates: [number, number];
  };
  upiId: string;
  bankDetails?: {
    accountHolderName: string;
    bankName: string;
    ifscCode: string;
    accountNumberMasked: string;
  };
  singleTripChargePaise: number;
  roundTripChargePaise: number;
  perKmRatePaise?: number;
  hourlyRatePaise?: number;
  registrationStep?: number;
  status: DriverStatus;
  rejectionReason?: string;
  isOnline: boolean;
  ratingAvg: number;
  ratingCount: number;
}

export interface Car {
  _id: string;
  customerId: string;
  make: string;
  modelName: string;
  registrationNumber: string;
  fuel: 'petrol' | 'diesel' | 'cng' | 'electric' | 'hybrid';
  transmission: 'manual' | 'automatic';
  photoPath?: string;
  photoPaths?: string[];
}

export interface SavedPlace {
  _id: string;
  customerId: string;
  label: string;
  address: string;
  location: { type: 'Point'; coordinates: [number, number] };
}

export interface NearbyDriver {
  driverId: string;
  name: string;
  photoPath: string;
  ratingAvg: number;
  ratingCount: number;
  distanceKm: number;
  tripType: TripType;
  billedHours: number;
  routeDistanceKm?: number;
  billableKm?: number;
  totalPaise: number;
  advancePaise: number;
  balancePaise: number;
  licenceVerified: boolean;
  area: string;
  city: string;
  approxLocation?: { lat: number; lng: number };
  expandedSearch?: boolean;
  appliedRadiusKm?: number;
}

export interface Payment {
  _id: string;
  bookingId:
    | string
    | {
        _id: string;
        bookingCode: string;
        status: string;
        tripType?: string;
        pickupAddress?: string;
        dropAddress?: string;
        startTime?: string;
        totalPaise?: number;
        advancePaise?: number;
        balancePaise?: number;
      };
  customerId: string | User;
  type: 'advance' | 'balance' | 'refund';
  mode: 'razorpay' | 'mock' | 'upi_qr' | 'cash';
  amountPaise: number;
  providerOrderId?: string;
  providerPaymentId?: string;
  providerRefundId?: string;
  webhookEventId?: string;
  upiId?: string;
  transactionRef: string;
  status: 'pending' | 'paid' | 'failed' | 'refund_pending' | 'refunded';
  failureReason?: string;
  verifiedBy?: { _id: string; name: string };
  verifiedAt?: string;
  refundMarkedBy?: { _id: string; name: string };
  refundMarkedAt?: string;
  createdAt: string;
}

export interface Booking {
  _id: string;
  bookingCode: string;
  customerId: string | User;
  driverId: string | User;
  driverUpiId?: string;
  driver?: {
    _id: string;
    name: string;
    photoPath?: string;
    ratingAvg: number;
    ratingCount: number;
    licenceVerified: boolean;
    phone?: string;
    licenceExpiry?: string;
    upiId?: string;
    liveLocation?: { type: 'Point'; coordinates: [number, number] };
  };
  carId: Car;
  tripType: TripType;
  pickupAddress: string;
  pickupLocation: { type: 'Point'; coordinates: [number, number] };
  dropAddress: string;
  dropLocation: { type: 'Point'; coordinates: [number, number] };
  startTime: string;
  expectedHours: number;
  expectedEndTime: string;
  actualStartTime?: string;
  actualEndTime?: string;
  bookedHours: number;
  distanceKm?: number;
  perKmRatePaise?: number;
  driverChargePaise: number;
  markupPaise?: number;
  totalPaise: number;
  advancePercent: number;
  advancePaise: number;
  extraHourRatePaise: number;
  extraHours: number;
  extraChargePaise: number;
  balancePaise: number;
  amountDuePaise?: number;
  balanceMode?: 'qr' | 'cash';
  status: BookingStatus;
  otpCode?: string;
  responseDeadlineAt?: string;
  razorpayOrderId?: string;
  refundAmountPaise: number;
  liveLocation?: { type: 'Point'; coordinates: [number, number] };
  liveLocationUpdatedAt?: string;
  rejectionReason?: string;
  cancellationReason?: string;
  cancelledBy?: 'customer' | 'admin' | 'system';
  payments?: Payment[];
  review?: { _id: string; rating: number; comment?: string } | null;
  createdAt: string;
}

export interface LedgerEntry {
  _id: string;
  driverId: string;
  bookingId?:
    | { _id: string; bookingCode: string; tripType?: string; status?: string; distanceKm?: number }
    | string;
  advancePaise: number;
  markupPaise?: number;
  driverChargePaise: number;
  extraChargePaise: number;
  amountDuePaise: number;
  settled: boolean;
  settlementId?: string;
  description: string;
  createdAt: string;
}

export interface PayoutRequest {
  _id: string;
  driverId: string;
  amountPaise: number;
  method: 'upi' | 'bank';
  destinationLabel: string;
  note?: string;
  status: 'pending' | 'processed' | 'cancelled';
  createdAt: string;
}

export interface AdminPayoutRequest extends PayoutRequest {
  driverUser?: {
    _id: string;
    name: string;
    phone?: string;
    email?: string;
  } | null;
  driverProfileId: string;
  upiId?: string;
  photoPath?: string;
  bankDetails?: {
    accountHolderName: string;
    bankName: string;
    ifscCode: string;
    accountNumberMasked: string;
  };
  currentNetDuePaise: number;
}

export interface Settlement {
  _id: string;
  driverId: string | User;
  direction: 'admin_to_driver' | 'driver_to_admin';
  amountPaise: number;
  mode: 'upi' | 'bank_transfer' | 'cash' | 'adjustment';
  reference: string;
  settledDate: string;
  note?: string;
  createdBy?: { _id: string; name: string };
  ledgerIds?: Array<{
    _id: string;
    bookingId?: { _id: string; bookingCode: string; tripType?: string } | string;
    amountDuePaise: number;
    driverChargePaise: number;
    advancePaise: number;
    markupPaise: number;
    description: string;
  }>;
  createdAt: string;
}

export interface TermsDoc {
  _id: string;
  audience: 'customer' | 'driver';
  version: number;
  title: string;
  content: string;
  isActive: boolean;
  publishedAt: string;
}

export interface AppNotification {
  _id: string;
  title: string;
  message: string;
  type: string;
  bookingId?: string;
  isRead: boolean;
  createdAt: string;
}

export interface PlatformSettings {
  markupType: MarkupType;
  markupValue: number;
  hourlyRatePaise: number;
  minimumHours: number;
  extraHourRatePaise: number;
  perKmRatePaise?: number;
  advancePercent: number;
  driverResponseMinutes: number;
  freeCancelHoursBeforePickup: number;
  searchRadiusKm: number;
  adminUpiId: string;
  adminUpiName: string;
  paymentProvider?: 'mock' | 'razorpay';
}

export interface DashboardStats {
  totalBookings: number;
  pendingApprovals: number;
  failedPayments: number;
  refundPendingCount?: number;
  pendingPayoutRequests?: number;
  grossCollectionPaise: number;
  platformMarkupPaise: number;
  netSettlementDuePaise: number;
  adminPayableToDriverPaise?: number;
  driverPayableToAdminPaise?: number;
  activeDrivers: number;
  totalDrivers: number;
  totalCustomers: number;
  bookingsByStatus: Array<{ status: string; count: number }>;
  dailyRevenue: Array<{ date: string; grossPaise: number; markupPaise: number }>;
  monthlyRevenue: Array<{ month: string; grossPaise: number; markupPaise: number }>;
}

export type DriverDocumentKey = 'aadhaar' | 'pan' | 'licence' | 'photo';
export type DocumentVerificationStatus = 'pending' | 'verified' | 'rejected';

export interface PaymentSummary {
  advancePaidPaise: number;
  balancePaidPaise: number;
  refundedPaise: number;
  refundPendingPaise: number;
  netCollectedPaise: number;
}

export interface AdminAuditLogItem {
  _id: string;
  action: string;
  targetType: string;
  details?: Record<string, unknown>;
  adminId?: { _id?: string; name: string; email?: string };
  createdAt: string;
}

export interface AdminBookingDetails extends Booking {
  driverProfile?: Pick<
    DriverProfile,
    'userId' | 'photoPath' | 'licenceNumber' | 'licenceExpiry' | 'ratingAvg' | 'ratingCount' | 'upiId'
  > | null;
  ledgerEntry?:
    | (LedgerEntry & {
        settlementId?:
          | string
          | Pick<
              Settlement,
              '_id' | 'direction' | 'amountPaise' | 'mode' | 'reference' | 'settledDate' | 'note'
            >;
      })
    | null;
  auditLogs?: AdminAuditLogItem[];
}

export interface AdminBookingPaymentsPayload {
  bookingId: string;
  bookingCode: string;
  bookingStatus: BookingStatus;
  summary: PaymentSummary;
  payments: Payment[];
}

export interface AdminBookingLedgerPayload {
  bookingId: string;
  bookingCode: string;
  bookingStatus: BookingStatus;
  financials: {
    tripType: TripType;
    bookedHours: number;
    extraHours: number;
    driverChargePaise: number;
    markupPaise: number;
    totalPaise: number;
    extraHourRatePaise: number;
    extraChargePaise: number;
    advancePercent: number;
    advancePaise: number;
    balancePaise: number;
    balanceMode: 'qr' | 'cash' | null;
    amountDuePaise: number;
    refundAmountPaise: number;
  };
  ledgerEntry:
    | (LedgerEntry & {
        createdBy?: { _id?: string; name: string; role?: string };
      })
    | null;
  settlement: Pick<
    Settlement,
    '_id' | 'direction' | 'amountPaise' | 'mode' | 'reference' | 'settledDate' | 'note'
  > | null;
}

export interface AdminDriverBookingsPayload {
  driverId: string;
  driverName: string;
  totalBookings: number;
  bookings: Booking[];
}

export interface AdminDriverPaymentsPayload {
  driverId: string;
  driverName: string;
  summary: PaymentSummary;
  payments: Payment[];
}

export interface AdminDriverDocument {
  documentId: DriverDocumentKey;
  label: string;
  filename: string;
  url: string;
  status: DocumentVerificationStatus;
  rejectionReason: string | null;
  reviewedBy: { _id: string; name: string } | string | null;
  reviewedAt: string | null;
  meta: {
    aadhaarMasked?: string;
    panMasked?: string;
    licenceNumber?: string;
    licenceExpiry?: string;
  };
}

export interface AdminDriverDocumentsPayload {
  driverId: string;
  driverName: string;
  driverStatus: DriverStatus;
  documents: AdminDriverDocument[];
}

export interface AdminDriverEarningsPayload {
  driverId: string;
  driverName: string;
  driverStatus: DriverStatus;
  ratingAvg: number;
  ratingCount: number;
  tripCounts: {
    totalTrips: number;
    completedTrips: number;
    activeTrips: number;
    cancelledTrips: number;
  };
  earnings: {
    driverChargePaise: number;
    extraChargePaise: number;
    grossDriverEarningsPaise: number;
    platformMarkupPaise: number;
    totalCustomerPaidPaise: number;
  };
  ledgerSummary: {
    unsettledNetDuePaise: number;
    settledNetDuePaise: number;
    adminToDriverSettledPaise: number;
    driverToAdminSettledPaise: number;
  };
  byTripType: Array<{
    tripType: string;
    trips: number;
    grossDriverEarningsPaise: number;
  }>;
  monthlyBreakdown: Array<{
    month: string;
    trips: number;
    grossDriverEarningsPaise: number;
    extraChargePaise: number;
  }>;
}
