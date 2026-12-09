import { BadRequestError, ForbiddenError, NotFoundError } from '@food-delivery/shared';
import {
  PayoutProfilesService,
  isValidIbanChecksum,
  maskIban,
  normalizePayoutInput,
} from '../services/payout-profiles.service';
import { PayoutProfilesRepository } from '../repositories/payout-profiles.repository';
import { PaymentOnboardingClient } from '../common/payment-onboarding.client';
import { RestaurantsRepository } from '../repositories/restaurants.repository';
import { Restaurant } from '../entities/restaurant.entity';

const restaurant = (overrides: Partial<Restaurant> = {}): Restaurant => ({
  id: 'r1',
  ownerId: 'owner-1',
  name: 'Duman Kebap',
  address: 'Test Cad. 1',
  latitude: 41.01,
  longitude: 28.97,
  deliveryRadiusKm: '5',
  status: 'OPEN' as Restaurant['status'],
  approvalStatus: 'APPROVED',
  submittedAt: null,
  approvedAt: new Date(),
  approvalNote: null,
  legalName: 'Test Kebap Ltd.',
  tradeRegistryNumber: '98765',
  vkn: '1234567890',
  contactPhone: '+905321234567',
  cuisineTags: [],
  createdAt: new Date(),
  updatedAt: new Date(),
  ...overrides,
});

/** Geçerli bir TR IBAN'ı: sağlama (mod-97) doğru olan bilinen bir örnektir. */
const VALID_IBAN = 'TR330006100519786457841326';

const dto = { iban: VALID_IBAN, taxOffice: 'Kadıköy', contactName: 'Ayşe Yılmaz', email: 'owner@example.com', city: 'İstanbul', address: 'Test Cad. 1' };

