import { Transform } from 'class-transformer';
import { registerDecorator, ValidationOptions } from 'class-validator';

/**
 * Turkish mobile numbering plan: national number `5XXXXXXXXX` (10 digits) under the `5xx` range —
 * 50x/55x Türk Telekom, 53x Turkcell, 54x Vodafone. E.164: `+905XXXXXXXXX`.
 */
const NATIONAL_MOBILE = /^5\d{9}$/;

/**
 * Normalizes a Turkish mobile number to E.164 (`+905XXXXXXXXX`), or returns null when it isn't one.
 * Turkey-launch counterpart of #152's Egyptian rules; the apps copy the same case table. Accepts the
 * local form `05XXXXXXXXX` and the international forms `+90`, `0090` or `90` followed by the number
 * (with or without its leading 0), with spaces, dashes, dots or parentheses. Landlines, other
 * countries and wrong lengths are rejected.
 */
export function normalizeTurkishMobile(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const compact = input.trim().replace(/[\s\-.()]/g, '');
  if (!/^\+?\d+$/.test(compact)) return null;

  let national: string;
  if (compact.startsWith('+90')) national = compact.slice(3);
  else if (compact.startsWith('0090')) national = compact.slice(4);
  else if (compact.startsWith('+')) return null;
  else if (compact.startsWith('90') && compact.length >= 12) national = compact.slice(2);
  else if (compact.startsWith('0')) national = compact.slice(1);
  else return null;

  if (national.startsWith('0')) national = national.slice(1);
  return NATIONAL_MOBILE.test(national) ? `+90${national}` : null;
}

export const TURKISH_MOBILE_MESSAGE =
  'Enter a Turkish mobile number, e.g. 0532 123 45 67 or +90 532 123 45 67 (Türk Telekom 50x/55x, Turkcell 53x, Vodafone 54x).';

/**
 * Validates a Turkish mobile number and stores it normalized to E.164. Invalid input is kept as
 * sent, so the validation error (400) reports it instead of silently dropping it.
 */
export function TurkishMobile(options?: ValidationOptions): PropertyDecorator {
  return (target: object, propertyKey: string | symbol) => {
    // A blank value means "no phone" (clears it on update); @IsOptional() then skips validation.
    Transform(({ value }) => (typeof value === 'string' && value.trim() === '' ? null : (normalizeTurkishMobile(value) ?? value)))(
      target,
      propertyKey,
    );
    registerDecorator({
      name: 'isTurkishMobile',
      target: target.constructor,
      propertyName: propertyKey as string,
      options: { message: TURKISH_MOBILE_MESSAGE, ...options },
      validator: {
        validate: (value: unknown) => normalizeTurkishMobile(value) === value,
      },
    });
  };
}
