import { Controller, DefaultValuePipe, ForbiddenException, Get, ParseIntPipe, Query, Req, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { JwtAuthGuard, PermissionsGuard, RateLimitGuard, RequirePermissions } from '@food-delivery/shared';
import { LedgerRepository } from '../repositories/ledger.repository';

/** #220: a finance range is at most 31 days; both ends resolve to ISO stamps. */
function financeRange(from?: string, to?: string): { fromIso: string; toIso: string } {
  const fromDate = from ? new Date(from) : new Date(Date.now() - 7 * 24 * 3600_000);
  const toDate = to ? new Date(to) : new Date();
  if (Number.isNaN(fromDate.getTime()) || Number.isNaN(toDate.getTime())) {
    throw new ForbiddenException('from/to must be ISO dates');
  }
  const spanMs = toDate.getTime() - fromDate.getTime();
  if (spanMs < 0 || spanMs > 32 * 24 * 3600_000) throw new ForbiddenException('from/to must span at most 31 days');
  return { fromIso: fromDate.toISOString(), toIso: toDate.toISOString() };
}

/** CSV for Excel: BOM + quoted fields; money as-is (TRY decimals), times as ISO. */
function toCsv(rows: string[][]): string {
  const cell = (value: string) => (/[",\n;]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);
  return '﻿' + rows.map((row) => row.map(cell).join(';')).join('\r\n');
}

/**
 * Faz 3.3 / #220: the couriers' side of the finance views. The ledger is delivery-service's own
 * data, so these stay here: per-courier totals for the screen, raw entries as CSV. The daily
 * payout totals for payment-service's daily ledger live in the internal controller next door.
 */
@ApiTags('admin')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard, RateLimitGuard)
@Controller('admin/deliveries')
export class AdminFinanceController {
  constructor(private readonly ledger: LedgerRepository) {}

  @Get('finance/couriers')
  @RequirePermissions('finance.read')
  @ApiOperation({
    summary: "Every courier's ledger totals (finance.read)",
    description: 'Pending, available and balance per courier, busiest first, paginated. Ids are driver ids; the panel shows their short form.',
  })
  async couriers(
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(20), ParseIntPipe) limit: number,
  ): Promise<{
    currency: 'TRY';
    page: number;
    limit: number;
    total: number;
    items: { driverId: string; pending: string; available: string; balance: string; entryCount: number }[];
  }> {
    const safePage = Math.max(1, page);
    const safeLimit = Math.min(100, Math.max(1, limit));
    const { items, total } = await this.ledger.findDriverTotals(safePage, safeLimit);
    return { currency: 'TRY', page: safePage, limit: safeLimit, total, items };
  }

  @Get('finance/couriers.csv')
  @RequirePermissions('finance.read')
  @ApiOperation({
    summary: 'The raw courier ledger entries of a range as CSV (finance.read)',
    description: 'One row per ledger entry: courier, order, delivery, type, amount, status, times. Semicolon-separated, BOM for Excel.',
  })
  async couriersCsv(
    @Query('from') from: string,
    @Query('to') to: string,
    @Res() response: Response,
  ): Promise<void> {
    const { fromIso, toIso } = financeRange(from, to);
    const entries = await this.ledger.findEntriesRange(fromIso, toIso);
    const csv = toCsv([
      ['driverId', 'orderId', 'deliveryId', 'type', 'amount', 'status', 'availableAt', 'createdAt'],
      ...entries.map((entry) => [
        entry.driverId,
        entry.orderId,
        entry.deliveryId,
        entry.type,
        entry.amount,
        entry.status,
        entry.availableAt.toISOString(),
        entry.createdAt.toISOString(),
      ]),
    ]);
    response.setHeader('Content-Type', 'text/csv; charset=utf-8');
    response.setHeader('Content-Disposition', `attachment; filename="courier-ledger-${fromIso.slice(0, 10)}_${toIso.slice(0, 10)}.csv"`);
    response.send(csv);
  }
}
