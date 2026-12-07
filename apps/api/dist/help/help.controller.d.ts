import { HelpService } from './help.service';
import { CreateHelpArticleDto, UpdateHelpArticleDto } from './dto/help-article.dto';
export declare class HelpController {
    private readonly helpService;
    constructor(helpService: HelpService);
    getArticles(audience?: string, category?: string): Promise<{
        category: string;
        id: string;
        slug: string;
        createdAt: Date;
        updatedAt: Date;
        title: string;
        sortOrder: number;
        content: string;
        audience: string;
        isPublished: boolean;
    }[]>;
    getArticleBySlug(slug: string): Promise<{
        category: string;
        id: string;
        slug: string;
        createdAt: Date;
        updatedAt: Date;
        title: string;
        sortOrder: number;
        content: string;
        audience: string;
        isPublished: boolean;
    }>;
    getAllAdmin(audience?: string): Promise<{
        category: string;
        id: string;
        slug: string;
        createdAt: Date;
        updatedAt: Date;
        title: string;
        sortOrder: number;
        content: string;
        audience: string;
        isPublished: boolean;
    }[]>;
    create(dto: CreateHelpArticleDto): Promise<{
        category: string;
        id: string;
        slug: string;
        createdAt: Date;
        updatedAt: Date;
        title: string;
        sortOrder: number;
        content: string;
        audience: string;
        isPublished: boolean;
    }>;
    update(id: string, dto: UpdateHelpArticleDto): Promise<{
        category: string;
        id: string;
        slug: string;
        createdAt: Date;
        updatedAt: Date;
        title: string;
        sortOrder: number;
        content: string;
        audience: string;
        isPublished: boolean;
    }>;
    delete(id: string): Promise<{
        category: string;
        id: string;
        slug: string;
        createdAt: Date;
        updatedAt: Date;
        title: string;
        sortOrder: number;
        content: string;
        audience: string;
        isPublished: boolean;
    }>;
}
