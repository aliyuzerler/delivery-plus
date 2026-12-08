/**
 * Turkey launch: every amount in the platform — quotes, order totals, payments, refunds, driver
 * earnings — is Turkish lira (`TRY`, minor unit kuruş). Single source so the OpenAPI contract,
 * the services and the seeds cannot drift apart.
 */
export const CURRENCY = 'TRY' as const;

export type Currency = typeof CURRENCY;
