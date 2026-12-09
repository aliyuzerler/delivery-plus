import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';
import {
  AdminAudit,
  CurrentUser,
  JwtAuthGuard,
  JwtPayload,
  PermissionsGuard,
  RequirePermissions,
} from '@food-delivery/shared';
import { DataSource } from 'typeorm';
import { InjectDataSource } from '@nestjs/typeorm';
import { PaymentsService } from '../services/payments.service';
import { Payment } from '../entities/payment.entity';

/** Every support refund carries a reason: it goes to the audit log (ADR 002). */
export class SupportRefundReasonDto {
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

/** The panel's payment card: the money side of an order, without PSP internals. */
export interface AdminPaymentView {
  payment: { id: string; orderId: string; customerId: string; amount: string; status: string; createdAt: Date };
  refund: { id: string; amount: string; reason: string | null; initiatedBy: string; source: string; createdAt: Date } | null;
}

const SERVICE = 'payment-service';
const actorOf = (user: JwtPayload) => ({ id: user.sub, email: user.email ?? null });

/**
 * Faz 3.1 / Order 360 (#219): the payment view of an order for the panel's order detail screen.
 * Reads need `support.read`; the support refund needs `support.act` and is audited. The money moves
 * through the same refund path as every other refund (PaymentProvider, idempotent by payment id).
 */
@ApiTags('admin')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('admin/payments')
export class AdminPaymentsController {
  constructor(
    private readonly paymentsService: PaymentsService,
    @InjectDataSource() private readonly dataSource: DataSource,
  ) {}

  @Get()
  @RequirePermissions('support.read')
  @ApiOperation({
    summary: "An order's latest payment and its refund, if any (support.read)",
    description: 'The panel asks by order id; the answer is the money side of the Order 360 screen.',
  })
  async byOrder(@Query('orderId') orderId: string): Promise<AdminPaymentView> {
    const payment = await this.paymentsService.findLatestByOrderForStaff(orderId);
    return {
      payment: {
        id: payment.id,
        orderId: payment.orderId,
        customerId: payment.customerId,
        amount: payment.amount,
        status: payment.status,
        createdAt: payment.createdAt,
      },
      refund: await this.paymentsService.findRefundForStaff(payment.id),
    };
  }

  @Post(':id/refund')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('support.act')
  @ApiOperation({
    summary: 'Refund a completed payment as support (support.act, reason required)',
    description:
      'The same refund path as the customer cancellation (#56), initiated by staff. Idempotent: a repeated call returns the refunded payment. Audited with the staff actor and reason.',
  })
  async refund(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: SupportRefundReasonDto,
  ): Promise<Pick<Payment, 'id' | 'orderId' | 'status'>> {
    const refunded = await this.paymentsService.refund(id, user.sub, user.role, dto.reason);
    // ADR 002: audited with a deterministic id, so a retry is one event, not two. The refund is the
    // action; if this write fails, the refund stands and the loss is only the audit row (logged).
    try {
      await AdminAudit.record(this.dataSource, {
        actor: actorOf(user),
        permission: 'support.act',
        action: 'payment.refund',
        targetType: 'PAYMENT',
        targetId: id,
        reason: dto.reason,
        before: { status: 'COMPLETED' },
        after: { status: 'REFUNDED' },
        service: SERVICE,
        eventId: `support-refund:${id}`,
      });
    } catch (error) {
      console.error(`Audit write failed for support refund of payment ${id}: ${String(error)}`);
    }
    return { id: refunded.id, orderId: refunded.orderId, status: refunded.status };
  }
}
