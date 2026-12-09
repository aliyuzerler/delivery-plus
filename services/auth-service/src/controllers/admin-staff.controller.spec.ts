import { Reflector } from '@nestjs/core';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { PERMISSIONS_KEY, PermissionsGuard } from '@food-delivery/shared';
import { AdminStaffController } from './admin-staff.controller';
import { AcceptStaffInvitationDto, InviteStaffDto } from '../dto/staff.dto';
import { AdminAccountsController } from './admin-accounts.controller';

describe('AdminStaffController (#216)', () => {
  it('needs staff.manage on every route', () => {
    for (const route of ['list', 'templates', 'invite', 'listInvitations', 'setPermissions', 'disable', 'enable'] as const) {
      expect(new Reflector().get(PERMISSIONS_KEY, AdminStaffController.prototype[route])).toEqual(['staff.manage']);
    }
    expect(Reflect.getMetadata('__guards__', AdminStaffController)).toContain(PermissionsGuard);
  });

  it('lists pending invitations and invites with a copyable link (Faz 3.5)', async () => {
    const staff = { listInvitations: jest.fn(), invite: jest.fn() };
    const controller = new AdminStaffController(staff as never);
    const pending = { items: [{ id: 'inv-1', email: 'a@b.test', permissions: ['support.read'], invitedBy: 'u1', createdAt: new Date(), expiresAt: new Date() }] };
    staff.listInvitations.mockResolvedValueOnce(pending);
    await expect(controller.listInvitations()).resolves.toBe(pending);

    await controller.invite({ email: 'a@b.test', permissions: ['support.read'], reason: 'yeni destekçi' } as never, { sub: 'u1' } as never, 'tr', undefined);
    expect(staff.invite).toHaveBeenCalledWith({ id: 'u1', email: null }, 'a@b.test', ['support.read'], 'yeni destekçi', 'tr', expect.any(String));
  });

  it('needs users.manage on the account actions (#215)', () => {
    for (const route of ['suspend', 'reactivate', 'revokeSessions'] as const) {
      expect(new Reflector().get(PERMISSIONS_KEY, AdminAccountsController.prototype[route])).toEqual(['users.manage']);
    }
  });
});

describe('staff DTOs (#216)', () => {
  it('accepts only known permissions and lowercases the email', async () => {
    const dto = plainToInstance(InviteStaffDto, { email: ' New.Agent@Example.COM ', permissions: ['support.read'], reason: 'New hire' });
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.email).toBe('new.agent@example.com');
    const bad = await validate(plainToInstance(InviteStaffDto, { email: 'x@example.com', permissions: ['root'], reason: 'r' }));
    expect(bad.map((e) => e.property)).toEqual(expect.arrayContaining(['permissions', 'reason']));
  });

  it('asks staff for a password of at least 12 characters', async () => {
    const base = { token: 'a'.repeat(43), fullName: 'Mona Ali', phone: '05321234567' };
    expect((await validate(plainToInstance(AcceptStaffInvitationDto, { ...base, password: 'elevenchars' }))).map((e) => e.property)).toEqual(['password']);
    expect(await validate(plainToInstance(AcceptStaffInvitationDto, { ...base, password: 'twelve-chars' }))).toHaveLength(0);
  });
});
