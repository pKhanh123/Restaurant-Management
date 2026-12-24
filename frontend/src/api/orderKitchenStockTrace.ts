// Resolve the platform API host only when a staff member opens the trace.

export interface OrderKitchenStockTraceDto {
  id: number; code: string; status: 'PENDING' | 'PREPARING' | 'READY' | 'COMPLETED' | 'CANCELLED';
  createdAt: string; paidAt: string | null; preparingAt: string | null; readyAt: string | null;
  completedAt: string | null; cancelledAt: string | null; voidedAt: string | null; voidReason: string | null;
  itemCancellations: Array<{ id: number; orderItemId: number; menuItemName: string; quantity: number; reason: string; cancelledAt: string;
    preparationStateSnapshot: string; inventoryEffect: string; finishedStockRestoredQuantity?: number | null;
    inventoryWaste: { id: number; wasteCode: string; status: string; _count: { inventoryTransactions: number } } | null }>;
  finishedStock?: {
    items: Array<{ id: number; finishedStockHeldQuantity: number | null; finishedStockHeldAt: string | null; menuItem: { name: string } }>;
    returns: Array<{ id: number; returnCode: string; completedAt: string | null; lines: Array<{
      id: number; orderItemId: number; menuItemName: string; finishedStockRestoredQuantity: number | null;
    }> }>;
  } | null;
  movementCount: number;
  movements: Array<{ id: number; type: string; quantity: number; createdAt: string; ingredientId: number;
    ingredient: { name: string; unit: string }; orderReturnId: number | null }> | null;
}

export async function fetchOrderKitchenStockTrace(token: string, orderId: number): Promise<OrderKitchenStockTraceDto> {
  const { getApiBaseUrl } = await import('./config');
  const res = await fetch(`${getApiBaseUrl()}/api/inventory/orders/${orderId}/kitchen-trace`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error('Không tải được truy vết của đơn. Vui lòng kiểm tra quyền hoặc tải lại.');
  return (await res.json() as { data: OrderKitchenStockTraceDto }).data;
}
