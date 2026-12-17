import express from 'express';
import cors from 'cors';
import authRoutes from './routes/auth.js';
import onboardingRoutes from './routes/onboarding.js';
import statementRoutes from './routes/statements.js';
import financeRoutes from './routes/finance.js';
import chatRoutes from './routes/chat.js';
import notificationRoutes from './routes/notifications.js';
import settingsRoutes from './routes/settings.js';
import { errorHandler, notFound } from './middleware/errors.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(cors());
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', service: 'nemo-api', time: new Date().toISOString() });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/onboarding', onboardingRoutes);
  app.use('/api/statements', statementRoutes);
  app.use('/api/finance', financeRoutes);
  app.use('/api/chat', chatRoutes);
  app.use('/api/notifications', notificationRoutes);
  app.use('/api/settings', settingsRoutes);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
