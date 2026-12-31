import { createApp } from './app.js';
import { connectDatabase } from './config/db.js';
import { ENV } from './config/env.js';
import { expireUnansweredConfirmedBookings } from './services/booking.service.js';
import { startLocationBufferFlusher } from './services/driver-location-buffer.service.js';
import { getPlatformSettings } from './services/settings.service.js';

async function bootstrap() {
  await connectDatabase();
  await getPlatformSettings();
  startLocationBufferFlusher(10000);

  const expiryTimer = setInterval(() => {
    void expireUnansweredConfirmedBookings().catch((err) => {
      console.error('Background booking expiry check failed:', err);
    });
  }, 60 * 1000);
  expiryTimer.unref();

  const app = createApp();
  app.listen(ENV.PORT, () => {
    console.log(`Jana Car Service API running on http://localhost:${ENV.PORT}`);
    console.log(`Swagger UI available at http://localhost:${ENV.PORT}/api-docs`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
