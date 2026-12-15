import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  private range(from?: string, to?: string) {
    const gte = from ? new Date(from) : undefined;
    const lte = to ? new Date(to + 'T23:59:59') : undefined;
    return gte || lte ? { ...(gte ? { gte } : {}), ...(lte ? { lte } : {}) } : undefined;
  }

  async getDeliverySummary(from?: string, to?: string) {
    const dateRange = this.range(from, to);
    const where = dateRange ? { createdAt: dateRange } : {};

    const [total, byStatus, byDay] = await Promise.all([
      this.prisma.package.count({ where }),
      this.prisma.package.groupBy({ by: ['status'], where, _count: { _all: true } }),
      this.prisma.$queryRaw<Array<{ date: string; delivered: number; failed: number }>>`
        SELECT to_char(date_trunc('day', "createdAt"), 'YYYY-MM-DD') AS "date",
          COUNT(*) FILTER (WHERE "status" = 'DELIVERED')::int AS "delivered",
          COUNT(*) FILTER (WHERE "status" IN ('DELIVERY_ATTEMPTED', 'FAILED', 'RETURNED'))::int AS "failed"
        FROM "package_status_events"
        WHERE (${dateRange?.gte ?? null}::timestamp IS NULL OR "createdAt" >= ${dateRange?.gte ?? null}::timestamp)
          AND (${dateRange?.lte ?? null}::timestamp IS NULL OR "createdAt" <= ${dateRange?.lte ?? null}::timestamp)
        GROUP BY date_trunc('day', "createdAt")
        ORDER BY date_trunc('day', "createdAt")
      `,
    ]);

    const totalDelivered = byStatus.find((status) => status.status === 'DELIVERED')?._count._all ?? 0;
    const successRate = total > 0 ? Math.round((totalDelivered / total) * 100) : 0;

    return {
      total,
      totalDelivered,
      successRate,
      byDay: byDay.map((row) => ({ ...row, date: new Date(`${row.date}T00:00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) })),
      byStatus: byStatus.map((s) => ({ name: s.status.replace(/_/g, ' '), value: s._count._all })),
    };
  }

  async getRevenue(from?: string, to?: string) {
    const dateRange = this.range(from, to);
    const receipts = await this.prisma.$queryRaw<Array<{ day: Date; method: string; amount: unknown; count: number }>>`
      WITH receipts AS (
        SELECT "paymentDate" AS date, "method"::text AS method, "amount"
        FROM "payments" WHERE "status" = 'COMPLETED'
          AND (${dateRange?.gte ?? null}::timestamp IS NULL OR "paymentDate" >= ${dateRange?.gte ?? null}::timestamp)
          AND (${dateRange?.lte ?? null}::timestamp IS NULL OR "paymentDate" <= ${dateRange?.lte ?? null}::timestamp)
        UNION ALL
        SELECT "recordedAt" AS date, "method"::text AS method, "amount"
        FROM "invoice_payments"
          WHERE (${dateRange?.gte ?? null}::timestamp IS NULL OR "recordedAt" >= ${dateRange?.gte ?? null}::timestamp)
            AND (${dateRange?.lte ?? null}::timestamp IS NULL OR "recordedAt" <= ${dateRange?.lte ?? null}::timestamp)
      )
      SELECT date_trunc('day', date) AS day, method, SUM(amount) AS amount, COUNT(*)::int AS count
      FROM receipts GROUP BY date_trunc('day', date), method ORDER BY day
    `;
    const dayMap = new Map<string, number>();
    const methodMap = new Map<string, number>();
    let total = 0;
    let transactionCount = 0;
    for (const receipt of receipts) {
      const amount = Number(receipt.amount);
      const day = new Date(receipt.day).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
      dayMap.set(day, (dayMap.get(day) ?? 0) + amount);
      methodMap.set(receipt.method, (methodMap.get(receipt.method) ?? 0) + amount);
      total += amount;
      transactionCount += Number(receipt.count);
    }

    return {
      total,
      transactionCount,
      byDay: [...dayMap].map(([date, amount]) => ({ date, amount })),
      byMethod: [...methodMap].map(([method, amount]) => ({ method: method.replace(/_/g, ' '), amount })),
    };
  }

  async getRiderPerformance(from?: string, to?: string) {
    const dateRange = this.range(from, to);
    const where = { ...(dateRange ? { assignedAt: dateRange } : {}), isActive: true };

    const assignments = await this.prisma.assignment.findMany({
      where,
      include: {
        rider: { include: { user: { select: { firstName: true, lastName: true } }, zone: { select: { name: true } } } },
        package: { select: { status: true, deliveryFee: true } },
      },
    });

    const riderMap: Record<string, { name: string; zone: string | null; total: number; delivered: number; unsuccessful: number; pending: number; earnings: number }> = {};
    for (const a of assignments) {
      const name = `${a.rider.user.firstName} ${a.rider.user.lastName}`;
      if (!riderMap[a.riderId]) riderMap[a.riderId] = { name, zone: a.rider.zone?.name ?? null, total: 0, delivered: 0, unsuccessful: 0, pending: 0, earnings: 0 };
      riderMap[a.riderId]!.total++;
      if (a.package?.status === 'DELIVERED') {
        riderMap[a.riderId]!.delivered++;
        riderMap[a.riderId]!.earnings += Number(a.package.deliveryFee ?? 0);
      } else if (['DELIVERY_ATTEMPTED', 'FAILED', 'RETURNED', 'CANCELLED'].includes(a.package?.status ?? '')) riderMap[a.riderId]!.unsuccessful++;
      else riderMap[a.riderId]!.pending++;
    }

    return Object.values(riderMap).map((r) => ({
      riderName: r.name,
      zone: r.zone,
      assigned: r.total,
      deliveries: r.delivered,
      delivered: r.delivered,
      unsuccessful: r.unsuccessful,
      pending: r.pending,
      successRate: r.total > 0 ? Math.round((r.delivered / r.total) * 100) : 0,
      earnings: r.earnings,
    }));
  }

  async getProfitLoss(from?: string, to?: string) {
    const dateRange = this.range(from, to);
    const payWhere = dateRange ? { paymentDate: dateRange } : {};
    const expWhere = dateRange ? { expenseDate: dateRange } : {};

    const now = new Date();
    const trendStart = dateRange?.gte
      ? new Date(dateRange.gte.getFullYear(), dateRange.gte.getMonth(), 1)
      : new Date(now.getFullYear(), now.getMonth() - 5, 1);
    const trendEnd = dateRange?.lte
      ? new Date(dateRange.lte.getFullYear(), dateRange.lte.getMonth() + 1, 1)
      : new Date(now.getFullYear(), now.getMonth() + 1, 1);
    const trendDataStart = dateRange?.gte ?? trendStart;
    const trendDataEnd = dateRange?.lte ?? now;

    const [payAgg, invoicePayAgg, expAgg, monthly, expByCategory] = await Promise.all([
      this.prisma.payment.aggregate({ where: { ...payWhere, status: 'COMPLETED' }, _sum: { amount: true } }),
      this.prisma.invoicePayment.aggregate({ where: dateRange ? { recordedAt: dateRange } : {}, _sum: { amount: true } }),
      this.prisma.expense.aggregate({ where: { ...expWhere, approvalStatus: 'Approved' }, _sum: { amount: true } }),
      this.prisma.$queryRaw<Array<{ month: Date; revenue: unknown; expenses: unknown }>>`
        WITH revenue_rows AS (
          SELECT date_trunc('month', "paymentDate") AS month, SUM("amount") AS amount
          FROM "payments" WHERE "status" = 'COMPLETED' AND "paymentDate" >= ${trendDataStart} AND "paymentDate" <= ${trendDataEnd} GROUP BY 1
          UNION ALL
          SELECT date_trunc('month', "recordedAt") AS month, SUM("amount") AS amount
          FROM "invoice_payments" WHERE "recordedAt" >= ${trendDataStart} AND "recordedAt" <= ${trendDataEnd} GROUP BY 1
        ), revenue AS (
          SELECT month, SUM(amount) AS amount FROM revenue_rows GROUP BY month
        ), expenses AS (
          SELECT date_trunc('month', "expenseDate") AS month, SUM("amount") AS amount
          FROM "expenses" WHERE "expenseDate" >= ${trendDataStart} AND "expenseDate" <= ${trendDataEnd} AND "approvalStatus" = 'Approved' GROUP BY 1
        )
        SELECT months.month, COALESCE(revenue.amount, 0) AS revenue, COALESCE(expenses.amount, 0) AS expenses
        FROM generate_series(date_trunc('month', ${trendStart}::timestamp), date_trunc('month', (${trendEnd}::timestamp - interval '1 month')), interval '1 month') AS months(month)
        LEFT JOIN revenue ON revenue.month = months.month
        LEFT JOIN expenses ON expenses.month = months.month
        ORDER BY months.month
      `,
      this.prisma.expense.groupBy({ by: ['category'], where: { ...expWhere, approvalStatus: 'Approved' }, _sum: { amount: true } }),
    ]);

    const revenue = Number(payAgg._sum.amount ?? 0) + Number(invoicePayAgg._sum.amount ?? 0);
    const expenses = Number(expAgg._sum.amount ?? 0);
    const profit = revenue - expenses;

    const byMonth = monthly.map((row) => ({
      month: new Date(row.month).toLocaleDateString('en-GB', { month: 'short', year: '2-digit' }),
      revenue: Number(row.revenue),
      expenses: Number(row.expenses),
    }));

    return {
      revenue,
      expenses,
      profit,
      margin: revenue > 0 ? Number(((profit / revenue) * 100).toFixed(1)) : 0,
      byMonth,
      expenseBreakdown: expByCategory.map((e) => ({
        category: String(e.category).replace(/_/g, ' '),
        amount: Number(e._sum.amount ?? 0),
      })),
    };
  }

  async getCustomerActivity(from?: string, to?: string) {
    const dateRange = this.range(from, to);
    return this.prisma.$queryRaw<Array<{ name: string; shipments: number; spend: unknown; lastShipment: Date }>>`
      SELECT c."name", COUNT(p."id")::int AS "shipments", COALESCE(SUM(p."deliveryFee"), 0) AS "spend", MAX(p."createdAt") AS "lastShipment"
      FROM "packages" p JOIN "customers" c ON c."id" = p."senderId"
      WHERE (${dateRange?.gte ?? null}::timestamp IS NULL OR p."createdAt" >= ${dateRange?.gte ?? null}::timestamp)
        AND (${dateRange?.lte ?? null}::timestamp IS NULL OR p."createdAt" <= ${dateRange?.lte ?? null}::timestamp)
      GROUP BY c."id", c."name" ORDER BY SUM(p."deliveryFee") DESC NULLS LAST LIMIT 20
    `.then((rows) => rows.map((row) => ({ ...row, spend: Number(row.spend ?? 0) })));
  }

  async getSlaBreach(from?: string, to?: string) {
    const dateRange = this.range(from, to);
    const [result] = await this.prisma.$queryRaw<Array<{ report: any }>>`
      WITH delivered AS (
        SELECT p."id", p."trackingNumber", p."destCity", p."createdAt", p."promisedDelivery",
          COALESCE(z."name", NULLIF(p."destCity", ''), 'Unassigned') AS "zone",
          event."createdAt" AS "deliveredAt"
        FROM "packages" p
        JOIN LATERAL (
          SELECT e."createdAt" FROM "package_status_events" e
          WHERE e."packageId" = p."id" AND e."status" = 'DELIVERED'
            AND (${dateRange?.gte ?? null}::timestamp IS NULL OR e."createdAt" >= ${dateRange?.gte ?? null}::timestamp)
            AND (${dateRange?.lte ?? null}::timestamp IS NULL OR e."createdAt" <= ${dateRange?.lte ?? null}::timestamp)
          ORDER BY e."createdAt" DESC LIMIT 1
        ) event ON TRUE
        LEFT JOIN "zones" z ON z."id" = p."toZoneId"
        WHERE p."status" = 'DELIVERED'
      ), measured AS (
        SELECT *,
          GREATEST(0, EXTRACT(EPOCH FROM ("deliveredAt" - "createdAt")) / 3600.0) AS "deliveryHours",
          GREATEST(0, EXTRACT(EPOCH FROM ("promisedDelivery" - "createdAt")) / 3600.0) AS "slaHours",
          GREATEST(0, EXTRACT(EPOCH FROM ("deliveredAt" - "promisedDelivery")) / 3600.0) AS "overdueHours"
        FROM delivered
      ), metrics AS (
        SELECT COUNT(*)::int AS "totalPackages",
          COUNT(*) FILTER (WHERE "promisedDelivery" IS NOT NULL)::int AS "trackedPackages",
          COUNT(*) FILTER (WHERE "promisedDelivery" IS NULL)::int AS "untrackedDeliveredPackages",
          COUNT(*) FILTER (WHERE "promisedDelivery" IS NOT NULL AND "overdueHours" > 0)::int AS "breachedPackages",
          COALESCE(AVG("deliveryHours") FILTER (WHERE "promisedDelivery" IS NOT NULL), 0) AS "avgDeliveryHours",
          COALESCE(AVG("slaHours") FILTER (WHERE "promisedDelivery" IS NOT NULL), 0) AS "avgPromisedHours"
        FROM measured
      ), days AS (
        SELECT to_char(date_trunc('day', "deliveredAt"), 'YYYY-MM-DD') AS "date",
          COUNT(*) FILTER (WHERE "overdueHours" = 0)::int AS "onTime",
          COUNT(*) FILTER (WHERE "overdueHours" > 0)::int AS "breached"
        FROM measured WHERE "promisedDelivery" IS NOT NULL GROUP BY 1 ORDER BY 1
      ), zones AS (
        SELECT "zone", COUNT(*)::int AS "total", COUNT(*) FILTER (WHERE "overdueHours" > 0)::int AS "breached"
        FROM measured WHERE "promisedDelivery" IS NOT NULL GROUP BY "zone" ORDER BY "zone"
      ), top_breached AS (
        SELECT "trackingNumber", "zone", ROUND("deliveryHours"::numeric, 1) AS "deliveryHours",
          ROUND("slaHours"::numeric, 1) AS "slaHours", ROUND("overdueHours"::numeric, 1) AS "overdueHours"
        FROM measured WHERE "promisedDelivery" IS NOT NULL AND "overdueHours" > 0
        ORDER BY "overdueHours" DESC LIMIT 10
      )
      SELECT jsonb_build_object(
        'totalPackages', metrics."totalPackages", 'trackedPackages', metrics."trackedPackages",
        'untrackedDeliveredPackages', metrics."untrackedDeliveredPackages", 'breachedPackages', metrics."breachedPackages",
        'breachRate', CASE WHEN metrics."trackedPackages" > 0 THEN ROUND(metrics."breachedPackages" * 100.0 / metrics."trackedPackages") ELSE 0 END,
        'avgDeliveryHours', ROUND(metrics."avgDeliveryHours"::numeric, 1), 'avgPromisedHours', ROUND(metrics."avgPromisedHours"::numeric, 1),
        'byDay', COALESCE((SELECT jsonb_agg(to_jsonb(days) ORDER BY days."date") FROM days), '[]'::jsonb),
        'byZone', COALESCE((SELECT jsonb_agg(jsonb_build_object('zone', zones."zone", 'total', zones."total", 'breached', zones."breached", 'breachRate', CASE WHEN zones."total" > 0 THEN ROUND(zones."breached" * 100.0 / zones."total") ELSE 0 END) ORDER BY zones."zone") FROM zones), '[]'::jsonb),
        'topBreached', COALESCE((SELECT jsonb_agg(to_jsonb(top_breached)) FROM top_breached), '[]'::jsonb)
      ) AS report FROM metrics
    `;
    return result?.report ?? { totalPackages: 0, trackedPackages: 0, untrackedDeliveredPackages: 0, breachedPackages: 0, breachRate: 0, avgDeliveryHours: 0, avgPromisedHours: 0, byDay: [], byZone: [], topBreached: [] };
  }

  async getRevenueByZone(from?: string, to?: string) {
    const dateRange = this.range(from, to);
    const rows = await this.prisma.$queryRaw<Array<{ zone: string; revenue: unknown; shipments: number; deliveries: number }>>`
      SELECT COALESCE(z."name", NULLIF(p."destCity", ''), 'No Zone') AS "zone",
        COALESCE(SUM(p."deliveryFee") FILTER (WHERE p."status" = 'DELIVERED'), 0) AS "revenue",
        COUNT(*)::int AS "shipments",
        COUNT(*) FILTER (WHERE p."status" = 'DELIVERED')::int AS "deliveries"
      FROM "packages" p LEFT JOIN "zones" z ON z."id" = p."toZoneId"
      WHERE (${dateRange?.gte ?? null}::timestamp IS NULL OR p."createdAt" >= ${dateRange?.gte ?? null}::timestamp)
        AND (${dateRange?.lte ?? null}::timestamp IS NULL OR p."createdAt" <= ${dateRange?.lte ?? null}::timestamp)
      GROUP BY COALESCE(z."name", NULLIF(p."destCity", ''), 'No Zone') ORDER BY "revenue" DESC
    `;
    const byZone = rows.map((row) => {
      const revenue = Number(row.revenue ?? 0);
      return {
        zone: row.zone,
        revenue,
        shipments: row.shipments,
        deliveries: row.deliveries,
        avgFee: row.deliveries ? revenue / row.deliveries : 0,
        successRate: row.shipments > 0 ? Math.round((row.deliveries / row.shipments) * 100) : 0,
      };
    }).sort((a, b) => b.revenue - a.revenue);
    return { total: byZone.reduce((sum, z) => sum + z.revenue, 0), byZone };
  }

  async getYearOnYear() {
    const year = new Date().getFullYear();
    const statsFor = async (targetYear: number) => {
      const start = new Date(targetYear, 0, 1);
      const end = new Date(targetYear + 1, 0, 1);
      const [monthRows, outcome, packageCount] = await Promise.all([
        this.prisma.$queryRaw<Array<{ month: Date; revenue: unknown; packages: number }>>`
          WITH months AS (
            SELECT generate_series(${start}::timestamp, ${new Date(targetYear, 11, 1)}::timestamp, interval '1 month') AS month
          ), receipts AS (
            SELECT date_trunc('month', "paymentDate") AS month, "amount" FROM "payments"
            WHERE "status" = 'COMPLETED' AND "paymentDate" >= ${start} AND "paymentDate" < ${end}
            UNION ALL
            SELECT date_trunc('month', "recordedAt") AS month, "amount" FROM "invoice_payments"
            WHERE "recordedAt" >= ${start} AND "recordedAt" < ${end}
          ), revenue AS (
            SELECT month, SUM(amount) AS amount FROM receipts GROUP BY month
          ), packages AS (
            SELECT date_trunc('month', "createdAt") AS month, COUNT(*)::int AS count
            FROM "packages" WHERE "createdAt" >= ${start} AND "createdAt" < ${end} GROUP BY 1
          )
          SELECT months.month, COALESCE(revenue.amount, 0) AS revenue, COALESCE(packages.count, 0)::int AS packages
          FROM months LEFT JOIN revenue USING (month) LEFT JOIN packages USING (month) ORDER BY months.month
        `,
        this.prisma.$queryRaw<Array<{ deliveries: number; terminal: number }>>`
          WITH outcomes AS (
            SELECT DISTINCT ON ("packageId") "packageId", "status"::text AS status
            FROM "package_status_events"
            WHERE "createdAt" >= ${start} AND "createdAt" < ${end}
              AND "status" IN ('DELIVERED', 'FAILED', 'RETURNED', 'CANCELLED')
            ORDER BY "packageId", "createdAt" DESC
          )
          SELECT COUNT(*) FILTER (WHERE status = 'DELIVERED')::int AS deliveries, COUNT(*)::int AS terminal FROM outcomes
        `,
        this.prisma.package.count({ where: { createdAt: { gte: start, lt: end } } }),
      ]);
      const monthStats = monthRows.map((row) => ({
        month: new Date(row.month).toLocaleDateString('en-GB', { month: 'short' }),
        revenue: Number(row.revenue ?? 0),
        packages: row.packages,
      }));
      const deliveries = outcome[0]?.deliveries ?? 0;
      const terminal = outcome[0]?.terminal ?? 0;
      return {
        packages: packageCount,
        revenue: monthStats.reduce((sum, month) => sum + month.revenue, 0),
        deliveries,
        successRate: terminal ? Math.round((deliveries / terminal) * 100) : 0,
        monthStats,
      };
    };
    const [thisYear, lastYear] = await Promise.all([statsFor(year), statsFor(year - 1)]);
    const monthly = thisYear.monthStats.map((month, index) => ({
      month: month.month,
      thisYear: month.revenue,
      lastYear: lastYear.monthStats[index]!.revenue,
      thisYearPkgs: month.packages,
      lastYearPkgs: lastYear.monthStats[index]!.packages,
    }));
    const quarterly = Array.from({ length: 4 }, (_, quarter) => {
      const thisYearMonths = thisYear.monthStats.slice(quarter * 3, quarter * 3 + 3);
      const lastYearMonths = lastYear.monthStats.slice(quarter * 3, quarter * 3 + 3);
      return {
        quarter: `Q${quarter + 1}`,
        thisYearRev: thisYearMonths.reduce((sum, month) => sum + month.revenue, 0),
        lastYearRev: lastYearMonths.reduce((sum, month) => sum + month.revenue, 0),
        thisYearPkgs: thisYearMonths.reduce((sum, month) => sum + month.packages, 0),
        lastYearPkgs: lastYearMonths.reduce((sum, month) => sum + month.packages, 0),
      };
    });
    const { monthStats: _thisYearMonthStats, ...thisYearSummary } = thisYear;
    const { monthStats: _lastYearMonthStats, ...lastYearSummary } = lastYear;
    return { thisYear: thisYearSummary, lastYear: lastYearSummary, monthly, quarterly };
  }

  async getRoutePerformance(from?: string, to?: string) {
    const dateRange = this.range(from, to);
    const rows = await this.prisma.$queryRaw<Array<{ routeId: string | null; route: string; packages: number; delivered: number; unsuccessful: number; pending: number; riders: string[] }>>`
      SELECT COALESCE(z."id", 'city:' || COALESCE(p."destCity", 'unknown')) AS "routeId",
        COALESCE(z."name", NULLIF(p."destCity", ''), 'Unassigned route') AS "route",
        COUNT(DISTINCT p."id")::int AS "packages",
        COUNT(DISTINCT p."id") FILTER (WHERE p."status" = 'DELIVERED')::int AS "delivered",
        COUNT(DISTINCT p."id") FILTER (WHERE p."status" IN ('FAILED', 'DELIVERY_ATTEMPTED', 'RETURNED', 'CANCELLED'))::int AS "unsuccessful",
        COUNT(DISTINCT p."id") FILTER (WHERE p."status" NOT IN ('DELIVERED', 'FAILED', 'DELIVERY_ATTEMPTED', 'RETURNED', 'CANCELLED'))::int AS "pending",
        COALESCE(ARRAY_AGG(DISTINCT u."firstName" || ' ' || u."lastName") FILTER (WHERE u."id" IS NOT NULL), ARRAY[]::text[]) AS "riders"
      FROM "packages" p LEFT JOIN "zones" z ON z."id" = p."toZoneId"
      LEFT JOIN "assignments" a ON a."packageId" = p."id" AND a."isActive" = TRUE
      LEFT JOIN "riders" r ON r."id" = a."riderId" LEFT JOIN "users" u ON u."id" = r."userId"
      WHERE (${dateRange?.gte ?? null}::timestamp IS NULL OR p."createdAt" >= ${dateRange?.gte ?? null}::timestamp)
        AND (${dateRange?.lte ?? null}::timestamp IS NULL OR p."createdAt" <= ${dateRange?.lte ?? null}::timestamp)
      GROUP BY COALESCE(z."id", 'city:' || COALESCE(p."destCity", 'unknown')), COALESCE(z."name", NULLIF(p."destCity", ''), 'Unassigned route')
      ORDER BY "packages" DESC
    `;
    return rows.map((row) => ({ ...row, riders: row.riders.join(', '), riderCount: row.riders.length, completionRate: row.packages ? Math.round((row.delivered / row.packages) * 100) : 0 }));
  }

  async getDeliveryExceptions(from?: string, to?: string) {
    const dateRange = this.range(from, to);
    const where: any = { status: { in: ['DELIVERY_ATTEMPTED', 'FAILED'] } };
    if (dateRange) where.updatedAt = dateRange;
    return this.prisma.package.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      take: 500,
      select: {
        trackingNumber: true, orderReference: true, status: true, updatedAt: true, reattemptAt: true,
        sender: { select: { name: true } }, recipient: { select: { name: true } },
        statusHistory: { where: { status: { in: ['DELIVERY_ATTEMPTED', 'FAILED'] } }, orderBy: { createdAt: 'desc' }, take: 1, select: { note: true, failedReason: true, failureReasonCode: { select: { label: true } }, createdAt: true } },
      },
    });
  }

  async getInvoiceAging() {
    const now = new Date();
    const invoices = await this.prisma.invoice.findMany({
      where: { status: { in: ['SENT', 'PARTIALLY_PAID', 'OVERDUE', 'DISPUTED'] }, dueDate: { lt: now } },
      include: { customer: { select: { name: true } }, payments: { select: { amount: true } } },
      orderBy: { dueDate: 'asc' },
    });
    return invoices.map((invoice) => {
      const balance = Math.max(0, Number(invoice.totalAmount) - invoice.payments.reduce((sum, p) => sum + Number(p.amount), 0));
      const daysOverdue = Math.floor((now.getTime() - invoice.dueDate.getTime()) / 86_400_000);
      const bucket = daysOverdue <= 30 ? '1-30' : daysOverdue <= 60 ? '31-60' : daysOverdue <= 90 ? '61-90' : '90+';
      return { invoiceNumber: invoice.invoiceNumber, customer: invoice.customer.name, dueDate: invoice.dueDate, daysOverdue, bucket, total: Number(invoice.totalAmount), balance, status: invoice.status };
    });
  }

  async getCustomerServiceActivity(from?: string, to?: string, userId?: string, role?: string, page = 1, requestedLimit = 50) {
    const dateRange = this.range(from, to);
    const limit = Math.min(Math.max(requestedLimit, 1), 100);
    const currentPage = Math.max(1, page);
    const coveredCustomerIds = role === 'CUSTOMER_SERVICE'
      ? (await this.prisma.customerServiceCoverage.findMany({ where: { staffUserId: userId }, select: { customerId: true } })).map((row) => row.customerId)
      : undefined;
    const interactionWhere = { ...(dateRange ? { createdAt: dateRange } : {}), ...(coveredCustomerIds ? { customerId: { in: coveredCustomerIds } } : {}) };
    const escalationWhere = { ...(dateRange ? { createdAt: dateRange } : {}), ...(coveredCustomerIds ? { OR: [{ customerId: { in: coveredCustomerIds } }, { package: { senderId: { in: coveredCustomerIds } } }] } : {}) };
    const [interactions, escalations, interactionTotal, escalationTotal] = await Promise.all([
      this.prisma.customerInteraction.findMany({ where: interactionWhere, include: { customer: { select: { name: true } }, staff: { select: { firstName: true, lastName: true } }, package: { select: { trackingNumber: true } } }, orderBy: { createdAt: 'desc' }, skip: (currentPage - 1) * limit, take: limit }),
      this.prisma.escalation.findMany({ where: escalationWhere, include: { customer: { select: { name: true } }, package: { select: { trackingNumber: true } } }, orderBy: { createdAt: 'desc' }, skip: (currentPage - 1) * limit, take: limit }),
      this.prisma.customerInteraction.count({ where: interactionWhere }),
      this.prisma.escalation.count({ where: escalationWhere }),
    ]);
    return {
      interactions: { data: interactions, meta: { total: interactionTotal, page: currentPage, limit, pageCount: Math.ceil(interactionTotal / limit) } },
      escalations: { data: escalations, meta: { total: escalationTotal, page: currentPage, limit, pageCount: Math.ceil(escalationTotal / limit) } },
    };
  }

  async getMaintenanceHistory(from?: string, to?: string) {
    const dateRange = this.range(from, to);
    return this.prisma.maintenance.findMany({
      where: dateRange ? { serviceDate: dateRange } : undefined,
      include: { vehicle: { select: { plateNumber: true, make: true, model: true } } },
      orderBy: { serviceDate: 'desc' },
      take: 1000,
    });
  }

  async getExpenseSummary(from?: string, to?: string) {
    const dateRange = this.range(from, to);
    const expenses = await this.prisma.expense.findMany({
      where: dateRange ? { expenseDate: dateRange } : undefined,
      include: {
        rider: { include: { user: { select: { firstName: true, lastName: true } } } },
        vehicle: { select: { plateNumber: true } },
      },
      orderBy: { expenseDate: 'desc' },
    });
    return expenses.map((expense) => ({
      id: expense.id,
      date: expense.expenseDate,
      category: String(expense.category).replace(/_/g, ' '),
      amount: Number(expense.amount),
      description: expense.description,
      payee: expense.payee,
      rider: expense.rider ? `${expense.rider.user.firstName} ${expense.rider.user.lastName}` : null,
      vehicle: expense.vehicle?.plateNumber ?? null,
      status: expense.approvalStatus,
    }));
  }

  // Legacy endpoints kept for backward compat
  async getPackageSummary(dateFrom?: string, dateTo?: string) { return this.getDeliverySummary(dateFrom, dateTo); }
  async getRiderActivity(dateFrom?: string, dateTo?: string) { return this.getRiderPerformance(dateFrom, dateTo); }
  async getFinancialSummary(dateFrom?: string, dateTo?: string) { return this.getProfitLoss(dateFrom, dateTo); }
}
