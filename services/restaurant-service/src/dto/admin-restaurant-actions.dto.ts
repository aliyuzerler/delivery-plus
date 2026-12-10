import { ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsNumber, IsString, Max, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';
import { ReviewRestaurantApplicationDto } from './restaurant-application.dto';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** Every staff mutation carries a reason for the audit log (ADR 002). Never shown to the owner. */
export class AdminRestaurantReasonDto {
  @ApiProperty({ minLength: 3, maxLength: 500, description: 'Why, for the audit log. Not shown to the owner.' })
  @IsString()
  @Transform(trim)
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

/** `POST /admin/restaurants/:id/review` (#215): the #208 review, plus the audit reason. */
export class AdminReviewRestaurantDto extends ReviewRestaurantApplicationDto {
  @ApiProperty({ minLength: 3, maxLength: 500, description: 'Why, for the audit log. The `note` is what the owner reads.' })
  @IsString()
  @Transform(trim)
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

/** #307: staff sets (0.01–50 km, like the owner) or clears (null) the delivery radius, with a reason. */
export class AdminSetDeliveryRadiusDto {
  @ApiProperty({ minimum: 0.01, maximum: 50, nullable: true, example: 5, description: 'Kilometres; null clears the setting.' })
  @ValidateIf((dto) => dto.deliveryRadiusKm !== null && dto.deliveryRadiusKm !== undefined)
  @Type(() => Number)
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0.01)
  @Max(50)
  deliveryRadiusKm!: number | null;

  @ApiProperty({ example: 'müşterilerden gelen şikâyetler üzerine daraltıldı' })
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

/**
 * Faz 5.4: staff sets (0–0.25, i.e. 0 %–25 %) or clears (null = the platform default)
 * this restaurant's marketplace commission rate, with a reason. Audited like the radius.
 */
export class AdminSetCommissionRateDto {
  @ApiProperty({ minimum: 0, maximum: 0.25, nullable: true, example: 0.12, description: 'Fraction; null returns the restaurant to the platform default.' })
  @ValidateIf((dto) => dto.commissionRate !== null && dto.commissionRate !== undefined)
  @Type(() => Number)
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0)
  @Max(0.25)
  commissionRate!: number | null;

  @ApiProperty({ example: 'sözleşme yenilemesi: büyük restoran %8' })
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}
