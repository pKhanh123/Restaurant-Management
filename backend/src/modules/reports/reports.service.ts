import { prisma } from '../../config/prisma';
import { CashflowReportAdapter } from './end-of-day/cashflow.adapter';
import { currentBusinessDate, isWithinBusinessWindow, resolveBusinessWindow } from './end-of-day/end-of-day.time';

export class ReportsService {
  /**
   * Lay bao cao doanh thu, KPI va toc do phuc vu SOS theo ngay (Mui gio Asia/Ho_Chi_Minh)
   */
  static async getDailyReport(dateStr?: string) {
    const targetDate = dateStr ?? currentBusinessDate();
    const window = resolveBusinessWindow(targetDate);
    const dateRange = { gte: window.from, lt: window.to };

    // One snapshot: a payment confirmed mid-request must not split invoice and drawer totals.
    const { orders, inventoryTx, salesReturns, cashDrawer } = await prisma.$transaction(async tx => ({
      orders: await tx.order.findMany({
        where: {
          OR: [
            { createdAt: dateRange },
            { paymentStatus: 'PAID', paidAt: dateRange }
          ]
        },
        include: { items: { include: { menuItem: true } }, returns: { where:{status:'COMPLETED'},select:{id:true} } }
      }),
      inventoryTx: await tx.inventoryTransaction.findMany({
        where: { createdAt: dateRange, type: { in: ['AUTO_DEDUCT', 'KITCHEN_WASTE', 'VOID_RESTORE', 'SALES_RETURN'] } }
      }),
      salesReturns: await tx.orderReturn.aggregate({
        where: { status: 'COMPLETED', returnedAt: dateRange }, _sum: { totalRefundDue: true }
      }),
      cashDrawer: await CashflowReportAdapter.readDailyCash(tx, window)
    }), { isolationLevel: 'RepeatableRead', timeout: 30_000 });

    // Keep operational counts in the created-day cohort, independently of invoice payment.
    const createdOrders = orders.filter((o) => isWithinBusinessWindow(o.createdAt, window));
    const paidOrders = orders.filter((o) => o.paymentStatus === 'PAID' && (o.status !== 'CANCELLED' || Boolean(o.returns?.length))
      && o.paidAt !== null && isWithinBusinessWindow(o.paidAt, window));
    const totalOrders = createdOrders.length;
    const completedOrdersList = createdOrders.filter((o) => o.status === 'COMPLETED');
    const cancelledOrdersList = createdOrders.filter((o) => o.status === 'CANCELLED');

    const completedOrders = completedOrdersList.length;
    const cancelledOrders = cancelledOrdersList.length;

    // Face value of paid invoices, not net cashflow or refunds.
    const totalRevenue = paidOrders.reduce((sum, o) => sum + o.finalAmount, 0);
    // Same recognition dates as end-of-day Sales; the refund cash can move on another day.
    const salesReturnValue = salesReturns._sum.totalRefundDue ?? 0;
    const netRevenue = totalRevenue - salesReturnValue;
    const averageOrderValue = paidOrders.length > 0 ? Math.round(totalRevenue / paidOrders.length) : 0;

    // Tinh thoi gian chuan bi trung binh (Speed of Service - SOS) theo giay
    const prepTimes: number[] = [];
    for (const order of completedOrdersList) {
      if (order.readyAt && order.preparingAt) {
        const sec = Math.max(0, Math.round((new Date(order.readyAt).getTime() - new Date(order.preparingAt).getTime()) / 1000));
        prepTimes.push(sec);
      } else if (order.readyAt) {
        const sec = Math.max(0, Math.round((new Date(order.readyAt).getTime() - new Date(order.createdAt).getTime()) / 1000));
        prepTimes.push(sec);
      }
    }

    const averagePrepTimeSec =
      prepTimes.length > 0 ? Math.round(prepTimes.reduce((a, b) => a + b, 0) / prepTimes.length) : 0;

    // Top dishes on paid invoices.
    const itemMap = new Map<number, { menuItemId: number; name: string; quantitySold: number; revenue: number }>();
    for (const order of paidOrders) {
      for (const item of order.items) {
        const existing = itemMap.get(item.menuItemId);
        if (existing) {
          existing.quantitySold += item.quantity;
          existing.revenue += item.subtotal;
        } else {
          itemMap.set(item.menuItemId, {
            menuItemId: item.menuItemId,
            name: item.menuItem?.name || `Món #${item.menuItemId}`,
            quantitySold: item.quantity,
            revenue: item.subtotal
          });
        }
      }
    }

    const topSellers = Array.from(itemMap.values())
      .sort((a, b) => b.quantitySold - a.quantitySold || b.revenue - a.revenue)
      .slice(0, 5);

    // Breakdown of paid invoice values by order-level payment method.
    let cashTotal = 0;
    let cashCount = 0;
    let bankTransferTotal = 0;
    let bankTransferCount = 0;
    let otherTotal = 0;
    let otherCount = 0;

    for (const order of paidOrders) {
      if (order.paymentMethod === 'CASH') {
        cashCount += 1;
        cashTotal += order.finalAmount;
      } else if (order.paymentMethod === 'BANK_TRANSFER') {
        bankTransferCount += 1;
        bankTransferTotal += order.finalAmount;
      } else {
        otherCount += 1;
        otherTotal += order.finalAmount;
      }
    }

    const paymentBreakdown = {
      cash: { count: cashCount, total: cashTotal },
      bankTransfer: { count: bankTransferCount, total: bankTransferTotal },
      other: { count: otherCount, total: otherTotal }
    };

    // Tinh tong chi phi gia von (COGS) tu cac giao dich AUTO_DEDUCT va KITCHEN_WASTE trong ngay
    let salesCogs = 0;
    let kitchenWasteCost = 0;

    for (const tx of inventoryTx) {
      if (tx.type === 'KITCHEN_WASTE') {
        kitchenWasteCost += Math.abs(tx.costAmount);
      } else if (tx.type === 'VOID_RESTORE' || tx.type === 'SALES_RETURN') {
        salesCogs -= Math.abs(tx.costAmount);
      } else {
        salesCogs += Math.abs(tx.costAmount);
      }
    }

    const totalCogs = salesCogs + kitchenWasteCost;
    const grossProfit = netRevenue - totalCogs;
    const grossMargin = netRevenue > 0 ? Math.round((grossProfit / netRevenue) * 1000) / 10 : 0;

    const profitSummary = {
      totalRevenue,
      salesReturnValue,
      netRevenue,
      salesCogs,
      kitchenWasteCost,
      totalCogs,
      grossProfit,
      grossMargin
    };

    return {
      report: {
        date: targetDate,
        totalOrders,
        completedOrders,
        cancelledOrders,
        totalRevenue,
        salesReturnValue,
        netRevenue,
        averageOrderValue,
        averagePrepTimeSec,
        topSellers,
        paymentBreakdown,
        cashDrawer,
        profitSummary
      }
    };
  }
}
