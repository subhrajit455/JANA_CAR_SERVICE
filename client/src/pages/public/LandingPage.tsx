import { Car, CheckCircle2, ShieldCheck, Smartphone } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button, Card, NumberPlate } from '@/components/ui/Primitives';

export function LandingPage() {
  return (
    <div className="min-h-screen bg-[#F6F7F9] text-[#14213D]">
      <header className="border-b border-[#14213D] bg-[#14213D] text-white">
        <div className="mx-auto flex max-w-[1200px] items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2.5">
            <img
              src="/images/jana-logo.jpg"
              alt="Jana Car Service logo"
              className="h-10 w-10 rounded-[10px] border border-white/20 object-cover shadow-xs"
            />
            <div>
              <p className="text-base font-bold leading-tight tracking-tight">Jana Car Service</p>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#F4B400]">
                Verified Chauffeurs
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link
              to="/terms/customer"
              className="hidden px-3 py-2 text-sm text-white/80 hover:text-white sm:inline-block"
            >
              Terms
            </Link>
            <Link to="/login">
              <Button size="sm" variant="primary">
                Sign In
              </Button>
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1200px] space-y-12 px-4 py-10 sm:py-16">
        <section className="grid items-center gap-8 lg:grid-cols-2">
          <div className="space-y-5">
            <NumberPlate value="YOUR CAR • OUR DRIVER" variant="otp" />
            <h1 className="text-3xl font-bold leading-tight text-[#14213D] sm:text-4xl">
              Verified chauffeurs on demand for your own car.
            </h1>
            <p className="text-base text-slate-600">
              Book trusted, KYC-verified drivers for single trips, round trips, or hourly city
              errands. Lock your fare upfront, pay a small advance online, and settle the rest
              directly after your ride.
            </p>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Link to="/login" className="w-full sm:w-auto">
                <Button size="lg" className="w-full sm:w-auto">
                  Book a Driver
                </Button>
              </Link>
              <Link to="/register/driver" className="w-full sm:w-auto">
                <Button size="lg" variant="secondary" className="w-full sm:w-auto">
                  Drive with Jana
                </Button>
              </Link>
            </div>
          </div>

          <Card className="space-y-4 border-slate-200 p-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <span className="text-sm font-semibold text-[#14213D]">Trip Protection Built-In</span>
              <NumberPlate value="WB02AB1011" variant="car" />
            </div>
            <div className="space-y-3 text-sm text-slate-700">
              <div className="flex items-start gap-3">
                <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#1E7F4F]" />
                <span>Aadhaar, PAN &amp; Driving Licence verified by Jana Admin before going live.</span>
              </div>
              <div className="flex items-start gap-3">
                <Smartphone className="mt-0.5 h-5 w-5 shrink-0 text-[#14213D]" />
                <span>Dual OTP verification: start OTP at pickup and cash OTP for cash settlements.</span>
              </div>
              <div className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#1E7F4F]" />
                <span>Clear price breakdown: locked total, 10–20% advance online, balance after trip.</span>
              </div>
            </div>
          </Card>
        </section>

        <section className="space-y-5">
          <h2 className="text-2xl font-bold text-[#14213D]">How Jana Works in 3 Steps</h2>
          <div className="grid gap-4 md:grid-cols-3">
            <Card className="space-y-2">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] bg-[#F4B400] font-bold text-[#14213D]">
                1
              </span>
              <h3 className="text-base font-semibold text-[#14213D]">Pick Route &amp; Trip Type</h3>
              <p className="text-sm text-slate-600">
                Choose Single, Round, or Hourly booking, mark pickup and drop on the map, and pick
                your car.
              </p>
            </Card>
            <Card className="space-y-2">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] bg-[#F4B400] font-bold text-[#14213D]">
                2
              </span>
              <h3 className="text-base font-semibold text-[#14213D]">Pay Advance &amp; Verify OTP</h3>
              <p className="text-sm text-slate-600">
                Confirm your driver by paying the advance online. Share the Start OTP when your
                driver arrives.
              </p>
            </Card>
            <Card className="space-y-2">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] bg-[#F4B400] font-bold text-[#14213D]">
                3
              </span>
              <h3 className="text-base font-semibold text-[#14213D]">End Trip &amp; Pay Balance</h3>
              <p className="text-sm text-slate-600">
                Review any extra hours at trip end and pay the remaining balance via UPI QR or Cash
                OTP.
              </p>
            </Card>
          </div>
        </section>

        <section className="flex flex-wrap items-center justify-between gap-4 rounded-[8px] border border-slate-200 bg-white p-6">
          <div className="flex items-center gap-3">
            <Car className="h-6 w-6 text-[#14213D]" />
            <div>
              <p className="font-semibold text-[#14213D]">Ready to book or drive?</p>
              <p className="text-sm text-slate-600">Quick mobile OTP sign-in for car owners.</p>
            </div>
          </div>
          <div className="flex gap-3">
            <Link to="/login">
              <Button>Customer OTP Login</Button>
            </Link>
            <Link to="/register/driver">
              <Button variant="outline">Apply as Driver</Button>
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
