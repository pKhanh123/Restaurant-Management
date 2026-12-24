import { Server as SocketIOServer, Socket } from 'socket.io';
import { resolveStaffSession, staffSessionRoom } from '../lib/staff-session';

import { currentStaffRevocationEpoch, wasStaffRevokedAfter } from '../lib/socket';

export interface AuthenticatedUser {
  id: number;
  username: string;
  name: string;
  role: string;
}

function isStaff(user: AuthenticatedUser | null): boolean {
  return Boolean(user && ['CASHIER', 'KITCHEN', 'ADMIN'].includes(user.role));
}

export function setupSocketServer(io: SocketIOServer) {
  // 1. Handshake authentication middleware
  io.use((socket: Socket, next) => {
    const rawToken =
      socket.handshake.auth?.token ||
      socket.handshake.headers?.authorization;

    if (!rawToken) {
      // Khach quen QR ban hoac ket noi khong kem token
      socket.data.user = null;
      return next();
    }

    const token = typeof rawToken === 'string' && rawToken.startsWith('Bearer ')
      ? rawToken.slice(7)
      : rawToken;

    if (typeof token !== 'string') return next(new Error('UNAUTHENTICATED'));
    const epoch = currentStaffRevocationEpoch();
    void resolveStaffSession(token).then(user => {
      if (wasStaffRevokedAfter(user.id, epoch)) return next(new Error('UNAUTHENTICATED'));
      socket.data.user = user;
      socket.data.sessionEpoch = epoch;
      next();
    }, () => next(new Error('UNAUTHENTICATED')));
  });

  // 2. Connection and room management
  io.on('connection', (socket: Socket) => {
    const user: AuthenticatedUser | null = socket.data.user;
    if (user) {
      if (wasStaffRevokedAfter(user.id, socket.data.sessionEpoch)) {
        socket.disconnect(true);
        return;
      }
      socket.join(staffSessionRoom(user.id));
    }
    if (user?.role === 'ADMIN') socket.join('restaurant:payroll-admin');
    socket.join('restaurant:main');
    if (isStaff(user)) socket.join('restaurant:staff');
    if (user?.role === 'CASHIER' || user?.role === 'ADMIN') socket.join('restaurant:cash-documents');

    // Chi KITCHEN va ADMIN duoc tu dong gia nhap phong restaurant:kds
    if (user && (user.role === 'KITCHEN' || user.role === 'ADMIN')) {
      socket.join('restaurant:kds');
    }

    socket.on('join:room', (roomName: string) => {
      if (typeof roomName !== 'string' || (roomName === 'restaurant:payroll-admin' || roomName.startsWith('staff-session:'))) return;
      if (roomName === 'restaurant:staff') {
        if (isStaff(socket.data.user ?? null)) socket.join(roomName);
        else socket.emit('error', { code: 'FORBIDDEN', message: 'Staff room requires authentication' });
        return;
      }
      if (roomName === 'restaurant:cash-documents') {
        if (socket.data.user?.role === 'CASHIER' || socket.data.user?.role === 'ADMIN') socket.join(roomName);
        else socket.emit('error', { code: 'FORBIDDEN', message: 'Cash documents require cashier or admin role' });
        return;
      }
      if (roomName === 'restaurant:kds') {
        if (socket.data.user?.role === 'KITCHEN' || socket.data.user?.role === 'ADMIN') {
          socket.join(roomName);
        } else {
          socket.emit('error', { code: 'FORBIDDEN', message: 'Chỉ nhân viên Bếp và Admin mới được vào room KDS' });
        }
        return;
      }
      socket.join(roomName);
    });

    socket.on('disconnect', () => {
      // client disconnected
    });
  });
}
