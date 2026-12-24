import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import assetsRouter from './routes/assets';
import authRouter from './routes/auth';
import backupsRouter from './routes/backups';
import cloudRouter from './routes/cloud';
import dashboardRouter from './routes/dashboard';
import demoRouter from './routes/demo';
import departmentsRouter from './routes/departments';
import documentsRouter from './routes/documents';
import lifecycleRouter from './routes/lifecycle';
import logsRouter from './routes/logs';
import maintenanceRouter from './routes/maintenance';
import usersRouter from './routes/users';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) {
          callback(null, true);
          return;
        }
        if (env.corsOrigins.includes('*') || env.corsOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(new Error(`CORS origin blocked: ${origin}`));
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true }));

  app.get('/', (_req, res) => {
    res.json({
      name: 'AssetSphere Cloud API',
      version: '1.0.0',
      healthEndpoint: '/api/v1/health',
    });
  });

  app.use('/api/v1', cloudRouter);
  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/dashboard', dashboardRouter);
  app.use('/api/v1/assets', assetsRouter);
  app.use('/api/v1/lifecycle', lifecycleRouter);
  app.use('/api/v1/maintenance', maintenanceRouter);
  app.use('/api/v1/departments', departmentsRouter);
  app.use('/api/v1/users', usersRouter);
  app.use('/api/v1/documents', documentsRouter);
  app.use('/api/v1/backups', backupsRouter);
  app.use('/api/v1/logs', logsRouter);
  app.use('/api/v1/demo', demoRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

const app = createApp();
export default app;
