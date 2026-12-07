"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.sanitizeArticleHtml = sanitizeArticleHtml;
const sanitize_html_1 = __importDefault(require("sanitize-html"));
const OPTIONS = {
    allowedTags: [
        'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'br', 'hr', 'div', 'span',
        'strong', 'b', 'em', 'i', 'u', 's', 'strike', 'del', 'ins', 'mark', 'small', 'sub', 'sup',
        'blockquote', 'pre', 'code', 'kbd',
        'ul', 'ol', 'li', 'dl', 'dt', 'dd',
        'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'caption',
        'a', 'img', 'figure', 'figcaption',
    ],
    allowedAttributes: {
        a: ['href', 'title', 'target', 'rel'],
        img: ['src', 'alt', 'title', 'width', 'height', 'loading'],
        th: ['colspan', 'rowspan', 'scope'],
        td: ['colspan', 'rowspan'],
        ol: ['start', 'type'],
        '*': ['class'],
    },
    allowedSchemes: ['http', 'https', 'mailto'],
    allowedSchemesByTag: { img: ['https'] },
    allowedSchemesAppliedToAttributes: ['href', 'src'],
    allowProtocolRelative: false,
    disallowedTagsMode: 'discard',
    transformTags: {
        a: (tagName, attribs) => {
            const out = { ...attribs };
            if (out.target === '_blank')
                out.rel = 'noopener noreferrer';
            else
                delete out.target;
            return { tagName, attribs: out };
        },
    },
    exclusiveFilter: (frame) => {
        if (frame.tag === 'img') {
            const src = frame.attribs?.src || '';
            return !(/^https:\/\//i.test(src) || src.startsWith('/uploads/'));
        }
        return false;
    },
};
function sanitizeArticleHtml(html) {
    return (0, sanitize_html_1.default)(String(html || ''), OPTIONS).trim();
}
//# sourceMappingURL=sanitize-article.js.map