describe('PayoutProfilesService (Faz 2.4 / ADR-003)', () => {
  const profiles = {
    findByRestaurantId: jest.fn(),
    upsertPending: jest.fn(),
    markActive: jest.fn(),
    markRejected: jest.fn(),
  };
  const restaurants = { findById: jest.fn() };
  const onboarding = { onboard: jest.fn() };
  const service = new PayoutProfilesService(
    profiles as unknown as PayoutProfilesRepository,
    restaurants as unknown as RestaurantsRepository,
    onboarding as unknown as PaymentOnboardingClient,
  );
  const profileRow = (status: string) => ({
    iban: VALID_IBAN,
    taxOffice: 'Kadıköy',
    contactName: 'Ayşe Yılmaz',
    email: 'owner@example.com',
    city: 'İstanbul',
    address: 'Test Cad. 1',
    subMerchantKey: status === 'ACTIVE' ? 'sm-1' : null,
    subMerchantStatus: status,
    subMerchantRejectionReason: status === 'REJECTED' ? '3001: IBAN unvan ile eşleşmiyor' : null,
    updatedAt: new Date(),
  });

  beforeEach(() => {
    jest.clearAllMocks();
    restaurants.findById.mockResolvedValue(restaurant());
    profiles.upsertPending.mockImplementation(async () => profileRow('PENDING'));
    profiles.findByRestaurantId.mockImplementation(async () => profileRow('ACTIVE'));
  });

  describe('IBAN doğrulaması', () => {
    it('biçim: TR + 24 hane; boşluklar normalize edilir', () => {
      expect(normalizePayoutInput({ ...dto, iban: `TR33 0006 1005 1978 6457 8413 26` }).iban).toBe(VALID_IBAN);
    });

    it('mod-97 sağlaması: bilinen geçerli IBAN kabul, bozuk hane reddedilir', () => {
      expect(isValidIbanChecksum(VALID_IBAN)).toBe(true);
      expect(() => normalizePayoutInput({ ...dto, iban: VALID_IBAN.slice(0, -1) + '9' })).toThrow(BadRequestError);
      expect(() => normalizePayoutInput({ ...dto, iban: 'TR00' })).toThrow(/26 karakter/);
    });

    it('görünüm maskeleme: IBAN tanınabilir ama kopyalanamaz', () => {
      const masked = maskIban(VALID_IBAN);
      expect(masked.startsWith('TR')).toBe(true);
      expect(masked.endsWith('1326')).toBe(true);
      expect(masked).not.toContain('00061');
    });
  });

  describe('gönderim akışı', () => {
    it('PSP kabul ederse profil ACTIVE olur ve anahtar saklanır', async () => {
      onboarding.onboard.mockResolvedValue({ succeeded: true, subMerchantKey: 'sm-1' });
      const view = await service.submit('r1', 'owner-1', dto);

      expect(onboarding.onboard).toHaveBeenCalledWith(
        expect.objectContaining({
          restaurantId: 'r1',
          legalName: 'Test Kebap Ltd.',
          taxNumber: '1234567890',
          gsmNumber: '+905321234567',
          iban: VALID_IBAN,
        }),
      );
      expect(profiles.markActive).toHaveBeenCalledWith('r1', 'sm-1');
      expect(profiles.markRejected).not.toHaveBeenCalled();
      expect(view.subMerchantStatus).toBe('ACTIVE');
    });

    it('PSP reddederse profil REJECTED olur ve gerekçe görüntüye çıkar', async () => {
      onboarding.onboard.mockResolvedValue({ succeeded: false, refusalReason: '3001: IBAN unvan ile eşleşmiyor' });
      // ilk çağrı: yeniden gönderim öncesi mevcut profil yok; son çağrı: REJECTED görünümü
      profiles.findByRestaurantId.mockResolvedValueOnce(null).mockResolvedValueOnce(profileRow('REJECTED'));
      const view = await service.submit('r1', 'owner-1', dto);

      expect(profiles.markRejected).toHaveBeenCalledWith('r1', '3001: IBAN unvan ile eşleşmiyor');
      expect(view.subMerchantStatus).toBe('REJECTED');
      expect(view.subMerchantRejectionReason).toContain('IBAN');
    });

    it('yeniden gönderim kabul edilmiş kaydı günceller: mevcut anahtarla PUT, asla çift kayıt değil', async () => {
      profiles.findByRestaurantId.mockResolvedValueOnce(profileRow('ACTIVE'));
      onboarding.onboard.mockResolvedValue({ succeeded: true, subMerchantKey: 'sm-1' });
      await service.submit('r1', 'owner-1', dto);
      expect(onboarding.onboard).toHaveBeenCalledWith(expect.objectContaining({ subMerchantKey: 'sm-1' }));
    });

    it('taşıma hatası fırlar: profil PENDING kalır, sahip yeniden deneyebilir', async () => {
      onboarding.onboard.mockRejectedValue(new Error('HTTP 502'));
      await expect(service.submit('r1', 'owner-1', dto)).rejects.toThrow('HTTP 502');
      expect(profiles.markActive).not.toHaveBeenCalled();
      expect(profiles.markRejected).not.toHaveBeenCalled();
    });
  });

  describe('erişim ve önkoşul', () => {
    it('başkasının restoranı için 403', async () => {
      await expect(service.submit('r1', 'owner-2', dto)).rejects.toThrow(ForbiddenError);
      await expect(service.get('r1', 'owner-2')).rejects.toThrow(ForbiddenError);
    });

    it('onaylanmamış restoran ödeme kaydı açamaz', async () => {
      restaurants.findById.mockResolvedValueOnce(restaurant({ approvalStatus: 'SUBMITTED' }));
      await expect(service.submit('r1', 'owner-1', dto)).rejects.toThrow(/onaylı restoran/);
    });

    it('kayıt yoksa GET 404 verir', async () => {
      profiles.findByRestaurantId.mockResolvedValueOnce(null);
      await expect(service.get('r1', 'owner-1')).rejects.toThrow(NotFoundError);
    });

    it('restoran yoksa 404', async () => {
      restaurants.findById.mockResolvedValueOnce(null);
      await expect(service.submit('r1', 'owner-1', dto)).rejects.toThrow(NotFoundError);
    });
  });
});
