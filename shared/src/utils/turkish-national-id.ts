import { Transform } from 'class-transformer';
import { registerDecorator, ValidationOptions } from 'class-validator';

/**
 * The Turkish national ID (TCKN): 11 digits, the first never 0, with the last two digits being
 * checksums — digit 10 is `(sum of digits 1,3,5,7,9 × 7 − sum of digits 2,4,6,8) mod 10` and
 * digit 11 is `(sum of digits 1–10) mod 10`.
 */
export function isValidTurkishNationalId(input: unknown): boolean {
  if (typeof input !== 'string') return false;
  if (!/^[1-9]\d{10}$/.test(input)) return false;
  const digits = [...input].map(Number);
  const tenth = ((digits[0] + digits[2] + digits[4] + digits[6] + digits[8]) * 7
    - (digits[1] + digits[3] + digits[5] + digits[7])) % 10;
  const eleventh = digits.slice(0, 10).reduce((sum, digit) => sum + digit, 0) % 10;
  return digits[9] === tenth && digits[10] === eleventh;
}

export const TURKISH_NATIONAL_ID_MESSAGE = 'nationalIdNumber must be a valid 11-digit Turkish national ID (TCKN).';

/**
 * Validates a Turkish national ID. Leading and trailing spaces are trimmed; invalid input is kept
 * as sent, so the validation error (400) reports it instead of silently dropping it.
 */
export function TurkishNationalId(options?: ValidationOptions): PropertyDecorator {
  return (target: object, propertyKey: string | symbol) => {
    Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))(target, propertyKey);
    registerDecorator({
      name: 'isTurkishNationalId',
      target: target.constructor,
      propertyName: propertyKey as string,
      options: { message: TURKISH_NATIONAL_ID_MESSAGE, ...options },
      validator: {
        validate: (value: unknown) => typeof value === 'string' && isValidTurkishNationalId(value),
      },
    });
  };
}
