import bcrypt from 'bcryptjs';
import { Prisma, type Role } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { ApiError } from '../../lib/api-error';
import { getSocketIO, markStaffSocketRevoked } from '../../lib/socket';
import { staffSessionRoom } from '../../lib/staff-session';
import { AuditService } from '../audit/audit.service';

type Actor = { id: number; name: string; role: Role };
const publicFields = { id: true, username: true, name: true, role: true, lockedAt: true } as const;
const revoke = (id: number) => { markStaffSocketRevoked(id); getSocketIO()?.in(staffSessionRoom(id)).disconnectSockets(true); };

export const AccountsService = {
  async list(page: number, search: string) {
    const where = search ? { OR: [{ username: { contains: search } }, { name: { contains: search } }] } : {};
    const [items, total] = await prisma.$transaction([
      prisma.user.findMany({ where, select: publicFields, orderBy: { id: 'asc' }, skip: (page-1)*25, take: 25 }),
      prisma.user.count({ where })
    ]);
    return { items, total, page, pageSize: 25 };
  },
  async create(input: { username: string; name: string; role: Role; password: string }, actor: Actor) {
    if (actor.role !== 'ADMIN') throw ApiError.forbidden();
    const passwordHash = await bcrypt.hash(input.password, 12);
    try {
      return await prisma.$transaction(async tx => {
        const user = await tx.user.create({ data: { username: input.username, name: input.name, role: input.role, passwordHash }, select: publicFields });
        await AuditService.logInTransaction(tx, { action: 'USER_CREATED', targetType: 'User', targetId: user.id,
          actorId: actor.id, actorName: actor.name, metadata: { username: user.username, role: user.role } });
        return user;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw ApiError.conflict('Tên đăng nhập đã tồn tại.');
      throw error;
    }
  },
  async update(id: number, input: { role?: Role; password?: string; currentPassword?: string }, actor: Actor) {
    if (actor.role !== 'ADMIN' && id !== actor.id) throw ApiError.forbidden();
    if (input.role && actor.role !== 'ADMIN') throw ApiError.forbidden();
    if (id === actor.id && input.role && input.role !== actor.role) throw ApiError.forbidden('Không tự đổi vai trò của chính mình.');
    const passwordHash = input.password ? await bcrypt.hash(input.password, 12) : undefined;
    const result = await prisma.$transaction(async tx => {
      const admins = input.role ? await tx.$queryRaw<Array<{id:number}>>`
        SELECT id FROM User WHERE role = 'ADMIN' AND lockedAt IS NULL ORDER BY id FOR UPDATE` : [];
      await tx.$queryRaw`SELECT id FROM User WHERE id = ${id} FOR UPDATE`;
      const user = await tx.user.findUnique({ where: { id } });
      if (!user) throw ApiError.notFound('Không tìm thấy tài khoản.');
      if (passwordHash && id === actor.id && (!input.currentPassword || !await bcrypt.compare(input.currentPassword, user.passwordHash))) {
        throw ApiError.unauthorized('Mật khẩu hiện tại không đúng.');
      }
      if (user.role === 'ADMIN' && input.role && input.role !== 'ADMIN' && admins.length <= 1) {
        throw ApiError.forbidden('Phải giữ ít nhất một quản trị viên đang hoạt động.');
      }
      const updated = await tx.user.update({ where: { id }, data: { role: input.role, passwordHash,
        sessionVersion: { increment: 1 } }, select: publicFields });
      await AuditService.logInTransaction(tx, { action: passwordHash ? 'USER_PASSWORD_CHANGED' : 'USER_ROLE_CHANGED',
        targetType: 'User', targetId: id, actorId: actor.id, actorName: actor.name,
        metadata: { previousRole: user.role, role: updated.role, passwordChanged: Boolean(passwordHash) } });
      return updated;
    });
    revoke(id);
    return result;
  }
};
