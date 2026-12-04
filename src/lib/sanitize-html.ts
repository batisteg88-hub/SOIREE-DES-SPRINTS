const ALLOWED_TAGS = new Set([
  'h2',
  'h3',
  'p',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
  'ul',
  'ol',
  'li',
  'strong',
  'em',
  'b',
  'i',
  'br',
  'span',
  'div',
]);

const ALLOWED_ATTR = new Set(['class']);

/** Allowlist sanitizer for AI-generated competition summaries. */
export function sanitizeSummaryHtml(raw: string): string {
  if (!raw) return '';
  let out = raw
    .replace(/<\s*(script|style|iframe|object|embed|link|meta|svg|math)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
    .replace(/<\s*(script|style|iframe|object|embed|link|meta|svg|math)[^>]*\/?\s*>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src|xlink:href)\s*=\s*(['"])\s*javascript:[^'"]*\2/gi, '');

  out = out.replace(/<\/?([a-z0-9]+)(\s[^>]*)?>/gi, (full, tag: string, attrs?: string) => {
    const name = tag.toLowerCase();
    const closing = full.startsWith('</');
    if (!ALLOWED_TAGS.has(name)) return '';
    if (closing) return `</${name}>`;
    if (name === 'br') return '<br />';
    let safeAttrs = '';
    if (attrs) {
      const classMatch = attrs.match(/\sclass\s*=\s*("([^"]*)"|'([^']*)')/i);
      if (classMatch && ALLOWED_ATTR.has('class')) {
        const val = (classMatch[2] ?? classMatch[3] ?? '').replace(/[<>"'`]/g, '');
        if (val) safeAttrs = ` class="${val}"`;
      }
    }
    return `<${name}${safeAttrs}>`;
  });

  return out;
}
