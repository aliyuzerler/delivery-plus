import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { WebhookPayload } from '../providers/payment-provider';

/**
 * Faz 2.3 (ADR-003): the fields an iyzipico webhook's X-IYZ-SIGNATURE-V3 signature covers.
 * Anything else the PSP sends is ignored; the exact values are signed, so no enum is guessed.
 */
export class IyzipicoWebhookDto implements WebhookPayload {
  @ApiProperty({ example: 'PAYMENT_SUCCESS' })
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  iyziEventType!: string;

  @ApiProperty({ example: '12345678' })
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  paymentId!: string;

  @ApiProperty({ example: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d' })
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  paymentConversationId!: string;

  @ApiProperty({ example: 'SUCCESS' })
  @IsString()
  @MinLength(1)
  @MaxLength(32)
  status!: string;
}
