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
export function stripHtml(html: string): string {
  if (!html) return '';
  const raw = removeEditorTags(html);
  const decoded = decodeEntities(raw);
  if (raw !== html) return decoded.trim();

  // Legacy summaries can have a separate validator-escaped storage layer.
  const visible = removeEditorTags(decoded);
  return (visible === decoded ? visible : decodeEntities(visible)).trim();
}