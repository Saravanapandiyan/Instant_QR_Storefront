import { request } from '../../../lib/api-client';
import type {
  ImageCandidate,
  ImageStatus,
  PhotoCredit,
  QueueResult,
} from '../../ai-images/aiImagesApi';

export interface MenuItem {
  name: string;
  /** English version when the menu is in another language */
  nameEn?: string;
  descriptionEn?: string;
  price: number;
  description: string;
  imageUrl: string;
  imageCredit?: PhotoCredit;
  generateImage?: boolean;
  allowDuplicate?: boolean;
  // Display only; stripped before saving (see toImportPayload)
  imageStatus?: ImageStatus;
  imageCandidates?: ImageCandidate[];
  candidatesFor?: string;
}

export interface MenuCategory {
  name: string;
  nameEn?: string;
  items: MenuItem[];
}

export interface QuickSetupPayload {
  restaurantName: string;
  currency: string;
  serviceType: string;
  address: string;
  latitude: number;
  longitude: number;
  orderRadiusMeters: number;
  geofenceEnabled: boolean;
  tablesCount: number;
  staffName?: string;
  staffEmail?: string;
  staffPassword?: string;
  staffRole?: string;
  staffPin?: string;
  categories: MenuCategory[];
}

export interface QuickSetupResponse {
  success: boolean;
  message: string;
  restaurant: {
    id: string;
    name: string;
    slug: string;
    currency: string;
    creditBalance: number;
  };
  branch: {
    id: string;
    name: string;
    slug: string;
    storefrontPath: string;
  };
  counts: {
    categoriesCount: number;
    productsCount: number;
    freeCredits: number;
  };
  aiImages?: QueueResult | null;
  staff?: {
    name: string;
    email?: string;
    role: string;
    pinCode: string;
  } | null;
}

export const quickSetupApi = {
  importMenuFile: async (file: File): Promise<{ success: boolean; categories: MenuCategory[] }> => {
    const formData = new FormData();
    formData.append('file', file);
    return request('/ai/menu-import', {
      method: 'POST',
      data: formData,
    });
  },

  generateDescription: async (dishName: string, categoryName?: string): Promise<{ success: boolean; description: string }> => {
    return request('/ai/generate-description', {
      method: 'POST',
      data: { dishName, categoryName },
    });
  },

  submitQuickSetup: async (payload: QuickSetupPayload): Promise<QuickSetupResponse> => {
    return request('/ai/quick-setup', {
      method: 'POST',
      data: payload,
    });
  },

  bulkImportToConcept: async (restaurantId: string, categories: MenuCategory[]): Promise<any> => {
    return request('/ai/bulk-import-menu', {
      method: 'POST',
      data: { restaurantId, categories },
    });
  },
};
