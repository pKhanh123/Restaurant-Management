import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { ApiError } from '../../lib/api-error';
import { AuditService } from '../audit/audit.service';
import { currentBusinessDate, isValidBusinessDate, resolveBusinessWindow } from '../reports/end-of-day/end-of-day.time';
import { buildOperationalProcurementPreview, type ProcurementForecast } from './operational-procurement';
import { loadDailyDemandPanel } from './sales-panel';

const date = z.string().refine(isValidBusinessDate, 'Ngày không hợp lệ');
const quantity = z.number().finite().min(0).max(1e9);
export const planningSourcesSchema = z.object({
  asOf: date, expectedRevision: z.number().int().min(0),
  menuItemIds: z.array(z.number().int().positive().max(2147483647)).min(1).max(200),
  calendar: z.array(z.object({ date, open: z.boolean() }).strict()).length(35),
  incoming: z.array(z.object({ id: z.string().trim().min(1).max(120), ingredientId: z.number().int().positive().max(2147483647), eta: date,
    expected: quantity, alreadyReceived: quantity,
    state: z.enum(['in-transit','draft','unconfirmed','received','cancelled']) }).strict()).max(200),
  leadDaysByIngredient: z.record(z.number().int().min(0).max(365)),
  confirmationNote: z.string().trim().min(10).max(1000), confirmed: z.literal(true)
}).strict().superRefine((input, ctx) => {
  if (new Set(input.menuItemIds).size !== input.menuItemIds.length || new Set(input.calendar.map(day => day.date)).size !== 35 ||
    new Set(input.incoming.map(row => row.id)).size !== input.incoming.length || input.incoming.some(row => row.alreadyReceived > row.expected)) {
    ctx.addIssue({ code: 'custom', message: 'Ngày/món/mã lô trùng hoặc số lượng nhận vượt lượng đặt.' });
  }
});
export type PlanningSources = z.infer<typeof planningSourcesSchema>;
const offset = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days*86400000).toISOString().slice(0,10);
export const planningDates = (today: string) => Array.from({ length: 35 }, (_, index) => offset(today, index-28));

export async function readPlanningSources(now = new Date()) {
  const [snapshot, menus, ingredients] = await Promise.all([
    prisma.operationalPlanningSnapshot.findUnique({ where: { id: 1 } }),
    prisma.menuItem.findMany({ where: { isAvailable: true, NOT: { sku: { startsWith: 'SYN-' } } }, select: { id:true,name:true }, orderBy: { name:'asc' } }),
    prisma.ingredient.findMany({ where: { isActive: true }, select: { id:true,name:true,unit:true }, orderBy: { name:'asc' } })
  ]);
  return { today: currentBusinessDate(now), dates: planningDates(currentBusinessDate(now)), snapshot: snapshot?.data ?? null,
    revision: snapshot?.revision ?? 0, confirmedAt: snapshot?.confirmedAt ?? null, menus, ingredients };
}

export async function savePlanningSources(input: PlanningSources, actor: { id: number; name: string }, now = new Date()) {
  const today = currentBusinessDate(now);
  const expectedDates = planningDates(today);
  if (input.asOf !== today || expectedDates.some(day => !input.calendar.some(row => row.date === day))) throw ApiError.conflict('Lịch cần đủ 28 ngày lịch sử và 7 ngày từ hôm nay. Tải lại dữ liệu.');
  return prisma.$transaction(async tx => {
    const menus = await tx.menuItem.count({ where: { id: { in: input.menuItemIds }, NOT: { sku: { startsWith:'SYN-' } } } });
    const ids = [...new Set([...Object.keys(input.leadDaysByIngredient).map(Number), ...input.incoming.map(row => row.ingredientId)])];
    if (menus !== input.menuItemIds.length || ids.some(id => !Number.isSafeInteger(id) || id < 1) ||
      await tx.ingredient.count({ where: { id: { in: ids }, isActive: true } }) !== ids.length) throw ApiError.badRequest('Món hoặc nguyên liệu không hợp lệ.');
    const data = input as unknown as Prisma.InputJsonValue;
    if (input.expectedRevision === 0) {
      try { await tx.operationalPlanningSnapshot.create({ data: { id:1, data, confirmedByUserId:actor.id, confirmedAt:now } }); }
      catch (error) { if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw ApiError.conflict('Nguồn đã thay đổi, hãy tải lại.'); throw error; }
    } else {
      const updated = await tx.operationalPlanningSnapshot.updateMany({ where: { id:1, revision:input.expectedRevision },
        data: { data, revision:{ increment:1 }, confirmedAt:now, confirmedByUserId:actor.id } });
      if (updated.count !== 1) throw ApiError.conflict('Nguồn đã thay đổi, hãy tải lại.');
    }
    await AuditService.logInTransaction(tx, { action:'FORECAST_SOURCES_CONFIRMED', targetType:'OperationalPlanningSnapshot', targetId:1,
      actorId:actor.id, actorName:actor.name, metadata:{ asOf:today, note:input.confirmationNote, incomingCount:input.incoming.length } });
    return { revision:input.expectedRevision+1 };
  });
}

