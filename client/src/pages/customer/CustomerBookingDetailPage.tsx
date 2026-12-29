import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Phone } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { MapPicker } from '@/components/shared/MapPicker';
import {
  Avatar,
  Button,
  Card,
  ErrorAlert,
  Input,
  LoadingSpinner,
  Modal,
  NumberPlate,
  PageHeader,
  PriceBreakdown,
  StatusBadge,
  Stepper,
} from '@/components/ui/Primitives';
import { useToast } from '@/context/ToastContext';
import { api, extractApiError, getPrivateUploadUrl } from '@/services/api';
import type { Booking, PlatformSettings } from '@/types/api.types';
import { formatDateTime, formatInr } from '@/utils/format';

const TIMELINE_STEPS = ['Confirmed', 'Accepted', 'Started', 'Ended', 'Paid'];

function getTimelineIndex(status: Booking['status']): number {
  if (status === 'CONFIRMED') return 0;
  if (status === 'ACCEPTED') return 1;
  if (status === 'STARTED') return 2;
  if (status === 'ENDED') return 3;
  if (status === 'PAID' || status === 'SETTLED') return 4;
  return -1;
}

export function CustomerBookingDetailPage() {
  const { bookingId } = useParams<{ bookingId: string }>();
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const [paymentModeState, setPaymentModeState] = useState<'idle' | 'pending' | 'failed'>('idle');
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const { data: booking, isLoading, error } = useQuery({
    queryKey: ['booking-detail', bookingId],
    enabled: Boolean(bookingId),
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: Booking }>(`/bookings/${bookingId}`);
      return res.data.data;
    },
    refetchInterval: (query) => {
      const s = query.state.data?.status;
      return s && ['PENDING_PAYMENT', 'CONFIRMED', 'ACCEPTED', 'STARTED', 'ENDED'].includes(s)
        ? 5000
        : false;
    },
  });

  const { data: settings } = useQuery({
    queryKey: ['public-settings'],
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: PlatformSettings }>('/customers/settings');
      return res.data.data;
    },
  });

  const advancePayMutation = useMutation({
    mutationFn: async (simulateSuccess: boolean) => {
      if (!booking) return;
      setPaymentModeState('pending');
      const orderRes = await api.post<{
        success: boolean;
        data: { orderId: string; amountPaise: number; provider: string };
      }>('/payments/orders', { bookingId: booking._id });

      const { orderId, amountPaise } = orderRes.data.data;
      // Trigger signed/mock webhook just like Razorpay Checkout callback
      await api.post('/webhooks/razorpay', {
        event: simulateSuccess ? 'payment.captured' : 'payment.failed',
        event_id: `evt_${simulateSuccess ? 'ok' : 'fail'}_${Date.now()}`,
        payload: {
          payment: {
            entity: {
              id: `pay_${Date.now()}`,
              order_id: orderId,
              amount: amountPaise,
              ...(simulateSuccess ? {} : { error_description: 'Simulated payment failure' }),
            },
          },
        },
      });
      if (!simulateSuccess) {
        setPaymentModeState('failed');
        throw new Error('Payment failed. Please retry.');
      }
    },
    onSuccess: () => {
      setErrorMsg('');
      setPaymentModeState('idle');
      showToast('Advance paid & booking confirmed!', 'success');
      void queryClient.invalidateQueries({ queryKey: ['booking-detail', bookingId] });
    },
    onError: (e) => setErrorMsg(extractApiError(e)),
  });

  const cancelMutation = useMutation({
    mutationFn: async () => {
      await api.post(`/bookings/${bookingId}/cancel`, { reason: cancelReason });
    },
    onSuccess: () => {
      setCancelOpen(false);
      setCancelReason('');
      showToast('Booking cancelled.', 'info');
      void queryClient.invalidateQueries({ queryKey: ['booking-detail', bookingId] });
    },
    onError: (e) => setErrorMsg(extractApiError(e)),
  });

  const reviewMutation = useMutation({
    mutationFn: async () => {
      await api.post(`/bookings/${bookingId}/review`, { rating, comment });
    },
    onSuccess: () => {
      showToast('Review submitted!', 'success');
      void queryClient.invalidateQueries({ queryKey: ['booking-detail', bookingId] });
    },
    onError: (e) => setErrorMsg(extractApiError(e)),
  });

  if (isLoading) return <LoadingSpinner label="Loading live booking..." />;
  if (error) return <ErrorAlert message={extractApiError(error)} />;
  if (!booking) return null;

  const timelineIdx = getTimelineIndex(booking.status);
  const canCancel = ['PENDING_PAYMENT', 'CONFIRMED', 'ACCEPTED'].includes(booking.status);
  const hoursUntilPickup = (new Date(booking.startTime).getTime() - Date.now()) / (1000 * 60 * 60);
  const freeCancelHours = settings?.freeCancelHoursBeforePickup ?? 2;
  const estimatedRefund =
    booking.status === 'PENDING_PAYMENT'
      ? 0
      : hoursUntilPickup >= freeCancelHours
        ? booking.advancePaise
        : 0;

  const pickupLat = booking.pickupLocation.coordinates[1];
  const pickupLng = booking.pickupLocation.coordinates[0];
  const liveLoc = booking.driver?.liveLocation;

  return (
    <div className="space-y-5">
      <PageHeader
        title={`Booking ${booking.bookingCode}`}
        subtitle={`${booking.tripType.toUpperCase()} trip • ${formatDateTime(booking.startTime)}`}
        action={
          <Link to="/customer/bookings">
            <Button variant="outline" size="sm">
              All Bookings
            </Button>
          </Link>
        }
      />

      {errorMsg && <ErrorAlert message={errorMsg} />}

      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <StatusBadge status={booking.status} />
          {booking.carId && <NumberPlate value={booking.carId.registrationNumber} />}
        </div>

        {timelineIdx >= 0 && <Stepper steps={TIMELINE_STEPS} currentStep={timelineIdx} />}

        {booking.otpCode && ['CONFIRMED', 'ACCEPTED', 'STARTED'].includes(booking.status) && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-[#14213D]/20 bg-[#F6F7F9] p-4">
            <div>
              <p className="text-sm font-bold text-[#14213D]">Start Trip OTP</p>
              <p className="text-xs text-slate-600">Share this code with your driver at pickup.</p>
            </div>
            <NumberPlate value={booking.otpCode} variant="otp" />
          </div>
        )}
      </Card>

      {/* Advance payment checkout when PENDING_PAYMENT */}
      {booking.status === 'PENDING_PAYMENT' && (
        <Card className="space-y-4 border-[#F4B400]">
          <h2 className="text-base font-bold text-[#14213D]">Pay Advance Online to Confirm</h2>
          <PriceBreakdown
            totalPaise={booking.totalPaise}
            advancePaise={booking.advancePaise}
            balancePaise={booking.balancePaise}
          />
          {paymentModeState === 'failed' && (
            <ErrorAlert message="Previous advance payment failed. Please retry below." />
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={advancePayMutation.isPending}
              onClick={() => advancePayMutation.mutate(true)}
            >
              {advancePayMutation.isPending
                ? 'Confirming...'
                : `Pay Advance ${formatInr(booking.advancePaise)}`}
            </Button>
            <Button
              variant="outline"
              disabled={advancePayMutation.isPending}
              onClick={() => advancePayMutation.mutate(false)}
            >
              Simulate Failed Payment
            </Button>
          </div>
        </Card>
      )}

      {/* Trip end balance payment (QR + Cash OTP instructions) */}
      {booking.status === 'ENDED' && (
        <Card className="space-y-4 border-[#14213D]">
          <h2 className="text-base font-bold text-[#14213D]">Trip Ended — Pay Balance to Driver</h2>
          <PriceBreakdown
            totalPaise={booking.totalPaise}
            advancePaise={booking.advancePaise}
            balancePaise={booking.balancePaise}
            extraHours={booking.extraHours}
            extraChargePaise={booking.extraChargePaise}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col items-center rounded-[8px] border border-slate-200 bg-[#F6F7F9] p-4 text-center">
              {booking.driver?.upiId ? (
                <>
                  <QRCodeSVG
                    value={`upi://pay?pa=${booking.driver.upiId}&pn=${encodeURIComponent(
                      booking.driver.name,
                    )}&am=${(booking.balancePaise / 100).toFixed(2)}&cu=INR&tn=${booking.bookingCode}`}
                    size={150}
                  />
                  <p className="mt-2 text-xs font-semibold text-[#14213D]">
                    Scan UPI QR ({booking.driver.upiId})
                  </p>
                  <p className="text-xs text-slate-600">
                    Driver will confirm receipt once you pay.
                  </p>
                </>
              ) : (
                <p className="text-xs text-slate-500">Driver UPI QR unavailable.</p>
              )}
            </div>
            <div className="flex flex-col justify-center rounded-[8px] border border-slate-200 bg-white p-4 text-sm space-y-2">
              <p className="font-semibold text-[#14213D]">Paying by Cash?</p>
              <p className="text-xs text-slate-600">
                Hand {formatInr(booking.balancePaise)} in cash to your driver. When the driver taps
                &ldquo;Cash Received&rdquo;, you will receive a 6-digit Cash OTP in your Notifications
                to share with the driver.
              </p>
            </div>
          </div>
        </Card>
      )}

      {/* Driver card & live map */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="space-y-3">
          <h2 className="text-base font-bold text-[#14213D]">Driver &amp; Route</h2>
          <div className="flex items-center gap-3">
            <Avatar
              name={booking.driver?.name}
              src={getPrivateUploadUrl(booking.driver?.photoPath)}
              size="lg"
            />
            <div>
              <p className="font-semibold text-[#14213D]">{booking.driver?.name}</p>
              {booking.driver?.phone ? (
                <p className="flex items-center gap-1 text-sm font-medium text-[#1E7F4F]">
                  <Phone className="h-3.5 w-3.5" />
                  {booking.driver.phone} • Licence Verified
                </p>
              ) : (
                <p className="text-xs text-slate-500">Driver phone unlocks after advance payment.</p>
              )}
            </div>
          </div>

          <div className="space-y-1 text-xs text-slate-600">
            <p>
              <span className="font-semibold text-[#14213D]">Pickup:</span> {booking.pickupAddress}
            </p>
            <p>
              <span className="font-semibold text-[#14213D]">Drop:</span> {booking.dropAddress}
            </p>
          </div>

          {booking.status !== 'PENDING_PAYMENT' && booking.status !== 'ENDED' && (
            <PriceBreakdown
              totalPaise={booking.totalPaise}
              advancePaise={booking.advancePaise}
              balancePaise={booking.balancePaise}
              extraHours={booking.extraHours}
              extraChargePaise={booking.extraChargePaise}
            />
          )}

          {canCancel && (
            <Button variant="danger" size="sm" onClick={() => setCancelOpen(true)}>
              Cancel Booking
            </Button>
          )}
        </Card>

        <Card className="space-y-2">
          <h2 className="text-base font-bold text-[#14213D]">Live Map</h2>
          <p className="text-xs text-slate-600">
            {liveLoc
              ? `Live driver location updated ${formatDateTime(booking.liveLocationUpdatedAt)}`
              : 'Showing pickup location'}
          </p>
          <MapPicker
            lat={pickupLat}
            lng={pickupLng}
            secondaryPoint={
              liveLoc
                ? { lat: liveLoc.coordinates[1], lng: liveLoc.coordinates[0] }
                : {
                    lat: booking.dropLocation.coordinates[1],
                    lng: booking.dropLocation.coordinates[0],
                  }
            }
            primaryLabel="Pickup"
            secondaryLabel={liveLoc ? 'Driver Live Location' : 'Drop'}
            heightClass="h-64"
          />
        </Card>
      </div>

      {/* Rating after trip */}
      {['PAID', 'SETTLED'].includes(booking.status) && !booking.review && (
        <Card className="space-y-3">
          <h2 className="text-base font-bold text-[#14213D]">Rate Your Driver</h2>
          <div className="flex gap-2">
            {[1, 2, 3, 4, 5].map((star) => (
              <button
                key={star}
                type="button"
                onClick={() => setRating(star)}
                className={`min-h-[40px] rounded-[8px] px-3 py-1.5 text-sm font-bold ${
                  rating >= star ? 'bg-[#F4B400] text-[#14213D]' : 'bg-slate-100 text-slate-500'
                }`}
              >
                {star} ★
              </button>
            ))}
          </div>
          <Input
            label="Comment (Optional)"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Punctual and smooth driving"
          />
          <Button disabled={reviewMutation.isPending} onClick={() => reviewMutation.mutate()}>
            Submit Review
          </Button>
        </Card>
      )}

      <Modal open={cancelOpen} onClose={() => setCancelOpen(false)} title="Cancel Booking">
        <div className="space-y-4">
          <p className="text-sm text-slate-700">
            Estimated refund:{' '}
            <span className="font-bold tabular-nums text-[#14213D]">
              {formatInr(estimatedRefund)}
            </span>{' '}
            (free cancellation up to {freeCancelHours}h before pickup).
          </p>
          <Input
            label="Reason"
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="Plans changed"
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setCancelOpen(false)}>
              Keep Booking
            </Button>
            <Button
              variant="danger"
              disabled={cancelReason.trim().length < 3 || cancelMutation.isPending}
              onClick={() => cancelMutation.mutate()}
            >
              Confirm Cancel
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
