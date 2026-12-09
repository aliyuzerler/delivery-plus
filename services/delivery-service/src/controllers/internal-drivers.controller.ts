import { Body, Controller, ForbiddenException, Get, HttpCode, HttpStatus, NotFoundException, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { JwtAuthGuard, Roles, RolesGuard, UserRole, Currency } from '@food-delivery/shared';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { EarningsService } from '../services/earnings.service';
import { RatingsService } from '../services/ratings.service';
import { DeliveriesService } from '../services/deliveries.service';
import { LedgerRepository } from '../repositories/ledger.repository';

/** Who may ask for a requeue: only order-service's support re-dispatch flow (#219). */
export const REQUEUE_CALLER = 'system:order-service';

export class RequeueDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export const DRIVER_SUMMARY_CALLER = 'system:driver-service';

export interface StaffDriverSummary {
  earnings: { currency: Currency; pending: string; available: string; balance: string };
  rating: { average: number | null; count: number };
}

/**
 * Internal only: `/internal/...` is never reached through the gateway, and SYSTEM tokens are refused
 * on gateway requests. driver-service's staff driver page (#214) reads the ledger balance and the
 * rating here, the data delivery-service owns.
 */
@ApiExcludeController()
@Controller('internal/deliveries')
export class InternalDriversController {
  constructor(
    private readonly earnings: EarningsService,
    private readonly ratings: RatingsService,
    private readonly deliveries: DeliveriesService,
    private readonly ledger: LedgerRepository,
  ) {}

  @Get('drivers/:driverId/summary')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SYSTEM)
  async summary(
    @Param('driverId', new ParseUUIDPipe()) driverId: string,
    @Req() request: { user?: { sub?: string } },
  ): Promise<StaffDriverSummary> {
    if (request.user?.sub !== DRIVER_SUMMARY_CALLER) throw new ForbiddenException('Only driver-service reads driver summaries');
    const [earnings, rating] = await Promise.all([this.earnings.totalsForStaff(driverId), this.ratings.summaryForStaff(driverId)]);
    return { earnings, rating };
  }

  /**
   * #219: the support re-dispatch — order-service asks for the delivery of an order to be put back
   * in the dispatch queue (driver released, status CREATED, no compensation: the driver never
   * picked up). 404 when the order has no delivery; 409 when it moved past assignment.
   */
  /**
   * Faz 3.3 (#220): payment-service's daily finance ledger reads the courier payout total per
   * Istanbul day. The ledger is delivery-service's own data; every entry type is money owed.
   */
  @Get('finance/payouts-daily')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SYSTEM)
  async payoutsDaily(
    @Query('from') from: string,
    @Query('to') to: string,
    @Req() request: { user?: { sub?: string } },
  ): Promise<{ days: { date: string; payoutTotal: string; entryCount: number }[] }> {
    if (request.user?.sub !== 'system:payment-service') throw new ForbiddenException('Only payment-service reads the payouts');
    const fromDate = new Date(from);
    const toDate = new Date(to);
    if (Number.isNaN(fromDate.getTime()) || Number.isNaN(toDate.getTime())) {
      throw new ForbiddenException('from/to must be ISO dates');
    }
    const spanMs = toDate.getTime() - fromDate.getTime();
    if (spanMs < 0 || spanMs > 32 * 24 * 3600_000) throw new ForbiddenException('from/to must span at most 31 days');
    return { days: await this.ledger.findPayoutsDaily(fromDate.toISOString(), toDate.toISOString()) };
  }

  @Post('by-order/:orderId/requeue')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SYSTEM)
  @HttpCode(HttpStatus.OK)
  async requeueByOrder(
    @Param('orderId', new ParseUUIDPipe()) orderId: string,
    @Body() dto: RequeueDto,
    @Req() request: { user?: { sub?: string } },
  ): Promise<{ requeued: boolean; deliveryId: string }> {
    if (request.user?.sub !== REQUEUE_CALLER) throw new ForbiddenException('Only order-service requeues deliveries');
    const delivery = await this.deliveries.requeueByOrder(orderId, dto.reason);
    if (!delivery) throw new NotFoundException(`Order ${orderId} has no delivery`);
    return { requeued: delivery.status === 'CREATED', deliveryId: delivery.id };
  }
}
