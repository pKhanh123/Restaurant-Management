import { z } from 'zod';

export const getAuditLogsSchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  action: z.string().optional(),
  targetType: z.string().optional(),
  targetId: z.union([z.number(), z.string().regex(/^\d+$/).transform(Number)]).pipe(z.number().int().positive().max(2147483647)).optional(),
  category: z.enum(['ALL', 'MENU', 'INVENTORY', 'IMAGE', 'ORDER', 'ACCOUNT', 'STAFF', 'RESERVATION', 'CASHBOOK']).optional()
}).refine(query => query.targetId === undefined || Boolean(query.targetType?.trim()), {
  path: ['targetType'], message: 'Cần loại chứng từ khi lọc nhật ký theo ID.'
});

export type GetAuditLogsQuery = z.infer<typeof getAuditLogsSchema>;
