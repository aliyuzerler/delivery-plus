import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';
import {
  CurrentUser,
  JwtAuthGuard,
  JwtPayload,
  PermissionsGuard,
  RateLimitGuard,
  RequirePermissions,
} from '@food-delivery/shared';
import { AdminOrderSupportService } from '../services/admin-order-support.service';

const actorOf = (user: JwtPayload) => ({ id: user.sub, email: user.email ?? null });

/** Every support action carries a reason (ADR 002): it goes to the audit log and the timeline. */
export class SupportActionReasonDto {
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

/** A note is the reason itself: what support wants the next reader to know. */
export class SupportNoteDto {
  @IsString()
  @MinLength(3)
  @MaxLength(1000)
  note!: string;
}

/**
 * Faz 3.1 / Order 360 (#217 + #219): the panel's order detail screen — the order, its timeline,
 * and the support actions. Reads need `support.read`; every action needs `support.act` and a
 * reason, and is audited in the same transaction as the change.
 */
@ApiTags('admin')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard, RateLimitGuard)
@Controller('admin/orders')
export class AdminOrderActionsController {
  constructor(private readonly support: AdminOrderSupportService) {}

  @Get(':id')
  @RequirePermissions('support.read')
  @ApiOperation({ summary: 'The order with its items (staff with support.read)' })
  detail(@Param('id', ParseUUIDPipe) id: string) {
    return this.support.detail(id);
  }

  @Get(':id/timeline')
  @RequirePermissions('support.read')
  @ApiOperation({ summary: 'The order timeline: status changes and support notes (support.read)' })
  timeline(@Param('id', ParseUUIDPipe) id: string) {
    return this.support.timeline(id);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('support.act')
  @ApiOperation({
    summary: 'Cancel the order as the platform (support.act, reason required)',
    description:
      'The deliberate support path, not the customer window rules. order.cancelled then refunds the customer and releases (past pickup, compensates) the driver exactly as any other cancellation.',
  })
  cancel(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: JwtPayload, @Body() dto: SupportActionReasonDto) {
    return this.support.cancel(actorOf(user), id, dto.reason);
  }

  @Post(':id/redeliver')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('support.act')
  @ApiOperation({
    summary: 'Re-dispatch an order whose driver never picked it up (support.act, reason required)',
    description:
      'Only DRIVER_ASSIGNED orders: releases the driver, requeues the delivery and returns the order to READY_FOR_PICKUP, where auto-dispatch assigns a new driver.',
  })
  redeliver(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: JwtPayload, @Body() dto: SupportActionReasonDto) {
    return this.support.redeliver(actorOf(user), id, dto.reason);
  }

  @Post(':id/notes')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('support.act')
  @ApiOperation({ summary: 'Leave an internal note on the order timeline (support.act)' })
  note(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: JwtPayload, @Body() dto: SupportNoteDto) {
    return this.support.note(actorOf(user), id, dto.note);
  }
}
