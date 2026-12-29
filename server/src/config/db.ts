import mongoose from 'mongoose';
import { ENV } from './env.js';

export async function connectDatabase(uri: string = ENV.MONGODB_URI): Promise<void> {
  mongoose.set('strictQuery', true);
  await mongoose.connect(uri);
}

export async function disconnectDatabase(): Promise<void> {
  await mongoose.disconnect();
}