export async function readOperationalPlan(now = new Date()) {
  return prisma.$transaction(async tx => {
    const snapshot = await tx.operationalPlanningSnapshot.findUnique({ where: { id:1 } });
    const parsed = planningSourcesSchema.safeParse(snapshot?.data);
    const unavailable = () => buildOperationalProcurementPreview({ forecast:null, incoming:null, leadDaysByIngredient:null, recipes:[], positions:[] }, now);
    if (!parsed.success || parsed.data.asOf !== currentBusinessDate(now)) return unavailable();
    if (await tx.inventoryTransaction.count({ where:{ type:'STOCK_IN',createdAt:{ gt:snapshot!.confirmedAt } } })) {
      const plan = unavailable();
      plan.blockers.find(row=>row.code==='INBOUND_UNKNOWN')!.detail='Có hàng nhập sau lần xác nhận. Đối chiếu lại lượng đã nhận và xác nhận nguồn mới.';
      return plan;
    }
    const input = parsed.data;
    const history = input.calendar.filter(day => day.date < input.asOf).sort((a,b) => a.date.localeCompare(b.date));
    // A synthetic database is never an operational data source, even with a manual confirmation.
    const [database] = await tx.$queryRaw<Array<{ db:string }>>`SELECT DATABASE() AS db`;
    if (database.db.includes('forecast_demo')) return unavailable();
    let panel;
    try { panel = await loadDailyDemandPanel(history.map(day=>day.date),input.menuItemIds,
      new Date(resolveBusinessWindow(input.asOf).from.getTime()-1), tx, true); }
    catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError || error instanceof Prisma.PrismaClientInitializationError) throw error;
      return unavailable();
    }
    if (panel.some(row=>row.quantity>0 && history.find(day=>day.date===row.date)?.open===false)) return unavailable();
    const forecast: ProcurementForecast = { source:'verified-operational', menuItemIds:input.menuItemIds,
      days: input.calendar.filter(day => day.date >= input.asOf).sort((a,b) => a.date.localeCompare(b.date)).map(day => ({
        date:day.date, status:day.open ? 'open' : 'closed', portions:input.menuItemIds.map(menuItemId => {
          const values = [7,14,21,28].map(lag => {
            const past = offset(day.date,-lag);
            return history.find(row => row.date === past)?.open ? panel.find(row => row.date === past && row.menuItemId === menuItemId)?.quantity ?? 0 : null;
          }).filter((value): value is number => value !== null);
          return { menuItemId, portions:day.open && values.length ? values.reduce((sum,value) => sum+value,0)/values.length : 0 };
        }) })) };
    // A future open day with no observed comparable weekday is missing, never zero.
    for (const day of forecast.days) if (day.status === 'open' && ![7,14,21,28].some(lag => history.find(row => row.date === offset(day.date,-lag))?.open)) day.status='missing';
    const [recipes,positions] = await Promise.all([
      tx.menuItemIngredient.findMany({ where:{ menuItemId:{ in:input.menuItemIds } }, select:{ menuItemId:true,ingredientId:true,quantityRequired:true,yieldPercent:true } }),
      tx.ingredient.findMany({ where:{ isActive:true }, select:{ id:true,name:true,unit:true,currentStock:true,minThreshold:true } })
    ]);
    return { ...buildOperationalProcurementPreview({ forecast, incoming:input.incoming, leadDaysByIngredient:input.leadDaysByIngredient, recipes, positions },now),
      provenance:{ model:'four-week-weekday-mean-v1', confirmedAt:snapshot!.confirmedAt.toISOString(), revision:snapshot!.revision,
        historyThrough:offset(input.asOf,-1), note:input.confirmationNote, performanceValidated:false } };
  }, { isolationLevel:'RepeatableRead', timeout:30000 });
}
