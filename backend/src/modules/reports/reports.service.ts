import { prisma } from '../../config/prisma';

export class ReportsService {
  /**
   * Lay bao cao doanh thu, KPI va toc do phuc vu SOS theo ngay (Mui gio Asia/Ho_Chi_Minh)
   */
  static async getDailyReport(dateStr?: string) {
    let targetDate = dateStr;
    if (!targetDate) {
      // Lay ngay hien tai theo mui gio Viet Nam (Asia/Ho_Chi_Minh)
      const now = new Date();
      const formatter = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Ho_Chi_Minh',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
      });
      targetDate = formatter.format(now);
    }

    const startOfDay = new Date(`${targetDate}T00:00:00.000+07:00`);
    const endOfDay = new Date(`${targetDate}T23:59:59.999+07:00`);

    const orders = await prisma.order.findMany({
      where: {
        OR: [
          { createdAt: { gte: startOfDay, lte: endOfDay } },
          { paymentStatus: 'PAID', status: { not: 'CANCELLED' }, paidAt: { gte: startOfDay, lte: endOfDay } }
        ]
      },
      include: {
        items: {
          include: {
            menuItem: true
          }
        }
      }
    });

    // Keep operational counts in the created-day cohort, independently of invoice payment.
    const createdOrders = orders.filter((o) => o.createdAt >= startOfDay && o.createdAt <= endOfDay);
    const paidOrders = orders.filter((o) => o.paymentStatus === 'PAID' && o.status !== 'CANCELLED'
      && o.paidAt !== null && o.paidAt >= startOfDay && o.paidAt <= endOfDay);
    const totalOrders = createdOrders.length;
    const completedOrdersList = createdOrders.filter((o) => o.status === 'COMPLETED');
    const cancelledOrdersList = createdOrders.filter((o) => o.status === 'CANCELLED');

    const completedOrders = completedOrdersList.length;
    const cancelledOrders = cancelledOrdersList.length;

    // Face value of paid invoices, not net cashflow or refunds.
    const totalRevenue = paidOrders.reduce((sum, o) => sum + o.finalAmount, 0);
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
    const inventoryTx = await prisma.inventoryTransaction.findMany({
      where: {
        createdAt: {
          gte: startOfDay,
          lte: endOfDay
        },
        type: {
          in: ['AUTO_DEDUCT', 'KITCHEN_WASTE']
        }
      }
    });

    let salesCogs = 0;
    let kitchenWasteCost = 0;

    for (const tx of inventoryTx) {
      if (tx.type === 'KITCHEN_WASTE') {
        kitchenWasteCost += Math.abs(tx.costAmount);
      } else {
        salesCogs += Math.abs(tx.costAmount);
      }
    }

    const totalCogs = salesCogs + kitchenWasteCost;
    const grossProfit = totalRevenue - totalCogs;
    const grossMargin = totalRevenue > 0 ? Math.round((grossProfit / totalRevenue) * 1000) / 10 : 0;

    const profitSummary = {
      totalRevenue,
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
        averageOrderValue,
        averagePrepTimeSec,
        topSellers,
        paymentBreakdown,
        profitSummary
      }
    };
  }
}
