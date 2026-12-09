import { BadRequestException, Controller, DefaultValuePipe, ForbiddenException, Get, Param, ParseUUIDPipe, ParseIntPipe, Query, Req, UseGuards } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { JwtAuthGuard, Roles, RolesGuard, UserRole } from '@food-delivery/shared';
import { OrdersRepository } from '../repositories/orders.repository';

/**
 * Internal only (`/internal/...` is never reached through the gateway). restaurant-service's staff
 * restaurant page (#214) shows how many orders the restaurant received today; delivery-service's
 * operations board (#218) reads the orders stuck in the kitchen.
 */
@ApiExcludeController()
@Controller('internal/orders')
export class InternalOrdersController {
  constructor(private readonly orders: OrdersRepository) {}

  @Get('restaurants/:restaurantId/today')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SYSTEM)
  async today(
    @Param('restaurantId', new ParseUUIDPipe()) restaurantId: string,
    @Req() request: { user?: { sub?: string } },
  ): Promise<{ restaurantId: string; ordersToday: number }> {
    if (request.user?.sub !== 'system:restaurant-service') throw new ForbiddenException('Only restaurant-service reads this');
    return { restaurantId, ordersToday: await this.orders.countTodayForRestaurant(restaurantId) };
  }

  /**
   * Faz 3.2 (#218): delivery-service's live operations board — the orders that have been in the
   * kitchen longer than the board's threshold. Lean rows: the board draws the queue, identities stay
   * out (short ids on the panel).
   */
  /**
   * Faz 3.3 (#220): payment-service's finance views read the platform commission per Istanbul
   * day. Order-day based (the fee split is fixed at checkout, before any payment timing).
   */
  @Get('finance/commission-daily')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SYSTEM)
  async commissionDaily(
    @Query('from') from: string,
    @Query('to') to: string,
    @Req() request: { user?: { sub?: string } },
  ): Promise<{ days: { date: string; commissionTotal: string; orderCount: number }[] }> {
    if (request.user?.sub !== 'system:payment-service') throw new ForbiddenException('Only payment-service reads the commission');
    const { fromIso, toIso } = financeRange(from, to);
    return { days: await this.orders.findCommissionDaily(fromIso, toIso) };
  }

  @Get('ops/stuck-in-kitchen')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SYSTEM)
  async stuckInKitchen(
    @Query('olderThanMinutes', new DefaultValuePipe(30), ParseIntPipe) olderThanMinutes: number,
    @Req() request: { user?: { sub?: string } },
  ): Promise<{ orders: { id: string; restaurantId: string; customerId: string; status: string; updatedAt: string }[] }> {
    if (request.user?.sub !== 'system:delivery-service') throw new ForbiddenException('Only delivery-service reads the ops board');
    const olderThan = new Date(Date.now() - Math.max(1, Math.min(olderThanMinutes, 240)) * 60_000);
    const stuck = await this.orders.findStuckInKitchen(olderThan);
    return {
      orders: stuck.map((order) => ({
        id: order.id,
        restaurantId: order.restaurantId,
        customerId: order.customerId,
        status: order.status,
        updatedAt: order.updatedAt.toISOString(),
      })),
    };
  }
}

/** #220: a finance range is at most 31 days; both ends resolve to ISO stamps. */
export function financeRange(from: string, to: string): { fromIso: string; toIso: string } {
  const fromDate = new Date(from);
  const toDate = new Date(to);
  if (Number.isNaN(fromDate.getTime()) || Number.isNaN(toDate.getTime())) {
    throw new BadRequestException('from/to must be ISO dates');
  }
  const spanMs = toDate.getTime() - fromDate.getTime();
  if (spanMs < 0 || spanMs > 32 * 24 * 3600_000) throw new BadRequestException('from/to must span at most 31 days');
  return { fromIso: fromDate.toISOString(), toIso: toDate.toISOString() };
}
