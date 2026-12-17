import crypto from 'node:crypto';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import express, { Router } from 'express';
import helmet from 'helmet';
import './types.js';
import { config } from './config.js';
import { errorHandler, HttpError } from './lib/http.js';
import { auditStaffMutations, authenticate, requireStaff } from './middleware/auth.js';
import { authRouter } from './routes/auth.js';
import { catalogRouter } from './routes/catalog.js';
import { customerRouter } from './routes/customer.js';
import { adminRouter } from './routes/staff/admin.js';
import { applicationsRouter } from './routes/staff/applications.js';
import { inquiriesRouter } from './routes/staff/inquiries.js';
import { inventoryRouter } from './routes/staff/inventory.js';
import { tradeInsRouter } from './routes/staff/tradeins.js';
import { usersRouter } from './routes/staff/users.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', config.trustProxy);
  app.disable('x-powered-by');
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'same-site' } }));
  app.use((req, res, next) => {
    req.id = crypto.randomUUID();
    res.setHeader('X-Request-Id', req.id);
    next();
  });
  app.use(express.json({ limit: '200kb' }));
  app.use(cookieParser());

  // CSRF defence for cookie sessions: state-changing API calls must come from our own origin.
  app.use('/api', (req, _res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const origin = req.get('origin');
    if (origin && origin !== config.clientOrigin && !(origin.startsWith('http://localhost:') && !config.isProduction)) {
      return next(new HttpError(403, 'bad_origin', 'Request origin not allowed.'));
    }
    if (!req.get('x-requested-with')) return next(new HttpError(403, 'bad_origin', 'Missing request header.'));
    next();
  });

  // Public vehicle photos uploaded by staff. Customer documents are never served statically.
  app.use('/media/vehicles', express.static(path.join(config.uploadDir, 'vehicles'), { fallthrough: false, maxAge: '7d' }));

  app.use('/api', authenticate);
  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.use('/api/auth', authRouter);
  app.use('/api', catalogRouter);
  app.use('/api/me', customerRouter);

  // Staff workspace: one gate for every route underneath, then per-route permissions.
  const staff = Router();
  staff.use(requireStaff, auditStaffMutations);
  staff.use('/', adminRouter);
  staff.use('/inventory', inventoryRouter);
  staff.use('/inquiries', inquiriesRouter);
  staff.use('/applications', applicationsRouter);
  staff.use('/trade-ins', tradeInsRouter);
  staff.use('/users', usersRouter);
  app.use('/api/staff', staff);

  app.use('/api', (_req, _res, next) => next(new HttpError(404, 'not_found', 'No such endpoint.')));
  app.use(errorHandler);
  return app;
}
