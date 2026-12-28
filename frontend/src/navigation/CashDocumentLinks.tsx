import { createContext, useContext } from 'react';

export type CashDocumentKind = 'invoice' | 'voucher' | 'return' | 'purchaseReceipt' | 'purchaseReturn' | 'supplier' | 'reservation' | 'shift';
export type CashTarget = ({ kind: CashDocumentKind; id: number } | { kind: 'drawer' }) & { serial: number };
export interface CashLinks {
  target: CashTarget | null;
  open: (kind: CashDocumentKind, id: number) => void;
  openDrawer: () => void;
}
export const CashDocumentLinks = createContext<CashLinks>({ target: null, open: () => undefined, openDrawer: () => undefined });
export const useCashDocumentLinks = () => useContext(CashDocumentLinks);
