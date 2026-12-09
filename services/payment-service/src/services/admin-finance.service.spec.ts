import { Refund } from '../entities/refund.entity';
import { AdminFinanceService, FinanceDayView } from './admin-finance.service';
import { PaymentsRepository } from '../repositories/payments.repository';
import { OrderServiceClient } from '../common/order-service.client';
import { DeliveryServiceClient } from '../common/delivery-service.client';

const paidDay = (date: string, paidCount: number, grossTotal: string) => ({ date, paidCount, grossTotal });
const refundDay = (date: string, refundCount: number, refundTotal: string) => ({ date, refundCount, refundTotal });

describe('AdminFinanceService (#220 finance views)', () => {
  let payments: { findPaidDaily: jest.Mock; findRefundsDaily: jest.Mock; findRefundsForStaff: jest.Mock };
  let orderClient: { commissionDaily: jest.Mock };
  let deliveryClient: { payoutsDaily: jest.Mock };
  let service: AdminFinanceService;

  beforeEach(() => {
    payments = {
      findPaidDaily: jest.fn().mockResolvedValue([paidDay('2026-12-08', 8, '1120.40')]),
      findRefundsDaily: jest.fn().mockResolvedValue([refundDay('2026-12-08', 2, '75.98')]),
      findRefundsForStaff: jest.fn(),
    };
    orderClient = { commissionDaily: jest.fn().mockResolvedValue([{ date: '2026-12-08', commissionTotal: '96.20', orderCount: 8 }]) };
    deliveryClient = { payoutsDaily: jest.fn().mockResolvedValue([{ date: '2026-12-08', payoutTotal: '240.00', entryCount: 8 }]) };
    service = new AdminFinanceService(
      payments as unknown as PaymentsRepository,
      orderClient as unknown as OrderServiceClient,
      deliveryClient as unknown as DeliveryServiceClient,
    );
  });

  it('merges the money picture per Istanbul day: paid in, refunded out, net, couriers, commission', async () => {
    const daily = await service.daily('2026-12-01T00:00:00Z', '2026-12-08T00:00:00Z');

    expect(daily.currency).toBe('TRY');
    expect(daily.courierPayoutsAvailable).toBe(true);
    expect(daily.commissionAvailable).toBe(true);
    expect(daily.days).toHaveLength(1);
    expect(daily.days[0]).toEqual({
      date: '2026-12-08',
      paidCount: 8,
      gross: '1120.40',
      refundsCount: 2,
      refunded: '75.98',
      net: '1044.42',
      courierPayouts: '240.00',
      commission: '96.20',
    } satisfies FinanceDayView);
  });

  it('a day exists in the ledger even when only one part saw it', async () => {
    payments.findPaidDaily.mockResolvedValue([paidDay('2026-12-07', 3, '300.00'), paidDay('2026-12-08', 1, '50.00')]);
    payments.findRefundsDaily.mockResolvedValue([]);
    orderClient.commissionDaily.mockResolvedValue([]);
    deliveryClient.payoutsDaily.mockResolvedValue([]);

    const daily = await service.daily('2026-12-01T00:00:00Z', '2026-12-08T00:00:00Z');
    expect(daily.days.map((day) => day.date)).toEqual(['2026-12-07', '2026-12-08']);
    expect(daily.days[0]).toMatchObject({ gross: '300.00', refunded: '0.00', net: '300.00', courierPayouts: '0.00' });
  });

  it('a failed sibling leaves its column null and its flag false — never a fake number', async () => {
    deliveryClient.payoutsDaily.mockRejectedValue(new Error('delivery down'));
    orderClient.commissionDaily.mockRejectedValue(new Error('order down'));

    const daily = await service.daily('2026-12-01T00:00:00Z', '2026-12-08T00:00:00Z');
    expect(daily.courierPayoutsAvailable).toBe(false);
    expect(daily.commissionAvailable).toBe(false);
    expect(daily.days[0].courierPayouts).toBeNull();
    expect(daily.days[0].commission).toBeNull();
    // Ama paranın kendi tarafı hâlâ tam yanıt verir
    expect(daily.days[0]).toMatchObject({ gross: '1120.40', refunded: '75.98', net: '1044.42' });
  });

  it('the refunds list carries the who and the why', async () => {
    payments.findRefundsForStaff.mockResolvedValue({
      total: 1,
      items: [
        {
          id: 'r1',
          orderId: 'o1',
          customerId: 'c1',
          amount: '37.99',
          currency: 'TRY',
          initiatedBy: 'SUPPORT',
          requestedBy: 'staff-1',
          reason: 'gecikme',
          source: 'support',
          createdAt: new Date('2026-12-08T10:00:00Z'),
        } as Refund,
      ],
    });

    const list = await service.refunds(1, 20);
    expect(list.items[0]).toMatchObject({ orderId: 'o1', amount: '37.99', initiatedBy: 'SUPPORT', requestedBy: 'staff-1', reason: 'gecikme' });
  });

  it('daily.csv has the Turkish header row and one row per day', async () => {
    const csv = await service.dailyCsv('2026-12-01T00:00:00Z', '2026-12-08T00:00:00Z');
    const lines = csv.replace(/^\uFEFF/, '').trimEnd().split('\r\n');
    expect(lines[0]).toBe('tarih;odemesi_tamamlanan_siparis;brut_ciro_TRY;iade_sayisi;iade_tutari_TRY;net_TRY;kurye_odemeleri_TRY;platform_komisyonu_TRY');
    expect(lines[1]).toBe('2026-12-08;8;1120.40;2;75.98;1044.42;240.00;96.20');
  });
});
