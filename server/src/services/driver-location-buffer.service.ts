import mongoose from 'mongoose';
import { BookingModel } from '../models/booking.model.js';
import { DriverProfileModel } from '../models/driver-profile.model.js';

interface QueuedDriverLocation {
  driverId: string;
  lat: number;
  lng: number;
  updatedAt: Date;
}

interface QueuedBookingLocation {
  bookingId: string;
  driverId: string;
  lat: number;
  lng: number;
  updatedAt: Date;
}

const pendingDriverLocations = new Map<string, QueuedDriverLocation>();
const pendingBookingLocations = new Map<string, QueuedBookingLocation>();
let flusherTimer: NodeJS.Timeout | null = null;
let flushing = false;

export async function flushLocationBuffers(): Promise<void> {
  if (flushing) return;
  if (pendingDriverLocations.size === 0 && pendingBookingLocations.size === 0) return;

  flushing = true;
  const driverBatch = Array.from(pendingDriverLocations.values());
  const bookingBatch = Array.from(pendingBookingLocations.values());
  pendingDriverLocations.clear();
  pendingBookingLocations.clear();

  try {
    const tasks: Promise<unknown>[] = [];

    if (driverBatch.length > 0) {
      tasks.push(
        DriverProfileModel.bulkWrite(
          driverBatch.map((item) => ({
            updateOne: {
              filter: { userId: new mongoose.Types.ObjectId(item.driverId) },
              update: {
                $set: {
                  location: {
                    type: 'Point',
                    coordinates: [item.lng, item.lat],
                  },
                },
              },
            },
          })),
          { ordered: false },
        ),
      );
    }

    if (bookingBatch.length > 0) {
      tasks.push(
        BookingModel.bulkWrite(
          bookingBatch.map((item) => ({
            updateOne: {
              filter: {
                _id: new mongoose.Types.ObjectId(item.bookingId),
                driverId: new mongoose.Types.ObjectId(item.driverId),
                status: { $in: ['ACCEPTED', 'STARTED'] },
              },
              update: {
                $set: {
                  liveLocation: {
                    type: 'Point',
                    coordinates: [item.lng, item.lat],
                  },
                  liveLocationUpdatedAt: item.updatedAt,
                },
              },
            },
          })),
          { ordered: false },
        ),
      );
    }

    await Promise.all(tasks);
  } catch (err) {
    console.error('Batched location flush error:', err instanceof Error ? err.message : err);
  } finally {
    flushing = false;
  }
}

export async function queueDriverAndBookingLocation(params: {
  driverId: string;
  lat: number;
  lng: number;
  bookingId?: string;
}): Promise<{ queued: true; updatedAt: string }> {
  const now = new Date();
  pendingDriverLocations.set(params.driverId, {
    driverId: params.driverId,
    lat: params.lat,
    lng: params.lng,
    updatedAt: now,
  });

  if (params.bookingId) {
    pendingBookingLocations.set(params.bookingId, {
      bookingId: params.bookingId,
      driverId: params.driverId,
      lat: params.lat,
      lng: params.lng,
      updatedAt: now,
    });
  }

  if (process.env.NODE_ENV === 'test') {
    await flushLocationBuffers();
  }

  return { queued: true, updatedAt: now.toISOString() };
}

export function startLocationBufferFlusher(intervalMs = 10000): void {
  if (flusherTimer) return;
  flusherTimer = setInterval(() => {
    void flushLocationBuffers();
  }, intervalMs);
  flusherTimer.unref();
}
