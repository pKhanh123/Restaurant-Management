import { useEffect, useState } from 'react';
import type { VoucherValidationResultDto } from '../../api/contracts';
import { validateVoucherApi } from '../../api/vouchers';

type Validation = { code: string; subtotal: number; result: VoucherValidationResultDto };

export function useCartVoucher(subtotal: number, hasItems: boolean) {
  const [code, setCode] = useState<string | null>(null);
  const [validation, setValidation] = useState<Validation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const appliedVoucher = hasItems && validation?.code === code && validation.subtotal === subtotal
    ? validation.result : null;
  const pending = hasItems && code !== null && appliedVoucher === null;

  useEffect(() => {
    if (!hasItems) {
      setCode(null);
      setValidation(null);
      setError(null);
      return;
    }
    if (!code || appliedVoucher) return;
    let active = true;
    setError(null);
    void validateVoucherApi(code, subtotal).then(result => {
      if (active) setValidation({ code, subtotal, result });
    }).catch((reason: unknown) => {
      if (!active) return;
      setCode(null);
      setValidation(null);
      setError(reason instanceof Error ? reason.message : 'Mã voucher không hợp lệ');
    });
    return () => { active = false; };
  }, [code, subtotal, hasItems, appliedVoucher]);

  const apply = (input: string) => {
    if (!hasItems) return;
    const nextCode = input.trim().toUpperCase();
    if (!nextCode) return;
    setValidation(null);
    setError(null);
    setCode(nextCode);
  };
  const clear = () => {
    setCode(null);
    setValidation(null);
    setError(null);
  };

  return { appliedVoucher, pending, error, apply, clear };
}
