import express from 'express';
import type { Job, Device } from '@titan/common';
import type { Request, Response, Router } from 'express';

const router = express.Router();

export function createReportsRouter(getJobs: () => Job[], getDevices: () => Device[]): Router {
  router.get('/production', (req: Request, res: Response) => {
    const dateFrom = req.query['dateFrom'] as string | undefined;
    const dateTo = req.query['dateTo'] as string | undefined;

    let jobs = getJobs();

    if (dateFrom) {
      const from = new Date(dateFrom).getTime();
      jobs = jobs.filter((j) => new Date(j.createdAt).getTime() >= from);
    }
    if (dateTo) {
      const to = new Date(dateTo).getTime();
      jobs = jobs.filter((j) => new Date(j.createdAt).getTime() <= to);
    }

    const completed = jobs.filter((j) => j.status === 'completed');
    const failed = jobs.filter((j) => j.status === 'failed');
    const cancelled = jobs.filter((j) => j.status === 'cancelled');

    const totalMaterialCost = completed.reduce((s, j) => s + (j.cost?.materialCostCents ?? 0), 0);
    const totalInkCost = completed.reduce((s, j) => s + (j.cost?.inkCostCents ?? 0), 0);
    const totalLabourCost = completed.reduce((s, j) => s + (j.cost?.labourCostCents ?? 0), 0);
    const totalRevenue = completed.reduce((s, j) => s + (j.cost?.totalCostCents ?? 0), 0);

    const byType = {
      print: jobs.filter((j) => j.type === 'print').length,
      cut: jobs.filter((j) => j.type === 'cut').length,
      'print-and-cut': jobs.filter((j) => j.type === 'print-and-cut').length,
    };

    const byStatus = {
      completed: completed.length,
      failed: failed.length,
      cancelled: cancelled.length,
      active: jobs.filter((j) => ['printing', 'cutting', 'ripping', 'preflight'].includes(j.status)).length,
      queued: jobs.filter((j) => j.status === 'queued' || j.status === 'draft').length,
    };

    res.json({
      period: { from: dateFrom ?? null, to: dateTo ?? null },
      totalJobs: jobs.length,
      byType,
      byStatus,
      costBreakdown: {
        materialCents: totalMaterialCost,
        inkCents: totalInkCost,
        labourCents: totalLabourCost,
        totalCents: totalRevenue,
        currency: 'USD',
      },
    });
  });

  router.get('/efficiency', (req: Request, res: Response) => {
    const dateFrom = req.query['dateFrom'] as string | undefined;
    const dateTo = req.query['dateTo'] as string | undefined;

    let jobs = getJobs();

    if (dateFrom) {
      const from = new Date(dateFrom).getTime();
      jobs = jobs.filter((j) => new Date(j.createdAt).getTime() >= from);
    }
    if (dateTo) {
      const to = new Date(dateTo).getTime();
      jobs = jobs.filter((j) => new Date(j.createdAt).getTime() <= to);
    }

    const completed = jobs.filter((j) => j.status === 'completed' && j.startedAt && j.completedAt);

    const durations = completed.map((j) => new Date(j.completedAt!).getTime() - new Date(j.startedAt!).getTime());
    const avgJobTimeMs = durations.length > 0 ? durations.reduce((a, b) => a + b, 0) / durations.length : 0;

    const totalDays = Math.max(1, Math.ceil((Date.now() - new Date(jobs[jobs.length - 1]?.createdAt ?? Date.now()).getTime()) / 86400000));
    const throughputPerDay = completed.length / totalDays;

    const devices = getDevices();
    const busyDevices = devices.filter((d) => d.status.state === 'busy').length;
    const onlineDevices = devices.filter((d) => d.status.state !== 'offline').length;
    const utilization = onlineDevices > 0 ? (busyDevices / onlineDevices) * 100 : 0;

    const avgInkCostPerJob = completed.length > 0
      ? completed.reduce((s, j) => s + (j.cost?.inkCostCents ?? 0), 0) / completed.length
      : 0;

    res.json({
      period: { from: dateFrom ?? null, to: dateTo ?? null },
      avgJobTimeMinutes: Math.round((avgJobTimeMs / 60000) * 10) / 10,
      throughputPerDay: Math.round(throughputPerDay * 10) / 10,
      utilizationPercent: Math.round(utilization * 10) / 10,
      avgInkCostPerJobCents: Math.round(avgInkCostPerJob),
      jobsAnalyzed: completed.length,
    });
  });

  return router;
}
