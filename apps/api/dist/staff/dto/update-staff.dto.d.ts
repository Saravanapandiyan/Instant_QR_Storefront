export declare class UpdateStaffDto {
    name?: string;
    email?: string;
    countryCode?: string;
    phone?: string;
    password?: string;
    pinCode?: string;
    clearPin?: boolean;
    role?: string;
    assignedBranches?: string[];
    permissions?: Record<string, any>;
    isActive?: boolean;
}
