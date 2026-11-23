/**
 * Neutral placeholder image (MASTER_PROMPT <placeholder_content>): tile colour, slot label and
 * size, with a transparent background so the themed tile colour (light/dark) shows through.
 * Returned as SVG text by the apps' /media/placeholder route. The label is escaped and
 * truncated, so a crafted URL cannot inject markup.
 */
export const PLACEHOLDER_MAX_SIDE = 4000;

const escapeXml = (s: string): string =>
  s.replace(
    /[<>&'"]/g,
    (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c] ?? c,
  );

export function placeholderSvg(width: number, height: number, label: string): string {
  const w = Math.min(Math.max(Math.trunc(width), 1), PLACEHOLDER_MAX_SIDE);
  const h = Math.min(Math.max(Math.trunc(height), 1), PLACEHOLDER_MAX_SIDE);
  const text = escapeXml(label.slice(0, 80));
  const fontSize = Math.round(Math.min(w, h) / 18);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${text}">
<g fill="none" stroke="#7A7975" stroke-opacity="0.25" stroke-width="${Math.max(1, Math.round(w / 400))}"><path d="M0 0L${w} ${h}M${w} 0L0 ${h}"/></g>
<ellipse cx="${w / 2}" cy="${h * 0.86}" rx="${w * 0.22}" ry="${h * 0.025}" fill="#7A7975" fill-opacity="0.18"/>
<text x="50%" y="46%" text-anchor="middle" font-family="system-ui,sans-serif" font-size="${fontSize}" font-weight="600" fill="#7A7975">${text}</text>
<text x="50%" y="${46 + 100 / 18 + 2}%" text-anchor="middle" font-family="ui-monospace,monospace" font-size="${Math.round(fontSize * 0.7)}" fill="#7A7975">PLACEHOLDER ${w}x${h}</text>
</svg>`;
}

/** Parses "1600x2000" with bounds; returns null when invalid. */
export function parsePlaceholderSize(size: string): { width: number; height: number } | null {
  const match = /^(\d{1,4})x(\d{1,4})$/.exec(size);
  if (!match) return null;
  const width = Number(match[1]);
  const height = Number(match[2]);
  if (width < 1 || height < 1 || width > PLACEHOLDER_MAX_SIDE || height > PLACEHOLDER_MAX_SIDE)
    return null;
  return { width, height };
}
