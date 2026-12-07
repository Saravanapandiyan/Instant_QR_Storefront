import { ApiPropertyOptional } from '@nestjs/swagger';
import { STAFF_ROLES } from '../role-presets';
import { IsEmail, IsIn, IsOptional, IsString, IsArray, IsObject, IsBoolean, MinLength, Matches } from 'class-validator';

export class UpdateStaffDto {
  @ApiPropertyOptional({ example: 'Ramesh Kumar' })
  @IsString()
  @IsOptional()
  name?: string;

  @ApiPropertyOptional({ example: 'ramesh@ananda.com' })
  @IsEmail({}, { message: 'Valid email is required' })
  @IsOptional()
  email?: string;

  @ApiPropertyOptional({ example: '+91' })
  @IsString()
  @IsOptional()
  countryCode?: string;

  @ApiPropertyOptional({ example: '9840123456' })
  @IsString()
  @IsOptional()
  phone?: string;

  @ApiPropertyOptional({ example: 'NewPass123!' })
  @IsString()
  @IsOptional()
  @MinLength(8, { message: 'Password must be at least 8 characters' })
  password?: string;

  @ApiPropertyOptional({ example: '1234' })
  @IsString()
  @IsOptional()
  @Matches(/^(\d{4,6})?$/, { message: 'PIN must be 4 to 6 digits' })
  pinCode?: string;

  @ApiPropertyOptional({ description: 'Remove the PIN' })
  @IsBoolean()
  @IsOptional()
  clearPin?: boolean;

  @ApiPropertyOptional({ example: 'MANAGER' })
  @IsIn(STAFF_ROLES as unknown as string[], { message: 'Role must be MANAGER, CASHIER, KITCHEN or CUSTOM' })
  @IsOptional()
  role?: string;

  @ApiPropertyOptional({ example: ['branch-id-1'] })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  assignedBranches?: string[];

  @ApiPropertyOptional()
  @IsObject()
  @IsOptional()
  permissions?: Record<string, any>;

  @ApiPropertyOptional({ example: true })
  @IsBoolean()
  @IsOptional()
  isActive?: boolean;
}

