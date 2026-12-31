import fs from 'node:fs';
import path from 'node:path';
import type { Request, Response } from 'express';
import { UPLOADS_DIR } from '../middlewares/upload.middleware.js';
import { BookingModel } from '../models/booking.model.js';
import { CarModel } from '../models/car.model.js';
import { CustomerProfileModel } from '../models/customer-profile.model.js';
import { DriverProfileModel } from '../models/driver-profile.model.js';
import { AppError } from '../utils/response.util.js';

export async function servePrivateUpload(req: Request, res: Response): Promise<void> {
  const filename = path.basename(String(req.params.filename));
  const filePath = path.join(UPLOADS_DIR, filename);

  if (req.user!.role === 'admin') {
    if (!fs.existsSync(filePath)) {
      throw new AppError('File not found', 404, 'FILE_NOT_FOUND');
    }
    res.sendFile(filePath);
    return;
  }

  if (req.user!.role === 'driver') {
    const profile = await DriverProfileModel.findOne({ userId: req.user!.userId }).lean();
    const ownFiles = profile
      ? [
          profile.photoPath,
          profile.documents.aadhaarDocPath,
          profile.documents.panDocPath,
          profile.documents.licenceDocPath,
        ]
      : [];
    const bookedCars = await BookingModel.find({ driverId: req.user!.userId })
      .populate('carId', 'photoPath photoPaths')
      .lean();
    const carPhotos = bookedCars
      .flatMap((b) => {
        const car = b.carId as unknown as { photoPath?: string; photoPaths?: string[] } | null;
        return [car?.photoPath, ...(car?.photoPaths ?? [])];
      })
      .filter((p): p is string => Boolean(p));

    if (!ownFiles.includes(filename) && !carPhotos.includes(filename)) {
      throw new AppError('Forbidden', 403, 'FORBIDDEN');
    }
    if (!fs.existsSync(filePath)) {
      throw new AppError('File not found', 404, 'FILE_NOT_FOUND');
    }
    res.sendFile(filePath);
    return;
  }

  if (req.user!.role === 'customer') {
    const [ownCar, ownProfilePhoto] = await Promise.all([
      CarModel.exists({
        customerId: req.user!.userId,
        $or: [{ photoPath: filename }, { photoPaths: filename }],
      }),
      CustomerProfileModel.exists({
        userId: req.user!.userId,
        photoPath: filename,
      }),
    ]);
    if (ownCar || ownProfilePhoto) {
      if (!fs.existsSync(filePath)) throw new AppError('File not found', 404, 'FILE_NOT_FOUND');
      res.sendFile(filePath);
      return;
    }

    const driverWithPhoto = await DriverProfileModel.findOne({ photoPath: filename })
      .select('userId status')
      .lean();
    if (!driverWithPhoto) {
      throw new AppError('Forbidden', 403, 'FORBIDDEN');
    }

    const hasBooking = await BookingModel.exists({
      customerId: req.user!.userId,
      driverId: driverWithPhoto.userId,
    });
    if (driverWithPhoto.status !== 'approved' && !hasBooking) {
      throw new AppError('Forbidden', 403, 'FORBIDDEN');
    }

    if (!fs.existsSync(filePath)) {
      throw new AppError('File not found', 404, 'FILE_NOT_FOUND');
    }
    res.sendFile(filePath);
    return;
  }

  throw new AppError('Forbidden', 403, 'FORBIDDEN');
}
