import { STAFF_ROLES } from '../../staff/role-presets';
import { IsString, IsOptional, IsNumber, IsArray, ValidateNested, IsBoolean, IsInt, Min, Max, IsIn, ArrayMaxSize, ArrayNotEmpty, MaxLength, MinLength, Matches } from 'class-validator';
import { Type } from 'class-transformer';

export class ImageCreditDto {
  @IsIn(['unsplash', 'pexels'])
  source: 'unsplash' | 'pexels';

  @IsString()
  name: string;

  @IsString()
  link: string;

  @IsString()
  @IsOptional()
  downloadLocation?: string;
}

export class MenuItemDto {
  @IsString()
  name: string;

  /** English version of a dish imported in another language */
  @IsString()
  @IsOptional()
  nameEn?: string;

  @IsString()
  @IsOptional()
  descriptionEn?: string;

  @IsNumber()
  @Min(0, { message: 'Price cannot be negative' })
  @Max(10_000_000)
  price: number;

  @IsString()
  @IsOptional()
  description?: string;

  @IsString()
  @IsOptional()
  imageUrl?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => ImageCreditDto)
  imageCredit?: ImageCreditDto;

  @IsBoolean()
  @IsOptional()
  generateImage?: boolean;

  /** Import even though the category already has a dish with this name */
  @IsBoolean()
  @IsOptional()
  allowDuplicate?: boolean;
}

export class MenuCategoryDto {
  @IsString()
  name: string;

  @IsString()
  @IsOptional()
  nameEn?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => MenuItemDto)
  items: MenuItemDto[];
}

export class QuickSetupDto {
  @IsString()
  restaurantName: string;

  @IsString()
  @IsOptional()
  currency?: string;

  @IsString()
  @IsOptional()
  serviceType?: string; // DINE_IN, TAKEAWAY, BOTH

  // Main branch location
  @IsString()
  @IsOptional()
  address?: string;

  @IsNumber()
  @Min(-90)
  @Max(90)
  @IsOptional()
  latitude?: number;

  @IsNumber()
  @Min(-180)
  @Max(180)
  @IsOptional()
  longitude?: number;

  @IsInt()
  @Min(10)
  @Max(5000)
  @IsOptional()
  orderRadiusMeters?: number;

  @IsBoolean()
  @IsOptional()
  geofenceEnabled?: boolean;

  @IsNumber()
  @IsOptional()
  tablesCount?: number;

  @IsString()
  @IsOptional()
  staffName?: string;

  @IsString()
  @IsOptional()
  staffEmail?: string;

  @IsString()
  @IsOptional()
  @MinLength(8, { message: 'Staff password must be at least 8 characters' })
  staffPassword?: string;

  @IsIn(STAFF_ROLES as unknown as string[])
  @IsOptional()
  staffRole?: string; // CASHIER, KITCHEN, MANAGER

  @IsString()
  @IsOptional()
  @Matches(/^(\d{4,6})?$/, { message: 'PIN must be 4 to 6 digits' })
  staffPin?: string; // 4-6 digit PIN

  @IsArray()
  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => MenuCategoryDto)
  categories?: MenuCategoryDto[];
}

export class GenerateDescriptionDto {
  @IsString()
  dishName: string;

  @IsString()
  @IsOptional()
  categoryName?: string;
}

export class SearchDishImageDto {
  @IsString()
  dishName: string;

  @IsString()
  @IsOptional()
  categoryName?: string;

  /** Skip the cache and search again */
  @IsBoolean()
  @IsOptional()
  refresh?: boolean;
}

export class BulkImportMenuDto {
  @IsString()
  restaurantId: string;

  @IsArray()
  @ArrayNotEmpty()
  @ValidateNested({ each: true })
  @Type(() => MenuCategoryDto)
  categories: MenuCategoryDto[];
}

export class QueueImagesDto {
  @IsString()
  restaurantId: string;

  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  productIds: string[];

  /** Sending the same key again returns the first result instead of queueing twice */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  idempotencyKey?: string;
}

export class RetryImagesDto {
  @IsString()
  restaurantId: string;
}

export class TranslateMenuDto {
  @IsString()
  restaurantId: string;

  @IsArray()
  @IsString({ each: true })
  @ArrayMaxSize(12)
  targetLanguages: string[]; // e.g. ['hi', 'ta', 'te', 'es', 'ar']
}

export class UpdateTranslationDto {
  @IsString()
  langCode: string;

  @IsString()
  name: string;

  @IsString()
  @IsOptional()
  description?: string;
}
