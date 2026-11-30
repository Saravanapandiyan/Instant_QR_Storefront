import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  Min,
} from 'class-validator';

export class CreateBranchDto {
  @ApiProperty({
    example: 'd9b1a5b8-5f21-4d32-b7e1-8f244190c123',
    description: 'ID of the parent restaurant concept this branch belongs to',
  })
  @IsUUID('4', { message: 'restaurantId must be a valid UUID' })
  @IsNotEmpty({ message: 'restaurantId is required' })
  restaurantId!: string;

  @ApiProperty({
    example: 'Downtown Branch',
    description: 'The physical display name of this branch',
  })
  @IsString()
  @IsNotEmpty({ message: 'Branch name is required' })
  name!: string;

  @ApiPropertyOptional({
    example: 'ananda-downtown',
    description:
      'Optional custom URL slug for this branch storefront (/r/:slug). Auto-generated if omitted.',
  })
  @IsString()
  @IsOptional()
  @Matches(/^[a-z0-9-]+$/, {
    message: 'Slug must contain only lowercase letters, numbers, and hyphens',
  })
  slug?: string;

  @ApiProperty({
    example: '102 Main Street, Suite 4',
    description: 'Physical address of this branch location',
  })
  @IsString()
  @IsNotEmpty({ message: 'Physical address is required' })
  address!: string;

  @ApiPropertyOptional({
    example: 9.9252,
    description: 'Branch latitude coordinate for in-store geofencing',
  })
  @IsNumber()
  @Min(-90)
  @Max(90)
  @IsOptional()
  latitude?: number;

  @ApiPropertyOptional({
    example: 78.1198,
    description: 'Branch longitude coordinate for in-store geofencing',
  })
  @IsNumber()
  @Min(-180)
  @Max(180)
  @IsOptional()
  longitude?: number;

  @ApiPropertyOptional({
    example: 100,
    description: 'Allowed ordering radius in meters around the branch coordinates',
    default: 100,
  })
  @IsInt()
  @Min(10)
  @Max(5000)
  @IsOptional()
  orderRadiusMeters?: number;

  @ApiPropertyOptional({
    example: true,
    description: 'Whether customers must be within the branch radius to place orders',
    default: true,
  })
  @IsBoolean()
  @IsOptional()
  geofenceEnabled?: boolean;

  @ApiPropertyOptional({
    example: '+1',
    description: 'International phone dialing code (e.g. +1, +91, +44)',
  })
  @IsString()
  @IsOptional()
  countryCode?: string;

  @ApiPropertyOptional({
    example: '9876543210',
    description: 'Branch contact phone number',
  })
  @IsString()
  @IsOptional()
  phone?: string;

  @ApiPropertyOptional({
    example: 'INR',
    description: 'Operational billing currency for this branch (e.g. INR, USD, EUR, AED)',
    default: 'INR',
  })
  @IsString()
  @IsOptional()
  currency?: string;
}
