import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsString, IsOptional, IsIn, MaxLength, IsUrl } from 'class-validator';
import { Transform } from 'class-transformer';

const CURRENCIES = ['INR', 'USD'];
const upper = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() : value);

/** POST /credits/checkout */
export class CreateCheckoutDto {
  @ApiProperty({ description: 'The restaurant ID to top up credits for' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  restaurantId: string;

  @ApiProperty({ description: 'The pack ID being purchased' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  packId: string;

  @ApiPropertyOptional({ enum: CURRENCIES, description: 'Currency to pay in (must be one the pack is priced in)' })
  @IsOptional()
  @Transform(upper)
  @IsIn(CURRENCIES)
  currency?: string;

  @ApiPropertyOptional({
    description: 'Absolute URL of the owner billing page to come back to (same origin as the request)',
    example: 'https://example.com/owner/billing',
  })
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  @IsUrl({ require_tld: false, require_protocol: true, protocols: ['http', 'https'] })
  returnUrl?: string;
}

/** POST /credits/purchase (kept for older clients; always goes through Stripe Checkout) */
export class PurchasePackDto extends CreateCheckoutDto {
  @ApiPropertyOptional({
    example: 'STRIPE',
    description: 'Payment method (only STRIPE is used)',
    enum: ['STRIPE', 'RAZORPAY', 'MOCK_CARD'],
  })
  @IsOptional()
  @IsIn(['STRIPE', 'RAZORPAY', 'MOCK_CARD'])
  paymentMethod?: 'STRIPE' | 'RAZORPAY' | 'MOCK_CARD';

  @ApiPropertyOptional({ description: 'Optional client idempotency key' })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  idempotencyKey?: string;
}

/** POST /credits/verify-session */
export class VerifySessionDto {
  @ApiProperty({ description: 'Stripe Checkout session id' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  sessionId: string;
}
