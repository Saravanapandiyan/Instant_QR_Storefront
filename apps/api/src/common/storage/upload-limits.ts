/** Multer limits for every image upload: one file of at most 5 MB. Use as `FileInterceptor(field, { limits: UPLOAD_LIMITS })`. */
export const UPLOAD_LIMITS = { fileSize: 5 * 1024 * 1024, files: 1 } as const;

/** Picture types accepted for uploads, detected from the file itself (never from its name or the browser's label) */
export const UPLOAD_IMAGE_FORMATS = ['jpeg', 'png', 'webp', 'gif'] as const;
export type UploadImageFormat = (typeof UPLOAD_IMAGE_FORMATS)[number];

export const UPLOAD_EXTENSIONS: Record<UploadImageFormat, string> = {
  jpeg: '.jpg',
  png: '.png',
  webp: '.webp',
  gif: '.gif',
};
