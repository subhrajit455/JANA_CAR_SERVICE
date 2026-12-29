import { z } from 'zod';

export const customerRegisterSchema = z.object({
  name: z.string().trim().min(2, 'Name is required'),
  email: z.string().trim().email('Valid email is required'),
  phone: z.string().trim().regex(/^[6-9]\d{9}$/, 'Valid 10-digit Indian mobile number is required'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  defaultAddress: z.string().trim().optional(),
  acceptedTerms: z.union([z.boolean(), z.string()]).optional(),
});

export const driverRegisterSchema = z.object({
  name: z.string().trim().min(2, 'Name is required'),
  email: z.string().trim().email('Valid email is required'),
  phone: z.string().trim().regex(/^[6-9]\d{9}$/, 'Valid 10-digit Indian mobile number is required'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  dob: z.string().min(1, 'Date of birth is required'),
  aadhaarNumber: z.string().trim().regex(/^\d{12}$/, 'Aadhaar must be 12 digits'),
  panNumber: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{5}\d{4}[A-Z]$/, 'Invalid PAN format (e.g. ABCDE1234F)'),
  licenceNumber: z.string().trim().min(6, 'Driving licence number is required'),
  licenceExpiry: z.string().min(1, 'Licence expiry date is required'),
  house: z.string().trim().min(1, 'House/Flat is required'),
  street: z.string().trim().min(1, 'Street is required'),
  area: z.string().trim().min(1, 'Area is required'),
  city: z.string().trim().min(1, 'City is required'),
  district: z.string().trim().min(1, 'District is required'),
  state: z.string().trim().min(1, 'State is required'),
  pinCode: z.string().trim().regex(/^\d{6}$/, 'PIN code must be 6 digits'),
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  upiId: z.string().trim().min(3, 'UPI ID is required'),
  singleTripChargeRupees: z.coerce.number().min(0).default(500),
  roundTripChargeRupees: z.coerce.number().min(0).default(900),
  acceptedTerms: z.union([z.boolean(), z.string()]).optional(),
});

export const loginSchema = z.object({
  identifier: z.string().trim().min(3, 'Email or phone is required'),
  password: z.string().min(1, 'Password is required'),
});

export const sendOtpSchema = z.object({
  phone: z.string().trim().regex(/^[6-9]\d{9}$/, 'Valid 10-digit Indian mobile number is required'),
});

export const verifyOtpSchema = z.object({
  phone: z.string().trim().regex(/^[6-9]\d{9}$/, 'Valid 10-digit Indian mobile number is required'),
  otp: z.string().trim().regex(/^\d{6}$/, 'OTP must be 6 digits'),
  name: z.string().trim().min(2).optional(),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z.string().min(6, 'New password must be at least 6 characters'),
});
