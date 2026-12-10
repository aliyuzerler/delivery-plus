import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type, Transform } from 'class-transformer';
import { IsArray, IsBoolean, IsLatitude, IsLongitude, IsNumber, IsOptional, IsString, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** Faz 5.1: create a zone. `name` is unique among zones. Carries the audit reason. */
export class CreateDeliveryZoneDto {
  @ApiProperty({ minLength: 2, maxLength: 80, example: 'Kadıköy' })
  @IsString()
  @Type(() => String)
  @MinLength(2)
  @MaxLength(80)
  name!: string;

  @ApiProperty({ minimum: -90, maximum: 90, example: 41.0082 })
  @Type(() => Number)
  @IsLatitude()
  latitude!: number;

  @ApiProperty({ minimum: -180, maximum: 180, example: 28.9784 })
  @Type(() => Number)
  @IsLongitude()
  longitude!: number;

  @ApiProperty({ minimum: 0.1, maximum: 30, example: 3 })
  @Type(() => Number)
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0.1)
  @Max(30)
  radiusKm!: number;

  @ApiProperty({ minimum: 0, maximum: 500, example: 29.9, description: 'The zone delivery fee in TRY.' })
  @Type(() => Number)
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0)
  @Max(500)
  deliveryFee!: number;

  @ApiProperty({ minLength: 3, maxLength: 500, description: 'Why, for the audit log.' })
  @IsString()
  @Type(() => String)
  @Transform(trim)
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

/** Faz 5.1: update a zone. Every field optional except the audit reason; absent fields keep their values. */
export class UpdateDeliveryZoneDto {
  @ApiPropertyOptional({ minLength: 2, maxLength: 80 })
  @IsOptional()
  @IsString()
  @Type(() => String)
  @MinLength(2)
  @MaxLength(80)
  name?: string;

  @ApiPropertyOptional({ minimum: -90, maximum: 90 })
  @IsOptional()
  @Type(() => Number)
  @IsLatitude()
  latitude?: number;

  @ApiPropertyOptional({ minimum: -180, maximum: 180 })
  @IsOptional()
  @Type(() => Number)
  @IsLongitude()
  longitude?: number;

  @ApiPropertyOptional({ minimum: 0.1, maximum: 30 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0.1)
  @Max(30)
  radiusKm?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 500 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0)
  @Max(500)
  deliveryFee?: number;

  @ApiPropertyOptional({ description: 'false pauses the zone: restaurants keep their zone visibility, but the zone no longer sets a fee.' })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiProperty({ minLength: 3, maxLength: 500, description: 'Why, for the audit log.' })
  @IsString()
  @Type(() => String)
  @Transform(trim)
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

/** Faz 5.1: replace a restaurant's zone assignments wholesale; carries the audit reason. */
export class SetRestaurantZonesDto {
  @ApiProperty({ type: [String], description: 'Every zone id this restaurant serves. An empty list clears the assignments (back to the radius rule).' })
  @IsArray()
  @IsString({ each: true })
  zoneIds!: string[];

  @ApiProperty({ minLength: 3, maxLength: 500, description: 'Why, for the audit log.' })
  @IsString()
  @Type(() => String)
  @Transform(trim)
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

/** Faz 5.1: delete a zone; carries the audit reason like the other staff actions. */
export class DeleteDeliveryZoneDto {
  @ApiProperty({ minLength: 3, maxLength: 500, description: 'Why, for the audit log.' })
  @IsString()
  @Type(() => String)
  @Transform(trim)
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}
