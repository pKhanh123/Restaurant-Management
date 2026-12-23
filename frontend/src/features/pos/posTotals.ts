import type { OrderType, VoucherValidationResultDto } from '../../api/contracts';

export function posCartTotal(cartTotal: number, voucher: VoucherValidationResultDto | null): number {
  return voucher?.finalAmount ?? cartTotal;
}

export function posCheckoutTotal(cartTotal: number, voucher: VoucherValidationResultDto | null, orderType: OrderType, deliveryFee: number): number {
  return posCartTotal(cartTotal, voucher) + (orderType === 'DELIVERY' && Number.isFinite(deliveryFee) ? deliveryFee : 0);
}
