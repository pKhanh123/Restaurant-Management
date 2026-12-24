import {emitToAll,emitToRoom} from '../../lib/socket';
export function emitPayrollChange(event:string,payload:Record<string,unknown>) {
  if(event==='cashbook:changed') return emitToAll(event,payload); // invalidation only; no amount or employee in payload
  emitToRoom('restaurant:payroll-admin',event,payload);
}
