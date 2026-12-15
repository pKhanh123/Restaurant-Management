import { Server as SocketIOServer } from 'socket.io';

let ioInstance: SocketIOServer | null = null;

export function setSocketIO(io: SocketIOServer | null) {
  ioInstance = io;
}

export function getSocketIO(): SocketIOServer | null {
  return ioInstance;
}

export function emitToAll<T>(event: string, payload: T): void {
  if (ioInstance) {
    ioInstance.emit(event, payload);
  }
}

export function emitToRoom<T>(room: string, event: string, payload: T): void {
  if (ioInstance) {
    ioInstance.to(room).emit(event, payload);
  }
}

let staffRevocationEpoch = 0;
const staffRevokedAt = new Map<number, number>();

export const currentStaffRevocationEpoch = () => staffRevocationEpoch;
export const wasStaffRevokedAfter = (id: number, epoch: number) =>
  (staffRevokedAt.get(id) ?? 0) > epoch;

export function markStaffSocketRevoked(id: number): void {
  staffRevokedAt.set(id, ++staffRevocationEpoch);
}