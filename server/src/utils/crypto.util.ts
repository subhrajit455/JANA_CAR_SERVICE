import crypto from 'node:crypto';
import { ENV } from '../config/env.js';

const ALGORITHM = 'aes-256-gcm';
const KEY_BUFFER = Buffer.from(ENV.ENCRYPTION_KEY, 'hex');

export function encryptSensitive(plainText: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, KEY_BUFFER, iv);
  const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSensitive(cipherText: string): string {
  const parts = cipherText.split(':');
  if (parts.length !== 3) {
    return cipherText;
  }
  const [ivHex, tagHex, dataHex] = parts;
  if (!ivHex || !tagHex || !dataHex) {
    return cipherText;
  }
  const iv = Buffer.from(ivHex, 'hex');
  const authTag = Buffer.from(tagHex, 'hex');
  const encrypted = Buffer.from(dataHex, 'hex');
  const decipher = crypto.createDecipheriv(ALGORITHM, KEY_BUFFER, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  return decrypted.toString('utf8');
}

export function maskAadhaar(aadhaarPlain: string): string {
  const digits = aadhaarPlain.replace(/\D/g, '');
  const last4 = digits.slice(-4).padStart(4, 'X');
  return `XXXX-XXXX-${last4}`;
}

export function maskPan(panPlain: string): string {
  const clean = panPlain.trim().toUpperCase();
  if (clean.length < 4) return 'XXXX';
  return `${'X'.repeat(Math.max(clean.length - 4, 4))}${clean.slice(-4)}`;
}

export function maskBankAccount(accountPlain: string): string {
  const digits = accountPlain.replace(/\s+/g, '');
  if (digits.length < 4) return 'XXXX';
  return `${'X'.repeat(Math.max(digits.length - 4, 4))}${digits.slice(-4)}`;
}
