export declare class CreateTableDto {
    tableNumber: string;
    section?: string;
    capacity?: number;
}
export declare class BulkCreateTablesDto {
    section?: string;
    prefix?: string;
    startNumber: number;
    count: number;
    capacity?: number;
}
export declare class UpdateTableDto {
    tableNumber?: string;
    section?: string;
    capacity?: number;
    isActive?: boolean;
}
export declare class QrTokensDto {
    branchSlug: string;
    tableNumbers?: (string | number)[];
}
