import { createApp } from './app.js';
import { connectDatabase } from './config/db.js';
import { ENV } from './config/env.js';
import { getPlatformSettings } from './services/settings.service.js';

async function bootstrap() {
  await connectDatabase();
  await getPlatformSettings();

  const app = createApp();
  app.listen(ENV.PORT, () => {
    console.log(`Jana Car Service API running on http://localhost:${ENV.PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
