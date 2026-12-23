import { describe, expect, it } from 'vitest';
import { canonicalize, classify, isWebUrl } from '../../src/core/url';
import { normalizeTags, tokenize } from '../../src/core/text';

describe('canonicalize', () => {
  it('ignores tracking params, parameter order, www, trailing slash and anchors', () => {
    const a = canonicalize('https://www.Example.com:443/docs/?b=2&a=1&utm_source=x&fbclid=y#intro');
    expect(a).toBe('https://example.com/docs?a=1&b=2');
    expect(canonicalize('https://example.com/docs?a=1&b=2')).toBe(a);
  });
  it('keeps meaningful differences', () => {
    const differ = (x: string, y: string) => expect(canonicalize(x)).not.toBe(canonicalize(y));
    differ('https://youtube.com/watch?v=a', 'https://youtube.com/watch?v=b');
    differ('https://app.dev/#/users', 'https://app.dev/#/settings');
    differ('http://a.com/', 'https://a.com/');
    differ('https://a.com:8080/', 'https://a.com/');
    differ('https://a.com/X', 'https://a.com/x');
    differ('https://a.com/?ref=1', 'https://a.com/?ref=2');
  });
  it('is idempotent', () => {
    for (const u of ['https://www.a.com/p//?z=1&utm_id=2#x', 'http://localhost:3000/', 'https://a.com/?q=a+b%26c']) {
      expect(canonicalize(canonicalize(u))).toBe(canonicalize(u));
    }
  });
});

describe('URL safety and helpers', () => {
  it('accepts only http and https', () => {
    for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'file:///etc/passwd', 'chrome://settings', 'about:blank', 'not a url', 42]) expect(isWebUrl(bad)).toBe(false);
    expect(isWebUrl('https://a.com')).toBe(true);
  });
  it('classifies from URL only', () => {
    expect(classify('https://github.com/a/b')).toBe('repository');
    expect(classify('https://arxiv.org/abs/1')).toBe('paper');
    expect(classify('https://a.com/x', 'article')).toBe('article');
    expect(classify('https://a.com/x')).toBe('bookmark');
  });
  it('normalizes tags and tokens', () => {
    expect(normalizeTags(' ML, ml ,Deep  Learning,,')).toEqual(['ml', 'deep learning']);
    expect(tokenize('Café-au_lait 2.0')).toEqual(['cafe', 'au', 'lait', '2', '0']);
  });
});
