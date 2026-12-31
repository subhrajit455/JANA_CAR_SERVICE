import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const envSchema = z.object({
  PORT: z.coerce.number().default(5000),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  CLIENT_ORIGIN: z.string().default('http://localhost:5173'),
  MONGODB_URI: z.string().default('mongodb://127.0.0.1:27017/jana_car_service?replicaSet=rs0'),
  JWT_SECRET: z.string().min(16).default('jana-car-service-dev-jwt-secret-key-2026'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  ENCRYPTION_KEY: z
    .string()
    .length(64)
    .default('0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'),
  DEFAULT_CITY: z.string().default('Kolkata'),
  DEFAULT_CITY_LAT: z.coerce.number().default(22.5726),
  DEFAULT_CITY_LNG: z.coerce.number().default(88.3639),
  PAYMENT_PROVIDER: z.enum(['mock', 'razorpay']).default('mock'),
  RAZORPAY_KEY_ID: z.string().optional().default(''),
  RAZORPAY_KEY_SECRET: z.string().optional().default(''),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional().default(''),
  SMS_PROVIDER: z.enum(['mock', 'disabled']).default('mock'),
  WHATSAPP_PROVIDER: z.enum(['mock', 'meta', 'fast2sms']).default('mock'),
  META_WHATSAPP_TOKEN: z.string().optional().default(''),
  META_WHATSAPP_PHONE_NUMBER_ID: z.string().optional().default(''),
  FAST2SMS_API_KEY: z.string().optional().default(''),
  FAST2SMS_WHATSAPP_NUMBER_ID: z.string().optional().default(''),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment variables:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

if (parsed.data.NODE_ENV === 'production' && parsed.data.SMS_PROVIDER === 'mock') {
  console.error('SMS_PROVIDER=mock is never allowed in production');
  process.exit(1);
}

export const ENV = parsed.data;
