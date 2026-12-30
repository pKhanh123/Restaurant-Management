import React, { createContext, useContext } from 'react';

export type CashDocumentKind = 'invoice' | 'voucher' | 'return' | 'purchaseReceipt' | 'purchaseReturn' | 'supplier' | 'reservation' | 'shift' | 'tableAddon';
export interface CashTarget { kind: CashDocumentKind; id: number; serial: number }
export interface CashLinks { target: CashTarget | null; open: (kind: CashDocumentKind, id: number) => void }
export const CashDocumentLinks = createContext<CashLinks>({ target: null, open: () => undefined });
export const useCashDocumentLinks = () => useContext(CashDocumentLinks);
