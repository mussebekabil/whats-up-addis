import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { config } from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Load environment variables FIRST, before any other imports
config({ path: join(__dirname, '../../../.env') });

import { register } from 'tsconfig-paths';

register({
  baseUrl: join(__dirname, '..'),
  paths: {
    '@whats-up-addis/database': ['../../packages/database/src/client.ts'],
    '@whats-up-addis/shared': ['../../packages/shared/src/index.ts'],
  },
});

import express from 'express';
import { toNodeHandler } from 'better-auth/node';
import cors from 'cors';
import helmet from 'helmet';
import { prisma } from '@whats-up-addis/database';
import { auth } from './auth.js';
import { authLimiter } from './middleware/rate-limit.js';
import { errorHandler } from './middleware/error-handler.js';
import { notFoundHandler } from './middleware/not-found.js';
import healthRoutes from './routes/health.routes.js';
import authRoutes from './routes/auth.routes.js';
import eventRoutes from './routes/event.routes.js';
import categoryRoutes from './routes/category.routes.js';
import adminRoutes from './routes/admin.routes.js';
import commentRoutes from './routes/comment.routes.js';
import ratingRoutes from './routes/rating.routes.js';
import uploadRoutes from './routes/upload.routes.js';
import contactRoutes from './routes/contact.routes.js';
import usersRoutes from './routes/users.routes.js';
import placeRoutes from './routes/place.routes.js';

const app = express();
const PORT = process.env.API_PORT || 3001;

// Trust proxy - required for Railway and other cloud platforms
// In production, trust the first proxy (the load balancer/reverse proxy)
// In development, don't trust any proxies
const isProduction = process.env.NODE_ENV === 'production';
app.set('trust proxy', isProduction ? 1 : false);

// Middleware
app.use(helmet());
app.use(cors());

// Better Auth (sign-up/sign-in/sign-out/get-session/admin). It reads the raw
// request body, so it must be mounted BEFORE express.json(). Sign-in and
// sign-up are rate limited. The legacy JWT routes under the same prefix
// (register, login, logout, me, users) are skipped here and still handled
// by authRoutes below until subtask 02 switches the routes over.
const legacyAuthPaths = new Set([
  '/register',
  '/login',
  '/logout',
  '/me',
  '/users',
]);
const betterAuthHandler = toNodeHandler(auth);
app.use('/api/auth/sign-in', authLimiter);
app.use('/api/auth/sign-up', authLimiter);
app.all('/api/auth/{*splat}', (req, res, next) => {
  const subPath = req.path.replace(/^\/api\/auth/, '');
  if (legacyAuthPaths.has(subPath)) return next();
  return betterAuthHandler(req, res);
});

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Health check routes (no /api prefix for standard health endpoints)
app.use('/', healthRoutes);

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/events', eventRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/upload', uploadRoutes);
app.use('/api', commentRoutes);
app.use('/api', ratingRoutes);
app.use('/api/contact', contactRoutes);
app.use('/api/places', placeRoutes);

// Error handlers
app.use(notFoundHandler);
app.use(errorHandler);

const server = app.listen(PORT, () => {
  console.log(`🚀 API server running on http://localhost:${PORT}`);
});

// Graceful shutdown
const gracefulShutdown = async (signal: string) => {
  console.log(`${signal} received, closing connections...`);
  try {
    await prisma.$disconnect();
    console.log('Database connection closed');
  } catch (error) {
    console.error('Error disconnecting from database:', error);
  }
  server.close(() => {
    console.log('HTTP server closed');
    process.exit(0);
  });
};

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
