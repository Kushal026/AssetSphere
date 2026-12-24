import { Router } from 'express';
import { query } from '../config/db';
import { authenticate } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { calculateStraightLineDepreciation } from '../services/depreciation';

const router = Router();

interface AssetValuationRow {
  id: string;
  asset_tag: string;
  name: string;
  category: string;
  status: string;
  purchase_cost: string;
  residual_value: string;
  useful_life_years: number;
  purchase_date: string;
  warranty_expiry: string | null;
  department_id: string | null;
  department_name: string | null;
}

router.get(
  '/',
  authenticate,
  asyncHandler(async (_req, res) => {
    const [
      assetsRes,
      maintenanceStatsRes,
      upcomingListRes,
      overdueListRes,
      recentCompletedRes,
      highMaintRes,
      recentLogsRes,
    ] = await Promise.all([
      query<AssetValuationRow>(
        `SELECT a.id, a.asset_tag, a.name, a.category, a.status,
                a.purchase_cost::text, a.residual_value::text,
                a.useful_life_years, a.purchase_date::text, a.warranty_expiry::text,
                a.department_id, COALESCE(d.name, 'Unassigned') AS department_name
         FROM assets a
         LEFT JOIN departments d ON d.id = a.department_id`
      ),
      query<{
        upcoming_count: number;
        overdue_count: number;
        completed_count: number;
        completed_cost: string;
        total_cost: string;
      }>(
        `SELECT
           COUNT(*) FILTER (
             WHERE status IN ('scheduled', 'in_progress')
               AND scheduled_date >= CURRENT_DATE
               AND scheduled_date <= CURRENT_DATE + INTERVAL '30 days'
           )::int AS upcoming_count,
           COUNT(*) FILTER (
             WHERE status IN ('scheduled', 'in_progress')
               AND scheduled_date < CURRENT_DATE
           )::int AS overdue_count,
           COUNT(*) FILTER (WHERE status = 'completed')::int AS completed_count,
           COALESCE(SUM(cost) FILTER (WHERE status = 'completed'), 0)::text AS completed_cost,
           COALESCE(SUM(cost) FILTER (WHERE status != 'cancelled'), 0)::text AS total_cost
         FROM maintenance_records`
      ),
      query(
        `SELECT m.id, m.title, m.maintenance_type, m.scheduled_date::text, m.status, m.cost::float8, m.vendor,
                a.id AS asset_id, a.asset_tag, a.name AS asset_name
         FROM maintenance_records m
         JOIN assets a ON a.id = m.asset_id
         WHERE m.status IN ('scheduled', 'in_progress') AND m.scheduled_date >= CURRENT_DATE
         ORDER BY m.scheduled_date ASC
         LIMIT 5`
      ),
      query(
        `SELECT m.id, m.title, m.maintenance_type, m.scheduled_date::text, m.status, m.cost::float8, m.vendor,
                (CURRENT_DATE - m.scheduled_date)::int AS days_overdue,
                a.id AS asset_id, a.asset_tag, a.name AS asset_name
         FROM maintenance_records m
         JOIN assets a ON a.id = m.asset_id
         WHERE m.status IN ('scheduled', 'in_progress') AND m.scheduled_date < CURRENT_DATE
         ORDER BY m.scheduled_date ASC
         LIMIT 5`
      ),
      query(
        `SELECT m.id, m.title, m.maintenance_type, m.scheduled_date::text, m.completed_date::text,
                m.status, m.cost::float8, m.vendor,
                a.id AS asset_id, a.asset_tag, a.name AS asset_name
         FROM maintenance_records m
         JOIN assets a ON a.id = m.asset_id
         WHERE m.status = 'completed'
         ORDER BY COALESCE(m.completed_date, m.scheduled_date) DESC
         LIMIT 5`
      ),
      query<{
        asset_id: string;
        asset_tag: string;
        name: string;
        purchase_cost: string;
        total_spend: string;
        ticket_count: number;
      }>(
        `SELECT a.id AS asset_id, a.asset_tag, a.name, a.purchase_cost::text,
                COALESCE(SUM(m.cost), 0)::text AS total_spend,
                COUNT(m.id)::int AS ticket_count
         FROM assets a
         JOIN maintenance_records m ON m.asset_id = a.id
         WHERE a.status != 'archived' AND m.status != 'cancelled'
         GROUP BY a.id
         HAVING COALESCE(SUM(m.cost), 0) >= 1000
             OR (a.purchase_cost > 0 AND COALESCE(SUM(m.cost), 0) / a.purchase_cost >= 0.25)
         ORDER BY COALESCE(SUM(m.cost), 0) DESC
         LIMIT 4`
      ),
      query(
        `SELECT l.id, l.actor_email, l.actor_role, l.action, l.resource_type, l.resource_id,
                l.status, l.metadata, l.created_at,
                COALESCE(a.asset_tag, l.metadata->>'assetTag') AS asset_tag,
                a.name AS asset_name
         FROM activity_logs l
         LEFT JOIN assets a ON l.resource_type = 'asset' AND l.resource_id = a.id::text
         ORDER BY l.created_at DESC
         LIMIT 10`
      ),
    ]);

    const assets = assetsRes.rows;
    let totalRegistered = 0;
    let inUse = 0;
    let underMaintenance = 0;
    let retired = 0;
    let archived = 0;
    let totalPurchaseValue = 0;
    let totalCurrentBookValue = 0;

    const categoryMap = new Map<
      string,
      {
        category: string;
        count: number;
        purchaseValue: number;
        bookValue: number;
        accumulatedDepreciation: number;
      }
    >();
    const departmentMap = new Map<
      string,
      { departmentId: string | null; department: string; count: number; purchaseValue: number; bookValue: number }
    >();

    const expiringWarranties: Array<{
      id: string;
      asset_tag: string;
      name: string;
      warranty_expiry: string;
      days_remaining: number;
    }> = [];

    const approachingEndOfLife: Array<{
      id: string;
      asset_tag: string;
      name: string;
      depreciationPercent: number;
      currentBookValue: number;
      useful_life_years: number;
    }> = [];

    const todayMs = new Date().setUTCHours(0, 0, 0, 0);

    for (const asset of assets) {
      if (asset.status !== 'archived') totalRegistered++;
      if (asset.status === 'active') inUse++;
      else if (asset.status === 'in_maintenance') underMaintenance++;
      else if (asset.status === 'retired') retired++;
      else if (asset.status === 'archived') archived++;

      if (asset.status !== 'archived') {
        const dep = calculateStraightLineDepreciation({
          purchaseCost: Number(asset.purchase_cost),
          residualValue: Number(asset.residual_value),
          usefulLifeYears: asset.useful_life_years,
          purchaseDate: asset.purchase_date,
        });

        totalPurchaseValue += dep.purchaseCost;
        totalCurrentBookValue += dep.currentBookValue;

        const catEntry = categoryMap.get(asset.category) ?? {
          category: asset.category,
          count: 0,
          purchaseValue: 0,
          bookValue: 0,
          accumulatedDepreciation: 0,
        };
        catEntry.count += 1;
        catEntry.purchaseValue = Math.round((catEntry.purchaseValue + dep.purchaseCost) * 100) / 100;
        catEntry.bookValue = Math.round((catEntry.bookValue + dep.currentBookValue) * 100) / 100;
        catEntry.accumulatedDepreciation =
          Math.round((catEntry.accumulatedDepreciation + dep.accumulatedDepreciation) * 100) / 100;
        categoryMap.set(asset.category, catEntry);

        const deptKey = asset.department_id ?? 'unassigned';
        const deptName = asset.department_name || 'Unassigned';
        const deptEntry = departmentMap.get(deptKey) ?? {
          departmentId: asset.department_id,
          department: deptName,
          count: 0,
          purchaseValue: 0,
          bookValue: 0,
        };
        deptEntry.count += 1;
        deptEntry.purchaseValue = Math.round((deptEntry.purchaseValue + dep.purchaseCost) * 100) / 100;
        deptEntry.bookValue = Math.round((deptEntry.bookValue + dep.currentBookValue) * 100) / 100;
        departmentMap.set(deptKey, deptEntry);

        // Expiring warranties within next 60 days
        if (asset.warranty_expiry) {
          const expMs = new Date(asset.warranty_expiry).setUTCHours(0, 0, 0, 0);
          const daysRemaining = Math.ceil((expMs - todayMs) / (1000 * 60 * 60 * 24));
          if (daysRemaining >= 0 && daysRemaining <= 60) {
            expiringWarranties.push({
              id: asset.id,
              asset_tag: asset.asset_tag,
              name: asset.name,
              warranty_expiry: asset.warranty_expiry,
              days_remaining: daysRemaining,
            });
          }
        }

        // Active / in-maintenance assets >= 80% through depreciable useful life
        if (asset.status !== 'retired' && dep.depreciationPercent >= 80) {
          approachingEndOfLife.push({
            id: asset.id,
            asset_tag: asset.asset_tag,
            name: asset.name,
            depreciationPercent: dep.depreciationPercent,
            currentBookValue: dep.currentBookValue,
            useful_life_years: asset.useful_life_years,
          });
        }
      }
    }

    expiringWarranties.sort((a, b) => a.days_remaining - b.days_remaining);
    approachingEndOfLife.sort((a, b) => b.depreciationPercent - a.depreciationPercent);

    const roundedPurchase = Math.round(totalPurchaseValue * 100) / 100;
    const roundedBook = Math.round(totalCurrentBookValue * 100) / 100;
    const roundedAccumulated = Math.round(Math.max(0, roundedPurchase - roundedBook) * 100) / 100;
    const mStats = maintenanceStatsRes.rows[0];

    res.json({
      kpis: {
        totalRegisteredAssets: totalRegistered,
        assetsInUse: inUse,
        assetsUnderMaintenance: underMaintenance,
        retiredAssets: retired,
        archivedAssets: archived,
        upcomingMaintenance: mStats?.upcoming_count ?? 0,
        overdueMaintenance: mStats?.overdue_count ?? 0,
        completedMaintenance: mStats?.completed_count ?? 0,
        totalMaintenanceSpend: Number(mStats?.completed_cost ?? 0),
        totalAllMaintenanceSpend: Number(mStats?.total_cost ?? 0),
        totalPurchaseValue: roundedPurchase,
        totalCurrentBookValue: roundedBook,
        totalAccumulatedDepreciation: roundedAccumulated,
      },
      charts: {
        byCategory: Array.from(categoryMap.values()).sort((a, b) => b.count - a.count),
        byDepartment: Array.from(departmentMap.values()).sort((a, b) => b.count - a.count),
        byStatus: [
          { status: 'active', label: 'In Use', count: inUse },
          { status: 'in_maintenance', label: 'Maintenance', count: underMaintenance },
          { status: 'retired', label: 'Retired', count: retired },
          { status: 'archived', label: 'Archived', count: archived },
        ].filter((s) => s.count > 0),
      },
      maintenanceOverview: {
        upcomingList: upcomingListRes.rows,
        overdueList: overdueListRes.rows,
        recentCompletedList: recentCompletedRes.rows,
      },
      recentActivity: recentLogsRes.rows,
      insights: {
        expiringWarrantiesCount: expiringWarranties.length,
        expiringWarranties: expiringWarranties.slice(0, 4),
        overdueMaintenanceCount: mStats?.overdue_count ?? 0,
        overdueMaintenance: overdueListRes.rows.slice(0, 4),
        highMaintenanceSpendCount: highMaintRes.rows.length,
        highMaintenanceSpend: highMaintRes.rows.map((r) => ({
          asset_id: r.asset_id,
          asset_tag: r.asset_tag,
          name: r.name,
          total_spend: Number(r.total_spend),
          purchase_cost: Number(r.purchase_cost),
          ticket_count: r.ticket_count,
        })),
        approachingEndOfLifeCount: approachingEndOfLife.length,
        approachingEndOfLife: approachingEndOfLife.slice(0, 4),
      },
    });
  })
);

export default router;
