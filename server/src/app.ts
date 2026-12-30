import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Request } from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import swaggerUi from 'swagger-ui-express';
import { ENV } from './config/env.js';
import { buildSwaggerSpec } from './config/swagger.js';
import { errorMiddleware } from './middlewares/error.middleware.js';
import adminRoutes from './routes/admin.routes.js';
import authRoutes from './routes/auth.routes.js';
import bookingsRoutes from './routes/bookings.routes.js';
import customersRoutes from './routes/customers.routes.js';
import driversRoutes from './routes/drivers.routes.js';
import locationsRoutes from './routes/locations.routes.js';
import mapsRoutes from './routes/maps.routes.js';
import notificationsRoutes from './routes/notifications.routes.js';
import paymentsRoutes from './routes/payments.routes.js';
import termsRoutes from './routes/terms.routes.js';
import uploadsRoutes from './routes/uploads.routes.js';
import webhooksRoutes from './routes/webhooks.routes.js';
import { sendError, sendSuccess } from './utils/response.util.js';

export function createApp() {
  const app = express();

  const apiHelmet = helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } });
  app.use((req, res, next) => {
    if (req.path.startsWith('/api-docs')) {
      next();
      return;
    }
    apiHelmet(req, res, next);
  });
  app.use(
    cors({
      origin: ENV.CLIENT_ORIGIN,
      credentials: true,
    }),
  );
  app.use(
    express.json({
      limit: '2mb',
      verify: (req, _res, buf) => {
        (req as Request & { rawBody?: Buffer }).rawBody = buf;
      },
    }),
  );
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());
  app.use(morgan('dev'));

  const swaggerSpec = buildSwaggerSpec();
  app.get('/api-docs.json', (_req, res) => {
    res.json(swaggerSpec);
  });
  app.use(
    '/api-docs',
    swaggerUi.serve,
    swaggerUi.setup(swaggerSpec, {
      explorer: true,
      customSiteTitle: 'Jana Car Service API Docs',
      swaggerOptions: {
        persistAuthorization: true,
        withCredentials: true,
      },
    }),
  );

  app.get('/api/v1/health', (_req, res) => {
    sendSuccess(res, { status: 'ok', service: 'jana-car-service' });
  });

  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/terms', termsRoutes);
  app.use('/api/v1/webhooks', webhooksRoutes);
  app.use('/api/v1/customers', customersRoutes);
  app.use('/api/v1/drivers', driversRoutes);
  app.use('/api/v1/locations', locationsRoutes);
  app.use('/api/v1/maps', mapsRoutes);
  app.use('/api/maps', mapsRoutes);
  app.use('/api/v1/bookings', bookingsRoutes);
  app.use('/api/v1/payments', paymentsRoutes);
  app.use('/api/v1/notifications', notificationsRoutes);
  app.use('/api/v1/uploads', uploadsRoutes);
  app.use('/api/v1/admin', adminRoutes);

  app.use((_req, res) => {
    sendError(res, 'Route not found', 404, 'NOT_FOUND');
  });

  app.use(errorMiddleware);

  return app;
}
