let lastMs = 0;
let seq = 0;
/** UUIDv7: time-ordered, so primary-key order equals creation order. */
export function newId(now = Date.now()): string {
  if (now <= lastMs) seq++;
  else { lastMs = now; seq = 0; }
  if (seq > 0xfff) { lastMs++; seq = 0; }
  const b = crypto.getRandomValues(new Uint8Array(16));
  let t = lastMs;
  for (let i = 5; i >= 0; i--) { b[i] = t % 256; t = Math.floor(t / 256); }
  b[6] = 0x70 | (seq >> 8);
  b[7] = seq & 0xff;
  b[8] = 0x80 | ((b[8] ?? 0) & 0x3f);
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
