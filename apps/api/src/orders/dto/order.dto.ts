import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsEnum,
  IsArray,
  ValidateNested,
  IsInt,
  Min,
  Max,
  IsBoolean,
  IsNumber,
  ArrayMinSize,
  ArrayMaxSize,
  MaxLength,
  Matches,
  IsIn,
} from 'class-validator';
import { Type } from 'class-transformer';
import { OrderType, PaymentMethod, OrderStatus, PaymentStatus } from '@prisma/client';

export class OrderItemDto {
  @IsString()
  @IsNotEmpty()
  productId: string;

  @IsInt()
  @Min(1)
  @Max(99)
  quantity: number;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class CreateOrderDto {
  @IsString()
  @IsNotEmpty()
  branchSlug: string;

  @IsString()
  @IsNotEmpty()
  customerName: string;

  @IsString()
  @IsNotEmpty()
  customerPhone: string;

  @IsOptional()
  @IsString()
  tableNumber?: string;

  @IsOptional()
  @IsEnum(OrderType)
  orderType?: OrderType;

  @IsOptional()
  @IsString()
  orderNotes?: string;

  @IsOptional()
  @IsEnum(PaymentMethod)
  paymentMethod?: PaymentMethod;

  @IsOptional()
  @IsString()
  turnstileToken?: string;

  @IsOptional()
  @IsString()
  language?: string;

  @IsOptional()
  @IsNumber()
  @Min(-90)
  @Max(90)
  customerLat?: number;

  @IsOptional()
  @IsNumber()
  @Min(-180)
  @Max(180)
  customerLng?: number;

  /** Sent by the storefront once per "Place order" tap so a retried request returns the same order */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  clientRequestId?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => OrderItemDto)
  items: OrderItemDto[];
}

const STATUS_ALT = Object.values(OrderStatus).join('|');
const STATUS_LIST = new RegExp(`^(${STATUS_ALT})(,(${STATUS_ALT}))*$`);

/** Query of GET /orders/restaurant/:restaurantId */
export class OwnerOrdersQueryDto {
  @IsOptional()
  @IsString()
  status?: string;

  /** Comma list of order statuses, e.g. CONFIRMED,PREPARING,READY */
  @IsOptional()
  @IsString()
  @Matches(STATUS_LIST, {
    message: 'statuses must be a comma list of order statuses',
  })
  statuses?: string;

  @IsOptional()
  @IsString()
  branchId?: string;

  @IsOptional()
  @IsString()
  startDate?: string;

  @IsOptional()
  @IsString()
  endDate?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  limit?: number;
}

export class UpdateOrderStatusDto {
  @IsEnum(OrderStatus)
  status: OrderStatus;

  @IsOptional()
  @IsEnum(PaymentStatus)
  paymentStatus?: PaymentStatus;

  @IsOptional()
  @IsString()
  cancelReason?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(180)
  prepTimeMinutes?: number;
}

export class UpdatePaymentStatusDto {
  @IsEnum(PaymentStatus)
  paymentStatus: PaymentStatus;
}

export class UpdatePaymentSettingsDto {
  @IsNotEmpty()
  @IsBoolean()
  enableCash: boolean;

  @IsOptional()
  @IsBoolean()
  enableUpi?: boolean;

  @IsOptional()
  @IsString()
  upiId?: string;

  @IsOptional()
  @IsString()
  upiName?: string;

  /** PERSONAL: customers pay by scanning / saving the QR (UPI apps block "open app" links to personal IDs).
   *  MERCHANT: business UPI ID, the "Open UPI app" button works. Empty: not chosen yet (both shown). */
  @IsOptional()
  @IsIn(['PERSONAL', 'MERCHANT', ''])
  upiType?: 'PERSONAL' | 'MERCHANT' | '';

  @IsOptional()
  @IsBoolean()
  enableTax?: boolean;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  taxRate?: number;

  @IsOptional()
  @IsString()
  gstNumber?: string;
}

