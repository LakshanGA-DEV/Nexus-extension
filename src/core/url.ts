import type { ResourceType } from './types';

/** Only these may be stored from untrusted input or opened by NEXUS. */
export function isWebUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string' || raw.length > 8192) return false;
  try {
    const u = new URL(raw);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

const TRACKING = /^(utm_[a-z_]+|fbclid|gclid|dclid|msclkid|yclid|igshid|mc_cid|mc_eid|_hsenc|_hsmi)$/i;

/**
 * Comparison key for duplicate detection. Keeps scheme, port, meaningful query
 * parameters and route-style fragments (#/x, #!x, #inbox/x). Never used to open a page.
 */
export function canonicalize(raw: string): string {
  if (!isWebUrl(raw)) return raw;
  const u = new URL(raw);
  const host = u.hostname.replace(/^www\./, '').replace(/\.$/, '');
  const port = u.port ? `:${u.port}` : '';
  const path = u.pathname.length > 1 ? u.pathname.replace(/\/+$/, '') || '/' : '/';
  const params = [...u.searchParams].filter(([k]) => !TRACKING.test(k));
  params.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const query = params.length ? `?${new URLSearchParams(params)}` : '';
  const frag = u.hash.slice(1);
  const hash = frag.startsWith('!') || frag.includes('/') ? u.hash : '';
  return `${u.protocol}//${host}${port}${path}${query}${hash}`;
}

export function domainOf(raw: string): string {
  try { return new URL(raw).hostname.replace(/^www\./, ''); } catch { return ''; }
}

/** A suggestion from the URL and og:type only; the user can change it. */
export function classify(raw: string, ogType = ''): ResourceType {
  if (!isWebUrl(raw)) return 'bookmark';
  const u = new URL(raw);
  const host = u.hostname.replace(/^www\./, '');
  const path = u.pathname.toLowerCase();
  if (host === 'github.com' && path.split('/').filter(Boolean).length >= 2) return 'repository';
  if ((host === 'youtube.com' && path === '/watch') || host === 'youtu.be' || host === 'vimeo.com') return 'video';
  if (host === 'arxiv.org' || host === 'doi.org' || host.endsWith('openreview.net')) return 'paper';
  if (host.startsWith('docs.') || /^\/docs?(\/|$)/.test(path) || host.endsWith('readthedocs.io')) return 'documentation';
  if (['coursera.org', 'udemy.com', 'edx.org', 'nptel.ac.in'].includes(host)) return 'course';
  if (/\/(tutorials?)(\/|$)/.test(path)) return 'tutorial';
  if (/\/(careers|jobs|internships?)(\/|$)/.test(path)) return 'opportunity';
  if (host.startsWith('blog.') || /^\/blog(\/|$)/.test(path)) return 'blog';
  if (ogType.toLowerCase() === 'article') return 'article';
  return 'bookmark';
}
