export declare class CreateBranchDto {
    restaurantId: string;
    name: string;
    slug?: string;
    address: string;
    latitude?: number;
    longitude?: number;
    orderRadiusMeters?: number;
    geofenceEnabled?: boolean;
    countryCode?: string;
    phone?: string;
    currency?: string;
}
