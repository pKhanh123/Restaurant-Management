import { describe, expect, it, vi } from 'vitest';
import type { Server, Socket } from 'socket.io';
import { setupSocketServer } from './socket';
import { currentStaffRevocationEpoch, markStaffSocketRevoked } from '../lib/socket';

describe('staff socket connection', () => {
  function fixture(epoch: number, role: string | null = 'KITCHEN') {
    let connect!: (socket: Socket) => void;
    const io = { use: vi.fn(), on: vi.fn((_event, handler) => { connect = handler; }) };
    setupSocketServer(io as unknown as Server);
    const handlers = new Map<string, (value: string) => void>();
    const socket = {
      data: { user: role ? { id: 3, role } : null, sessionEpoch: epoch }, connected: true,
      join: vi.fn(), on: vi.fn((event, handler) => { handlers.set(event, handler); }),
      disconnect: vi.fn(), emit: vi.fn()
    };
    connect(socket as unknown as Socket);
    return { socket, handlers };
  }
  it('joins KDS synchronously and rejects client attempts to join an internal session room', () => {
    const { socket, handlers } = fixture(currentStaffRevocationEpoch());
    expect(socket.join).toHaveBeenCalledWith('restaurant:kds');
    expect(socket.join).toHaveBeenCalledWith('restaurant:main');
    socket.join.mockClear();
    handlers.get('join:room')!('staff-session:42');
    expect(socket.join).not.toHaveBeenCalled();
    handlers.get('join:room')!('allowed-room');
    expect(socket.join).toHaveBeenCalledWith('allowed-room');
  });
  it('exposes payroll invalidations only to server-verified Admin sessions', () => {
    const admin=fixture(currentStaffRevocationEpoch(),'ADMIN');expect(admin.socket.join).toHaveBeenCalledWith('restaurant:payroll-admin');
    const cashier=fixture(currentStaffRevocationEpoch(),'CASHIER');expect(cashier.socket.join).not.toHaveBeenCalledWith('restaurant:payroll-admin'); cashier.handlers.get('join:room')!('restaurant:payroll-admin'); expect(cashier.socket.join).not.toHaveBeenCalledWith('restaurant:payroll-admin');
  });
  it('admits authorized staff and keeps guest sockets out of the order event room', () => {
    const epoch = currentStaffRevocationEpoch();
    for (const role of ['ADMIN', 'CASHIER', 'KITCHEN']) {
      expect(fixture(epoch, role).socket.join).toHaveBeenCalledWith('restaurant:staff');
    }

    const guest = fixture(epoch, null);
    expect(guest.socket.join).toHaveBeenCalledWith('restaurant:main');
    guest.handlers.get('join:room')!('restaurant:staff');
    expect(guest.socket.join).not.toHaveBeenCalledWith('restaurant:staff');
  });
  it('disconnects a handshake racing a lock without joining any application room', () => {
    const staleEpoch = currentStaffRevocationEpoch();
    markStaffSocketRevoked(3);
    const { socket } = fixture(staleEpoch);
    expect(socket.disconnect).toHaveBeenCalledWith(true);
    expect(socket.join).not.toHaveBeenCalled();
  });
});
