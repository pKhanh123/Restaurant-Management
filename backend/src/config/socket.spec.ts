import { describe, expect, it, vi } from 'vitest';
import type { Server, Socket } from 'socket.io';
import { setupSocketServer } from './socket';
import { currentStaffRevocationEpoch, markStaffSocketRevoked } from '../lib/socket';

describe('staff socket connection', () => {
  function fixture(epoch: number) {
    let connect!: (socket: Socket) => void;
    const io = { use: vi.fn(), on: vi.fn((_event, handler) => { connect = handler; }) };
    setupSocketServer(io as unknown as Server);
    const handlers = new Map<string, (value: string) => void>();
    const socket = {
      data: { user: { id: 3, role: 'KITCHEN' }, sessionEpoch: epoch }, connected: true,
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
  it('disconnects a handshake racing a lock without joining any application room', () => {
    const staleEpoch = currentStaffRevocationEpoch();
    markStaffSocketRevoked(3);
    const { socket } = fixture(staleEpoch);
    expect(socket.disconnect).toHaveBeenCalledWith(true);
    expect(socket.join).not.toHaveBeenCalled();
  });
});
