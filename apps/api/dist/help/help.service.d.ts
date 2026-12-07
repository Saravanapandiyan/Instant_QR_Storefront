import { PrismaService } from '../prisma/prisma.service';
import { CreateHelpArticleDto, UpdateHelpArticleDto } from './dto/help-article.dto';
export declare class HelpService {
    private readonly prisma;
    constructor(prisma: PrismaService);
    getArticlesByAudience(audience?: string, category?: string): Promise<{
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
    getAllArticlesAdmin(audience?: string): Promise<{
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
    createArticle(dto: CreateHelpArticleDto): Promise<{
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
    updateArticle(id: string, dto: UpdateHelpArticleDto): Promise<{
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
    private cleanContent;
    deleteArticle(id: string): Promise<{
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
