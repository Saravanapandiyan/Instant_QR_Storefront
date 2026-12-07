export declare const UPLOAD_LIMITS: {
    readonly fileSize: number;
    readonly files: 1;
};
export declare const UPLOAD_IMAGE_FORMATS: readonly ["jpeg", "png", "webp", "gif"];
export type UploadImageFormat = (typeof UPLOAD_IMAGE_FORMATS)[number];
export declare const UPLOAD_EXTENSIONS: Record<UploadImageFormat, string>;
