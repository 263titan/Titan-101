import express from 'express';
import type { Job, Device } from '@titan/common';
import type { Request, Response, Router } from 'express';

const router = express.Router();

export function createDashboardRouter(getJobs: () => Job[], getDevices: () => Device[]): Router {
  router.get('/dashboard', (_req: Request, res: Response) => {
    const jobs = getJobs();
    const devices = getDevices();
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayMs = todayStart.getTime();

    const totalJobs = jobs.length;
    const activeJobs = jobs.filter((j) => ['printing', 'cutting', 'ripping', 'preflight'].includes(j.status)).length;
    const completedToday = jobs.filter(
      (j) => j.status === 'completed' && j.completedAt && new Date(j.completedAt).getTime() >= todayMs,
    ).length;
    const devicesOnline = devices.filter((d) => d.status.state !== 'offline').length;
    const totalDevices = devices.length;

    const completedJobs = jobs.filter((j) => j.status === 'completed' && j.cost);
    const totalRevenueCents = completedJobs.reduce((sum, j) => sum + (j.cost?.totalCostCents ?? 0), 0);
    const totalInkCostCents = completedJobs.reduce((sum, j) => sum + (j.cost?.inkCostCents ?? 0), 0);

    const jobsWithTime = completedJobs.filter((j) => j.startedAt && j.completedAt);
    const avgJobTimeMinutes =
      jobsWithTime.length > 0
        ? jobsWithTime.reduce((sum, j) => {
            const ms = new Date(j.completedAt!).getTime() - new Date(j.startedAt!).getTime();
            return sum + ms / 60000;
          }, 0) / jobsWithTime.length
        : 0;

    const terminatedJobs = jobs.filter((j) => ['completed', 'failed', 'cancelled'].includes(j.status));
    const completedCount = jobs.filter((j) => j.status === 'completed').length;
    const completionRate = terminatedJobs.length > 0 ? completedCount / terminatedJobs.length : 0;

    res.json({
      totalJobs,
      activeJobs,
      completedToday,
      devicesOnline,
      totalDevices,
      totalRevenueCents,
      avgJobTimeMinutes: Math.round(avgJobTimeMinutes * 10) / 10,
      completionRate: Math.round(completionRate * 1000) / 10,
      totalInkCostCents,
    });
  });

  return router;
}
