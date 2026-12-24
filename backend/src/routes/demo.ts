import { Router } from 'express';
import { authenticate, requireRoles } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { clearDemoData, getDemoStatus, seedDemoData } from '../services/demoSeedService';

const router = Router();

router.get(
  '/status',
  authenticate,
  requireRoles('administrator'),
  asyncHandler(async (_req, res) => {
    const status = await getDemoStatus();
    res.json(status);
  })
);

router.post(
  '/seed',
  authenticate,
  requireRoles('administrator'),
  asyncHandler(async (req, res) => {
    const actor = req.user!;
    const result = await seedDemoData({
      id: actor.id,
      email: actor.email,
      role: actor.role,
    });
    res.status(201).json({
      message: 'TechNova Solutions demo dataset loaded into Supabase PostgreSQL and Object Storage.',
      ...result,
    });
  })
);

router.delete(
  '/clear',
  authenticate,
  requireRoles('administrator'),
  asyncHandler(async (req, res) => {
    const actor = req.user!;
    const result = await clearDemoData({
      id: actor.id,
      email: actor.email,
      role: actor.role,
    });
    res.json({
      message: 'Demo dataset removed while preserving all non-demo organizational records.',
      ...result,
    });
  })
);

export default router;
