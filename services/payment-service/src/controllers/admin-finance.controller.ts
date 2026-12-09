import { BadRequestException, Controller, DefaultValuePipe, Get, ParseIntPipe, Query, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { JwtAuthGuard, PermissionsGuard, RequirePermissions } from '@food-delivery/shared';
import { AdminFinanceService } from '../services/admin-finance.service';

/** #220: a finance range is at most 31 days; both ends resolve to ISO stamps. */
function financeRange(from?: string, to?: string): { fromIso: string; toIso: string } {
  const fromDate = from ? new Date(from) : new Date(Date.now() - 7 * 24 * 3600_000);
  const toDate = to ? new Date(to) : new Date();
  if (Number.isNaN(fromDate.getTime()) || Number.isNaN(toDate.getTime())) {
    throw new BadRequestException('from/to must be ISO dates');
  }
  const spanMs = toDate.getTime() - fromDate.getTime();
  if (spanMs < 0 || spanMs > 32 * 24 * 3600_000) throw new BadRequestException('from/to must span at most 31 days');
  return { fromIso: fromDate.toISOString(), toIso: toDate.toISOString() };
}

/**
 * Faz 3.3 / #220: the finance views, published under /api/admin/payments/finance/*. Read-only money
 * sight: the daily ledger (paid in, refunded out, courier payouts, commission), the refunds list
 * with the who and the why, and both as CSV for the finance office. Acting on money stays where it
 * already is — the audited refund action (#219) — these views only look. Guards match the payment
 * admin space next door: JWT + permissions (payment-service runs no rate limiter).
 */
@ApiTags('admin')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('admin/payments')
export class AdminFinanceController {
  constructor(private readonly finance: AdminFinanceService) {}

  @Get('finance/daily')
  @RequirePermissions('finance.read')
  @ApiOperation({
    summary: 'The daily finance ledger for a range (finance.read, at most 31 days)',
    description:
      'Per Istanbul day: paid orders and gross volume (COMPLETED payments), refunds and their total, the net, the courier payouts (delivery-service) and the platform commission (order-service, order-day based). A cross-service part that fails leaves its column null and its availability flag false — never a guess.',
  })
  async daily(@Query('from') from: string, @Query('to') to: string) {
    const { fromIso, toIso } = financeRange(from, to);
    return this.finance.daily(fromIso, toIso);
  }

  @Get('finance/refunds')
  @RequirePermissions('finance.read')
  @ApiOperation({
    summary: 'The refunds with the who and the why (finance.read)',
    description: 'Newest first: order, customer, amount, initiator (customer cancellation or support), the support user who asked, the reason and the trigger.',
  })
  async refunds(
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(20), ParseIntPipe) limit: number,
  ) {
    return this.finance.refunds(Math.max(1, page), Math.min(100, Math.max(1, limit)));
  }

  @Get('finance/daily.csv')
  @RequirePermissions('finance.read')
  @ApiOperation({
    summary: 'The daily finance ledger as CSV (finance.read)',
    description: 'Same rows as finance/daily, semicolon-separated with a BOM for Excel. Turkish column headers.',
  })
  async dailyCsv(@Query('from') from: string, @Query('to') to: string, @Res() response: Response): Promise<void> {
    const { fromIso, toIso } = financeRange(from, to);
    const csv = await this.finance.dailyCsv(fromIso, toIso);
    response.setHeader('Content-Type', 'text/csv; charset=utf-8');
    response.setHeader('Content-Disposition', `attachment; filename="finance-daily-${fromIso.slice(0, 10)}_${toIso.slice(0, 10)}.csv"`);
    response.send(csv);
  }
}
