import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Faz 2.4 (ADR-003): a restaurant's payout registration — the data the marketplace's sub-merchant
 * onboarding needs (IBAN, vergi dairesi, …) and the PSP's answer (subMerchantKey once ACTIVE).
 * One profile per restaurant; the owner submits it, payment-service registers it with the PSP.
 */
export class PayoutProfiles1700000000008 implements MigrationInterface {
  name = 'PayoutProfiles1700000000008';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "restaurant_payout_profiles" (
        "id" uuid PRIMARY KEY,
        "restaurantId" uuid NOT NULL UNIQUE REFERENCES "restaurants"("id") ON DELETE CASCADE,
        "iban" varchar(26) NOT NULL,
        "taxOffice" varchar(120) NOT NULL,
        "contactName" varchar(200) NOT NULL,
        "email" varchar(255) NOT NULL,
        "city" varchar(120) NOT NULL,
        "address" text NOT NULL,
        "subMerchantKey" varchar(64),
        "subMerchantStatus" varchar(20) NOT NULL DEFAULT 'PENDING',
        "subMerchantRejectionReason" varchar(300),
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "restaurant_payout_profiles"`);
  }
}
