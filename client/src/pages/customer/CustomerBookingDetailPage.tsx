import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, KeyRound, Lock, Phone, ShieldCheck, Star } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { MapPicker } from '@/components/shared/MapPicker';
import {
  Avatar,
  BottomSheet,
  Button,
  Card,
  ErrorAlert,
  Input,
  LoadingSpinner,
  NumberPlate,
  PriceBreakdown,
  StatusBadge,
  Stepper,
} from '@/components/ui/Primitives';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { api, extractApiError, getPrivateUploadUrl } from '@/services/api';
import type { AppNotification, Booking, PlatformSettings } from '@/types/api.types';
import { formatDateTime, formatInr } from '@/utils/format';

interface RazorpaySuccessPayload {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayFailedPayload {
  error?: {
    description?: string;
    reason?: string;
    metadata?: {
      order_id?: string;
      payment_id?: string;
    };
  };
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
      on: (event: string, callback: (payload: RazorpayFailedPayload) => void) => void;
    };
  }
}

function loadRazorpayCheckoutScript(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

const TIMELINE_STEPS = ['Confirmed', 'Accepted', 'Started', 'Ended', 'Paid'];

function getTimelineIndex(status: Booking['status']): number {
  if (status === 'CONFIRMED') return 0;
  if (status === 'ACCEPTED') return 1;
  if (status === 'STARTED') return 2;
  if (status === 'ENDED') return 3;
  if (status === 'PAID' || status === 'SETTLED') return TIMELINE_STEPS.length;
  return -1;
}

export function CustomerBookingDetailPage() {
  const { bookingId } = useParams<{ bookingId: string }>();
  const queryClient = useQueryClient();
  const { user } = useAuth();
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

  const { data: notifData } = useQuery({
    queryKey: ['notifications'],
    enabled: booking?.status === 'ENDED',
    queryFn: async () => {
      const res = await api.get<{
        success: boolean;
        data: { items: AppNotification[]; unreadCount: number };
      }>('/notifications');
      return res.data.data;
    },
    refetchInterval: booking?.status === 'ENDED' ? 5000 : false,
  });

  const activeCashOtpMatch = (() => {
    if (booking?.status !== 'ENDED' || !notifData?.items) return null;
    const fiveMinAgo = Date.now() - 5 * 60 * 1000;
    const row = notifData.items.find(
      (n) =>
        n.bookingId === booking._id &&
        n.title.toLowerCase().includes('cash payment confirmation otp') &&
        new Date(n.createdAt).getTime() >= fiveMinAgo,
    );
    const codeMatch = row?.message.match(/\b(\d{6})\b/);
    return codeMatch ? codeMatch[1] : null;
  })();

  const advancePayMutation = useMutation({
    mutationFn: async (simulateSuccess: boolean) => {
      if (!booking) return;
      setPaymentModeState('pending');
      const orderRes = await api.post<{
        success: boolean;
        data: {
          orderId: string;
          amountPaise: number;
          currency: string;
          keyId: string;
          provider: string;
          bookingCode: string;
        };
      }>('/payments/orders', { bookingId: booking._id });

      const { orderId, amountPaise, currency, keyId, provider, bookingCode } = orderRes.data.data;

      if (provider === 'razorpay' && simulateSuccess) {
        const loaded = await loadRazorpayCheckoutScript();
        if (!loaded || !window.Razorpay) {
          throw new Error('Unable to load Razorpay Checkout SDK');
        }
        await new Promise<void>((resolve, reject) => {
          let settled = false;
          const rzp = new window.Razorpay!({
            key: keyId,
            amount: amountPaise,
            currency,
            name: 'Jana Car Service',
            description: `Advance for ${bookingCode}`,
            order_id: orderId,
            prefill: {
              name: user?.name ?? '',
              email: user?.email ?? '',
              contact: user?.phone ?? '',
            },
            theme: {
              color: '#14213D',
            },
            handler: async (response: RazorpaySuccessPayload) => {
              try {
                await api.post('/payments/verify', {
                  bookingId: booking._id,
                  razorpay_order_id: response.razorpay_order_id,
                  razorpay_payment_id: response.razorpay_payment_id,
                  razorpay_signature: response.razorpay_signature,
                });
                settled = true;
                resolve();
              } catch (err) {
                settled = true;
                reject(err);
              }
            },
            modal: {
              ondismiss: () => {
                if (!settled) {
                  reject(new Error('Razorpay checkout closed before completing payment.'));
                }
              },
            },
          });

          rzp.on('payment.failed', (failureRes) => {
            if (settled) return;
            settled = true;
            setPaymentModeState('failed');
            const reason =
              failureRes.error?.description ||
              failureRes.error?.reason ||
              'Payment failed in Razorpay Checkout';
            void api
              .post('/payments/failed', {
                bookingId: booking._id,
                orderId: failureRes.error?.metadata?.order_id || orderId,
                paymentId: failureRes.error?.metadata?.payment_id,
                reason,
              })
              .finally(() => {
                reject(new Error(reason));
              });
          });

          rzp.open();
        });
        return;
      }

      // Mock checkout: trigger signed/mock webhook just like Razorpay Checkout callback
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
    <div className="mx-auto max-w-4xl space-y-4 pb-6">
      {/* Compact App Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <Link
            to="/customer/bookings"
            aria-label="Back to All Bookings"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border border-slate-200 bg-white text-[#14213D] shadow-2xs transition hover:bg-slate-50"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="min-w-0">
            <h1 className="truncate text-lg font-bold leading-tight text-[#14213D] sm:text-xl">
              {booking.bookingCode}
            </h1>
            <p className="truncate text-xs text-slate-500">
              <span className="font-semibold uppercase">{booking.tripType}</span> •{' '}
              {formatDateTime(booking.startTime)}
            </p>
          </div>
        </div>

        <div className="shrink-0">
          <StatusBadge status={booking.status} />
        </div>
      </div>

      {errorMsg && <ErrorAlert message={errorMsg} />}

      <Card className="space-y-4 rounded-[14px] border-slate-200/90 p-4 shadow-xs">
        {booking.carId && (
          <div
            className={`flex items-center justify-between gap-2 ${
              timelineIdx >= 0 ? 'border-b border-slate-100 pb-3' : ''
            }`}
          >
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-[#14213D]">
                {booking.carId.make} {booking.carId.modelName}
              </p>
              <p className="text-xs capitalize text-slate-500">
                {booking.carId.fuel} • {booking.carId.transmission}
              </p>
            </div>
            <NumberPlate value={booking.carId.registrationNumber} />
          </div>
        )}

        {timelineIdx >= 0 && <Stepper steps={TIMELINE_STEPS} currentStep={timelineIdx} />}

        {booking.otpCode && ['CONFIRMED', 'ACCEPTED', 'STARTED'].includes(booking.status) && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-[#14213D]/20 bg-[#F6F7F9] p-3.5">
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
        <Card className="space-y-4 rounded-[14px] border-[#F4B400] p-4 shadow-xs sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[#14213D]">Pay Advance Online to Confirm</h2>
          </div>
          <PriceBreakdown
            totalPaise={booking.totalPaise}
            advancePaise={booking.advancePaise}
            balancePaise={booking.balancePaise}
          />
          {paymentModeState === 'failed' && (
            <ErrorAlert message="Previous advance payment failed. Please retry below." />
          )}
          <div className="flex flex-col gap-2.5 sm:flex-row">
            <Button
              size="lg"
              className="w-full rounded-[10px] bg-[#1E7F4F] font-bold text-white shadow-xs hover:bg-[#17663f] disabled:bg-[#1E7F4F]/50 sm:flex-1"
              disabled={advancePayMutation.isPending}
              onClick={() => advancePayMutation.mutate(true)}
            >
              <Lock className="h-4 w-4" />
              {advancePayMutation.isPending
                ? 'Processing...'
                : `Pay ₹${
                    booking.advancePaise % 100 === 0
                      ? (booking.advancePaise / 100).toLocaleString('en-IN')
                      : (booking.advancePaise / 100).toLocaleString('en-IN', {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })
                  }`}
            </Button>
            {settings?.paymentProvider === 'mock' && (
              <Button
                variant="outline"
                className="w-full border-slate-200 text-slate-600 hover:bg-slate-50 sm:w-auto"
                disabled={advancePayMutation.isPending}
                onClick={() => advancePayMutation.mutate(false)}
              >
                Simulate Failed Payment
              </Button>
            )}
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
            <div className="flex flex-col justify-center rounded-[10px] border border-slate-200 bg-white p-4 text-sm space-y-3">
              <p className="font-semibold text-[#14213D]">Paying by Cash?</p>
              <p className="text-xs text-slate-600">
                Hand {formatInr(booking.balancePaise)} in cash to your driver. When the driver taps
                &ldquo;Cash Received&rdquo;, your 6-digit Cash OTP appears right here (valid 5 min).
              </p>
              {activeCashOtpMatch && (
                <div className="flex items-center justify-between gap-3 rounded-[8px] border border-[#F4B400] bg-[#F4B400]/15 p-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#14213D]">
                    <KeyRound className="h-4 w-4 shrink-0" />
                    <span>Active Cash OTP</span>
                  </div>
                  <NumberPlate value={activeCashOtpMatch} variant="otp" />
                </div>
              )}
            </div>
          </div>
        </Card>
      )}

      {/* Driver card & live map */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="space-y-3 rounded-[12px] border-slate-200/90 shadow-xs">
          <h2 className="text-base font-bold text-[#14213D]">Driver &amp; Route</h2>
          <div className="flex items-center gap-3">
            <Avatar
              name={booking.driver?.name}
              src={getPrivateUploadUrl(booking.driver?.photoPath)}
              size="lg"
            />
            <div>
              <p className="flex items-center gap-1 font-semibold text-[#14213D]">
                <span>{booking.driver?.name}</span>
                <ShieldCheck className="h-4 w-4 text-[#1E7F4F]" />
              </p>
              {booking.driver?.phone ? (
                <a
                  href={`tel:${booking.driver.phone}`}
                  className="mt-0.5 inline-flex items-center gap-1 text-sm font-medium text-[#1E7F4F] underline-offset-2 hover:underline"
                >
                  <Phone className="h-3.5 w-3.5" />
                  {booking.driver.phone} • Licence Verified
                </a>
              ) : booking.status === 'PENDING_PAYMENT' ? (
                <p className="text-xs text-slate-500">Driver phone unlocks after advance payment.</p>
              ) : null}
            </div>
          </div>

          <div className="flex items-stretch gap-2.5 rounded-[10px] bg-[#F6F7F9] p-3 text-xs">
            <div className="flex flex-col items-center py-1">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#1E7F4F]" />
              <span className="my-1 flex-1 border-l-2 border-dashed border-slate-300" />
              <span className="h-2.5 w-2.5 shrink-0 rounded-[2px] bg-[#E11D48]" />
            </div>
            <div className="min-w-0 flex-1 space-y-2">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Pickup
                </p>
                <p className="font-medium text-[#14213D]">{booking.pickupAddress}</p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Drop
                </p>
                <p className="font-medium text-[#14213D]">{booking.dropAddress}</p>
              </div>
            </div>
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
            {liveLoc && booking.liveLocationUpdatedAt
              ? `Live driver location updated ${formatDateTime(booking.liveLocationUpdatedAt)}`
              : 'Showing trip route'}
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
        <Card className="space-y-4 rounded-[14px] border-slate-200/90 p-4 shadow-xs sm:p-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <Avatar
                name={booking.driver?.name}
                src={getPrivateUploadUrl(booking.driver?.photoPath)}
                size="sm"
              />
              <div className="min-w-0">
                <h2 className="text-base font-bold text-[#14213D]">Rate Your Driver</h2>
                <p className="truncate text-xs text-slate-500">
                  How was your trip with {booking.driver?.name ?? 'your driver'}?
                </p>
              </div>
            </div>
            <span className="shrink-0 rounded-full bg-[#F4B400]/20 px-2.5 py-1 text-xs font-bold text-[#14213D]">
              {rating}/5 ·{' '}
              {rating === 5
                ? 'Excellent'
                : rating === 4
                  ? 'Great'
                  : rating === 3
                    ? 'Good'
                    : rating === 2
                      ? 'Fair'
                      : 'Poor'}
            </span>
          </div>

          <div
            role="radiogroup"
            aria-label="Driver star rating"
            className="flex items-center justify-between gap-1 rounded-[12px] border border-slate-200/80 bg-[#F6F7F9] px-3 py-2 sm:justify-start sm:gap-3"
          >
            {[1, 2, 3, 4, 5].map((star) => {
              const active = rating >= star;
              return (
                <button
                  key={star}
                  type="button"
                  role="radio"
                  aria-checked={rating === star}
                  aria-label={`${star} star${star > 1 ? 's' : ''}`}
                  onClick={() => setRating(star)}
                  className="flex h-11 w-11 items-center justify-center rounded-full transition hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14213D]"
                >
                  <Star
                    className={`h-7 w-7 transition ${
                      active
                        ? 'fill-[#F4B400] text-[#F4B400] drop-shadow-2xs'
                        : 'text-slate-300 hover:text-slate-400'
                    }`}
                  />
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {['On time', 'Smooth driving', 'Polite', 'Safe & careful'].map((tag) => {
              const selected = comment.toLowerCase().includes(tag.toLowerCase());
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() =>
                    setComment((prev) => {
                      const trimmed = prev.trim();
                      if (trimmed.toLowerCase().includes(tag.toLowerCase())) return prev;
                      return trimmed ? `${trimmed}, ${tag}` : tag;
                    })
                  }
                  className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                    selected
                      ? 'border-[#14213D] bg-[#14213D] text-white'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-[#14213D]/40 hover:text-[#14213D]'
                  }`}
                >
                  + {tag}
                </button>
              );
            })}
          </div>

          <Input
            label="Comment (Optional)"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Share a quick note about your ride..."
          />

          <Button
            className="w-full sm:w-auto"
            disabled={reviewMutation.isPending}
            onClick={() => reviewMutation.mutate()}
          >
            {reviewMutation.isPending ? 'Submitting...' : 'Submit Review'}
          </Button>
        </Card>
      )}

      {booking.review && (
        <Card className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border-[#1E7F4F]/25 bg-[#1E7F4F]/5 p-4">
          <div className="space-y-0.5">
            <p className="text-sm font-bold text-[#14213D]">Thanks for rating this ride</p>
            {booking.review.comment && (
              <p className="text-xs text-slate-600">&ldquo;{booking.review.comment}&rdquo;</p>
            )}
          </div>
          <div className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 text-xs font-bold text-[#14213D] shadow-2xs border border-slate-200">
            <Star className="h-3.5 w-3.5 fill-[#F4B400] text-[#F4B400]" />
            <span>{booking.review.rating} / 5</span>
          </div>
        </Card>
      )}

      <BottomSheet open={cancelOpen} onClose={() => setCancelOpen(false)} title="Cancel Booking">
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
      </BottomSheet>
    </div>
  );
}
