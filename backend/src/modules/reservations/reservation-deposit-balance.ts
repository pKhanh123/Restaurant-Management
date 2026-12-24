import type { ReservationDepositTransactionStatus, ReservationDepositTransactionType } from '@prisma/client';

export function depositBalance(rows: ReadonlyArray<{ type: ReservationDepositTransactionType; status: ReservationDepositTransactionStatus; amount: number }>) {
  let received = 0, applied = 0, refunded = 0, forfeited = 0;
  for (const row of rows) {
    if (row.status !== 'SUCCESS') continue;
    switch (row.type) {
      case 'DEPOSIT': received += row.amount; break;
      case 'APPLY_TO_BILL': applied += row.amount; break;
      case 'REFUND': case 'PARTIAL_REFUND': refunded += row.amount; break;
      case 'FORFEIT': forfeited += row.amount; break;
    }
  }
  // A negative balance is an anomaly, not a spendable credit.
  return { received, applied, refunded, forfeited, available: received - applied - refunded - forfeited };
}
