import { Injectable, Logger } from '@nestjs/common';
import { PaymentsRepository } from '../repositories/payments.repository';
import { OrderServiceClient } from '../common/order-service.client';
import { DeliveryServiceClient } from '../common/delivery-service.client';
import { Refund } from '../entities/refund.entity';

/** One day of the finance ledger (#220). All amounts TRY, two decimals, as the ledgers keep them. */
export interface FinanceDayView {
  date: string;
  paidCount: number;
  gross: string;
  refundsCount: number;
  refunded: string;
  net: string;
  courierPayouts: string | null;
  commission: string | null;
}

export interface FinanceDailyView {
  currency: 'TRY';
  from: string;
  to: string;
  /** Which cross-service parts answered: a money view never fakes a missing part. */
  courierPayoutsAvailable: boolean;
  commissionAvailable: boolean;
  /** Commission is grouped by the ORDER's day (the fee split is fixed at checkout, before payment timing). */
  commissionIsOrderDayBased: true;
  days: FinanceDayView[];
}

export interface FinanceRefundView {
  id: string;
  orderId: string;
  customerId: string;
  amount: string;
  currency: string;
  initiatedBy: string;
  requestedBy: string | null;
  reason: string;
  source: string;
  createdAt: string;
}

/** Two-decimal TRY string addition, on cents: the source columns are decimal(10,2). */
function sumMoney(a: string, b: string): string {
  return ((Math.round(parseFloat(a) * 100) + Math.round(parseFloat(b) * 100)) / 100).toFixed(2);
}

/**
 * Faz 3.3 / #220: the finance views, assembled by the service that owns the money movement. The
 * daily ledger merges what payment-service knows (paid in, refunded out) with what its siblings
 * own — the courier payouts (delivery-service) and the platform commission (order-service). A
 * sibling that fails leaves its column null and its flag false, loudly; the rest of the ledger
 * still answers, and the panel shows the gap instead of a guess.
 */
@Injectable()
export class AdminFinanceService {
  private readonly logger = new Logger(AdminFinanceService.name);

  constructor(
    private readonly payments: PaymentsRepository,
    private readonly orderClient: OrderServiceClient,
    private readonly deliveryClient: DeliveryServiceClient,
  ) {}

  async daily(fromIso: string, toIso: string): Promise<FinanceDailyView> {
    const [paidDays, refundDays, payoutsDays, commissionDays] = await Promise.all([
      this.payments.findPaidDaily(fromIso, toIso),
      this.payments.findRefundsDaily(fromIso, toIso),
      this.settle(this.deliveryClient.payoutsDaily(fromIso, toIso), null),
      this.settle(this.orderClient.commissionDaily(fromIso, toIso), null),
    ]);

    // Merge by date: a day exists in the ledger if any part saw it, with zeros where nothing moved.
    const byDate = new Map<string, FinanceDayView>();
    const day = (date: string): FinanceDayView => {
      let row = byDate.get(date);
      if (!row) {
        row = { date, paidCount: 0, gross: '0.00', refundsCount: 0, refunded: '0.00', net: '0.00', courierPayouts: null, commission: null };
        byDate.set(date, row);
      }
      return row;
    };
    for (const paid of paidDays) {
      const row = day(paid.date);
      row.paidCount = paid.paidCount;
      row.gross = paid.grossTotal;
    }
    for (const refund of refundDays) {
      const row = day(refund.date);
      row.refundsCount = refund.refundCount;
      row.refunded = refund.refundTotal;
    }
    if (payoutsDays) {
      const payoutByDate = new Map(payoutsDays.map((payout) => [payout.date, payout.payoutTotal]));
      // A part that ANSWERED fills every ledger day: an empty day is 0.00, not a guess. Null stays
      // for the part that did not answer at all.
      for (const date of byDate.keys()) day(date).courierPayouts = payoutByDate.get(date) ?? '0.00';
    }
    if (commissionDays) {
      const commissionByDate = new Map(commissionDays.map((commission) => [commission.date, commission.commissionTotal]));
      for (const date of byDate.keys()) day(date).commission = commissionByDate.get(date) ?? '0.00';
    }

    for (const row of byDate.values()) row.net = sumMoney(row.gross, `-${row.refunded}`);

    return {
      currency: 'TRY',
      from: fromIso,
      to: toIso,
      courierPayoutsAvailable: payoutsDays !== null,
      commissionAvailable: commissionDays !== null,
      commissionIsOrderDayBased: true,
      days: [...byDate.values()].sort((a, b) => (a.date < b.date ? -1 : 1)),
    };
  }

  async refunds(page: number, limit: number): Promise<{ currency: 'TRY'; page: number; limit: number; total: number; items: FinanceRefundView[] }> {
    const { items, total } = await this.payments.findRefundsForStaff(page, limit);
    return { currency: 'TRY', page, limit, total, items: items.map(viewRefund) };
  }

  /** The daily ledger as CSV, for the finance office: same rows, semicolons, BOM for Excel. */
  async dailyCsv(fromIso: string, toIso: string): Promise<string> {
    const daily = await this.daily(fromIso, toIso);
    const cell = (value: string | number | null) => (value === null ? '' : String(value));
    const rows = [
      [
        'tarih',
        'odemesi_tamamlanan_siparis',
        'brut_ciro_TRY',
        'iade_sayisi',
        'iade_tutari_TRY',
        'net_TRY',
        'kurye_odemeleri_TRY',
        'platform_komisyonu_TRY',
      ],
      ...daily.days.map((dayRow) => [
        dayRow.date,
        dayRow.paidCount,
        dayRow.gross,
        dayRow.refundsCount,
        dayRow.refunded,
        dayRow.net,
        cell(dayRow.courierPayouts),
        cell(dayRow.commission),
      ]),
    ];
    return '﻿' + rows.map((row) => row.map((value) => (/[",\n;]/.test(String(value)) ? `"${String(value).replace(/"/g, '""')}"` : String(value))).join(';')).join('\r\n');
  }

  /** A cross-service part that fails is a null column with its flag false, never a fake number. */
  private async settle<T>(read: Promise<T>, fallback: T): Promise<T> {
    try {
      return await read;
    } catch (error) {
      this.logger.error(`Finance ledger part failed (${String(error)}); its column will be empty`);
      return fallback;
    }
  }
}

function viewRefund(refund: Refund): FinanceRefundView {
  return {
    id: refund.id,
    orderId: refund.orderId,
    customerId: refund.customerId,
    amount: refund.amount,
    currency: refund.currency,
    initiatedBy: refund.initiatedBy,
    requestedBy: refund.requestedBy,
    reason: refund.reason,
    source: refund.source,
    createdAt: refund.createdAt.toISOString(),
  };
}
