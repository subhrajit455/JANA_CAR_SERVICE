import { Router } from 'express';
import * as adminController from '../controllers/admin.controller.js';
import { authenticate, requireRole } from '../middlewares/auth.middleware.js';
import { validateBody } from '../middlewares/validate.middleware.js';
import { asyncHandler } from '../utils/async-handler.util.js';
import {
  adminBroadcastSchema,
  adminCancelBookingSchema,
  adminCreateDriverSchema,
  adminProcessPayoutRequestSchema,
  adminPublishTermsSchema,
  adminRejectDriverSchema,
  adminRejectPayoutRequestSchema,
  adminSettlementSchema,
  adminUpdateBookingStatusSchema,
  adminUpdateDocumentStatusSchema,
  adminUpdateDriverSchema,
  adminUpdateSettingsSchema,
} from '../validators/admin.validator.js';

const router = Router();

router.use(authenticate, requireRole('admin'));

router.get('/dashboard', asyncHandler(adminController.getDashboard));

router.get('/drivers', asyncHandler(adminController.listDrivers));
router.get('/live-drivers', asyncHandler(adminController.listLiveDrivers));
router.get('/drivers/:driverId', asyncHandler(adminController.getDriverDetails));
router.patch(
  '/drivers/:driverId',
  validateBody(adminUpdateDriverSchema),
  asyncHandler(adminController.updateDriver),
);
router.post(
  '/drivers',
  validateBody(adminCreateDriverSchema),
  asyncHandler(adminController.createDriver),
);
router.post('/drivers/:driverId/approve', asyncHandler(adminController.approveDriver));
router.post(
  '/drivers/:driverId/reject',
  validateBody(adminRejectDriverSchema),
  asyncHandler(adminController.rejectDriver),
);
router.post('/drivers/:driverId/activate', asyncHandler(adminController.activateDriver));
router.post('/drivers/:driverId/deactivate', asyncHandler(adminController.deactivateDriver));
router.get('/drivers/:driverId/ledger', asyncHandler(adminController.getDriverLedger));
router.get('/drivers/:driverId/bookings', asyncHandler(adminController.getDriverBookings));
router.get('/drivers/:driverId/payments', asyncHandler(adminController.getDriverPayments));
router.get('/drivers/:driverId/documents', asyncHandler(adminController.getDriverDocuments));
router.patch(
  '/drivers/:driverId/documents/:documentId',
  validateBody(adminUpdateDocumentStatusSchema),
  asyncHandler(adminController.updateDriverDocumentStatus),
);
router.get('/drivers/:driverId/earnings', asyncHandler(adminController.getDriverEarnings));

router.get('/customers', asyncHandler(adminController.listCustomers));
router.get('/customers/:customerId', asyncHandler(adminController.getCustomerDetails));
router.post('/customers/:customerId/block', asyncHandler(adminController.blockCustomer));
router.post('/customers/:customerId/unblock', asyncHandler(adminController.unblockCustomer));

router.get('/bookings', asyncHandler(adminController.listBookings));
router.get('/bookings/:bookingId', asyncHandler(adminController.getBookingDetails));
router.patch(
  '/bookings/:bookingId/status',
  validateBody(adminUpdateBookingStatusSchema),
  asyncHandler(adminController.updateBookingStatus),
);
router.post(
  '/bookings/:bookingId/cancel',
  validateBody(adminCancelBookingSchema),
  asyncHandler(adminController.cancelBooking),
);
router.get('/bookings/:bookingId/payments', asyncHandler(adminController.getBookingPayments));
router.get('/bookings/:bookingId/ledger', asyncHandler(adminController.getBookingLedger));
router.get('/payments', asyncHandler(adminController.listPayments));

router.get('/settlements', asyncHandler(adminController.listSettlements));
router.post(
  '/settlements',
  validateBody(adminSettlementSchema),
  asyncHandler(adminController.recordSettlement),
);

router.get('/payout-requests', asyncHandler(adminController.listPayoutRequests));
router.post(
  '/payout-requests/:requestId/process',
  validateBody(adminProcessPayoutRequestSchema),
  asyncHandler(adminController.processPayoutRequest),
);
router.post(
  '/payout-requests/:requestId/reject',
  validateBody(adminRejectPayoutRequestSchema),
  asyncHandler(adminController.rejectPayoutRequest),
);

router.get('/settings', asyncHandler(adminController.getSettings));
router.patch(
  '/settings',
  validateBody(adminUpdateSettingsSchema),
  asyncHandler(adminController.updateSettings),
);

router.get('/terms', asyncHandler(adminController.listTerms));
router.post(
  '/terms',
  validateBody(adminPublishTermsSchema),
  asyncHandler(adminController.publishTerms),
);

router.post(
  '/broadcast',
  validateBody(adminBroadcastSchema),
  asyncHandler(adminController.broadcastNotice),
);

router.get('/reports/bookings', asyncHandler(adminController.exportBookingsReport));
router.get('/reports/payments', asyncHandler(adminController.exportPaymentsReport));
router.get('/reports/settlements', asyncHandler(adminController.exportSettlementsReport));

router.get('/audit-logs', asyncHandler(adminController.listAuditLogs));
router.get('/whatsapp-logs', asyncHandler(adminController.listWhatsAppLogs));

export default router;
