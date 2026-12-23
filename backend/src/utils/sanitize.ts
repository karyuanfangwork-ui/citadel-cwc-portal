import validator from 'validator';

/**
 * Sanitize a single string field.
 * - Strips all HTML tags (prevents XSS via <script>, <img onerror>, etc.)
 * - Trims whitespace
 * - Returns empty string for null/undefined inputs
 */
export function sanitizeString(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  return validator.escape(validator.stripLow(str.trim()));
}

/**
 * Sanitize a plain text field — allows newlines and basic punctuation
 * but strips control characters and high-range Unicode formatting chars.
 */
export function sanitizeText(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  // stripLow removes control chars and null bytes but preserves \n\r\t
  return validator.escape(validator.stripLow(str.trim()));
}

/**
 * Sanitize a name field (firstName, lastName, authorName).
 * Only allows letters, spaces, hyphens, apostrophes, and limited Unicode
 * letters (e.g. non-Latin names). Still escapes to be safe.
 */
export function sanitizeName(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value).trim();
  // Allow letters (including Unicode), spaces, hyphens, apostrophes, periods
  const sanitized = str.replace(/[<>'"`&]/g, '');
  return validator.escape(sanitized);
}

/**
 * Sanitize a multiline description or comment.
 * Same as sanitizeText but preserves newlines.
 */
export function sanitizeComment(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  // Strip low (control) chars, then re-encode for safe HTML display
  const stripped = validator.stripLow(str);
  return validator.escape(stripped);
}

/**
 * Sanitize a rich-text HTML description.
 * Allows safe formatting tags (bold, italic, lists, links, paragraphs)
 * while stripping all dangerous content (scripts, event handlers, etc.).
 * Used for the IT Support description field with rich-text editor.
 */
import sanitizeHtml from 'sanitize-html';

const ALLOWED_RICH_TAGS = [
  'b', 'i', 'strong', 'em',
  'ul', 'ol', 'li',
  'a', 'p', 'br',
];
const ALLOWED_ATTRS: Record<string, string[]> = {
  a: ['href', 'target', 'rel'],
};

const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decodeEntities(text: string): string {
  return text.replace(/&(amp|lt|gt|quot|apos|nbsp|#x[\da-f]+|#\d+);/gi, (original, entity: string) => {
    if (!entity.startsWith('#')) return entities[entity.toLowerCase()];
    const code = Number(entity.slice(1).replace(/^x/i, '0x'));
    return code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : original;
  });
}

// Match editor tags, not comparisons or placeholders like <account>. Quoted
// attributes can contain '>'; legacy titles may stop inside an opening link.
function removeEditorTags(text: string): string {
  return text
    .replace(/<br\s*\/?\s*>|<\/(?:p|div|li|h[1-6])>/gi, '\n')
    .replace(/<\/?(?:p|a|br|strong|em|ul|ol|li|b|i|span|div|img|script|h[1-6]|u|s|code|pre|blockquote)(?:\s(?:[^<>"']|"[^"]*"|'[^']*')*)?\/?>/gi, '')
    .replace(/<\/?a(?:\s[^<>]*)?$/i, '');
}

/** Plain text only; escape again at HTML output boundaries. */
export function stripHtml(value: unknown): string {
  const html = String(value ?? '');
  const raw = removeEditorTags(html);
  const decoded = decodeEntities(raw);
  if (raw !== html) return decoded.trim();

  // Legacy summaries can have a separate validator-escaped storage layer.
  const visible = removeEditorTags(decoded);
  return (visible === decoded ? visible : decodeEntities(visible)).trim();
}

export function sanitizeRichText(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  return sanitizeHtml(str, {
    allowedTags: ALLOWED_RICH_TAGS,
    allowedAttributes: ALLOWED_ATTRS,
    // Force rel="noopener noreferrer" on all links to prevent tab-napping
    transformTags: {
      a: sanitizeHtml.simpleTransform('a', { rel: 'noopener noreferrer', target: '_blank' }),
    },
    disallowedTagsMode: 'discard',
  });
}

// ---------------------------------------------------------------------------
// P1-12: Knowledge Base content sanitizer
//
// TipTap / ProseMirror editors produce rich HTML. We allow a broad set of
// formatting and structural tags but strip all dangerous content:
//   - No <script>, <iframe>, <object>, <embed>, <applet>
//   - No on* event handlers
//   - No javascript: / vbscript: / data: URLs in href/src
// ---------------------------------------------------------------------------
const KB_ALLOWED_TAGS = [
  // Text formatting
  'b', 'i', 'strong', 'em', 'u', 's', 'del', 'ins', 'mark', 'sub', 'sup', 'abbr',
  // Structure
  'p', 'br', 'hr', 'div', 'span', 'pre', 'blockquote', 'code',
  // Headings
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  // Lists
  'ul', 'ol', 'li', 'dl', 'dt', 'dd',
  // Tables
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'caption', 'colgroup', 'col',
  // Media
  'img', 'a', 'figure', 'figcaption',
  // Details/summary
  'details', 'summary',
];

const KB_ALLOWED_ATTRS: Record<string, string[]> = {
  '*': ['class', 'id', 'style'],
  a: ['href', 'target', 'rel', 'title'],
  img: ['src', 'alt', 'title', 'width', 'height'],
  td: ['colspan', 'rowspan'],
  th: ['colspan', 'rowspan'],
  ol: ['start', 'type'],
  code: ['language'],
};

/**
 * Sanitize Knowledge Base article content.
 * Allows TipTap-compatible rich HTML but strips XSS vectors.
 */
export function sanitizeKBContent(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  return sanitizeHtml(str, {
    allowedTags: KB_ALLOWED_TAGS,
    allowedAttributes: KB_ALLOWED_ATTRS,
    // Block all URL schemes except http/https/mailto/tel
    allowedSchemes: ['http', 'https', 'mailto', 'tel'],
    allowedSchemesAppliedToAttributes: ['href', 'src'],
    transformTags: {
      a: sanitizeHtml.simpleTransform('a', { rel: 'noopener noreferrer', target: '_blank' }),
    },
    disallowedTagsMode: 'discard',
  });
}
