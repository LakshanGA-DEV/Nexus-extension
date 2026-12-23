import type { Resource } from './types';

/** Longest stored notes (20,000 characters) stay well under this. */
const MAX_TOKENS = 12_000;

export function tokenize(...parts: string[]): string[] {
  const out = new Set<string>();
  for (const part of parts) {
    for (const t of part.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().split(/[^\p{L}\p{N}]+/u)) {
      if (t) out.add(t.slice(0, 40));
      if (out.size >= MAX_TOKENS) return [...out];
    }
  }
  return [...out];
}

export function normalizeTags(input: string | string[]): string[] {
  const list = Array.isArray(input) ? input : input.split(',');
  return [...new Set(list.map((t) => t.trim().replace(/\s+/g, ' ').toLowerCase().slice(0, 40)).filter(Boolean))].slice(0, 20);
}

export function indexTokens(r: Pick<Resource, 'title' | 'url' | 'description' | 'notes' | 'tags'>): string[] {
  let path = r.url;
  try { const u = new URL(r.url); path = `${u.hostname} ${decodeURIComponent(u.pathname)}`; } catch { /* keep raw */ }
  return tokenize(r.title, path, r.tags.join(' '), r.description, r.notes);
}
