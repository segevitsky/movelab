/**
 * Minimal animated-GIF encoder (pure TS, no deps): GIF89a, one global 256-colour palette, LZW per frame,
 * infinite loop. Input frames are RGBA byte arrays of the same size. Built for the stick-figure exports,
 * whose frames use a handful of flat colours plus anti-aliasing; a popularity palette on 5-bit bins is enough.
 */

export type RgbaFrame = Uint8Array | Uint8ClampedArray;

/** Pick up to 256 colours by popularity on 5-bit-per-channel bins, sampled across all frames. */
export function buildPalette(frames: RgbaFrame[], max = 256): Uint8Array {
  const counts = new Map<number, number>();
  const sums = new Map<number, [number, number, number]>();
  for (const f of frames) {
    for (let i = 0; i < f.length; i += 4 * 3) {
      // every 3rd pixel: sampling is enough for a palette
      const r = f[i], g = f[i + 1], b = f[i + 2];
      const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
      counts.set(key, (counts.get(key) ?? 0) + 1);
      const s = sums.get(key);
      if (s) { s[0] += r; s[1] += g; s[2] += b; } else sums.set(key, [r, g, b]);
    }
  }
  const keys = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, max).map(([k]) => k);
  const pal = new Uint8Array(256 * 3);
  keys.forEach((k, i) => {
    const n = counts.get(k)!, s = sums.get(k)!;
    pal[i * 3] = Math.round(s[0] / n); pal[i * 3 + 1] = Math.round(s[1] / n); pal[i * 3 + 2] = Math.round(s[2] / n);
  });
  return pal;
}

/** Map RGBA pixels to palette indices (nearest colour, cached per 5-bit bin in a 32 K lookup table). */
export function indexFrame(f: RgbaFrame, pal: Uint8Array, cache: Map<number, number> | Int16Array): Uint8Array {
  const lut = cache instanceof Int16Array ? cache : lutFromMap(cache);
  const n = f.length / 4;
  const out = new Uint8Array(n);
  for (let p = 0, q = 0; p < n; p++, q += 4) {
    const r = f[q], g = f[q + 1], b = f[q + 2];
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    let idx = lut[key];
    if (idx < 0) {
      let best = 0, bestD = Infinity;
      for (let i = 0; i < 256; i++) {
        const dr = pal[i * 3] - r, dg = pal[i * 3 + 1] - g, db = pal[i * 3 + 2] - b;
        const d = dr * dr + dg * dg + db * db;
        if (d < bestD) { bestD = d; best = i; }
      }
      idx = best;
      lut[key] = idx;
      if (cache instanceof Map) cache.set(key, idx);
    }
    out[p] = idx;
  }
  return out;
}

/** A fresh nearest-colour cache for one encode. */
export function newIndexCache(): Int16Array { return new Int16Array(32768).fill(-1); }
function lutFromMap(m: Map<number, number>): Int16Array { const l = newIndexCache(); for (const [k, v] of m) l[k] = v; return l; }

/** GIF-flavoured LZW (variable code size, clear/EOI codes) of 8-bit indices, packed into 255-byte sub-blocks. */
export function lzwEncode(indices: Uint8Array, minCodeSize = 8): Uint8Array {
  const clear = 1 << minCodeSize, eoi = clear + 1;
  const out: number[] = [];
  let bitBuf = 0, bitCnt = 0;
  const emit = (code: number, size: number) => {
    bitBuf |= code << bitCnt;
    bitCnt += size;
    while (bitCnt >= 8) { out.push(bitBuf & 255); bitBuf >>>= 8; bitCnt -= 8; }
  };
  // dictionary: code for (prefix, c), prefix < 4096, c < 256 → one flat table, −1 = absent
  const dict = new Int16Array(4096 * 256).fill(-1);
  let next = eoi + 1, codeSize = minCodeSize + 1;
  emit(clear, codeSize);
  if (indices.length === 0) { emit(eoi, codeSize); if (bitCnt > 0) out.push(bitBuf & 255); return pack(out); }
  let prefix = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const c = indices[i];
    const key = (prefix << 8) | c;
    const found = dict[key];
    if (found >= 0) { prefix = found; continue; }
    emit(prefix, codeSize);
    if (next < 4096) {
      dict[key] = next++;
      if (next > (1 << codeSize) && codeSize < 12) codeSize++;
    } else {
      emit(clear, codeSize);
      dict.fill(-1);
      next = eoi + 1;
      codeSize = minCodeSize + 1;
    }
    prefix = c;
  }
  emit(prefix, codeSize);
  emit(eoi, codeSize);
  if (bitCnt > 0) out.push(bitBuf & 255);
  return pack(out);
}

function pack(bytes: number[]): Uint8Array {
  const blocks = Math.ceil(bytes.length / 255);
  const out = new Uint8Array(bytes.length + blocks + 1);
  let o = 0;
  for (let i = 0; i < bytes.length; i += 255) {
    const n = Math.min(255, bytes.length - i);
    out[o++] = n;
    for (let j = 0; j < n; j++) out[o++] = bytes[i + j];
  }
  out[o++] = 0; // block terminator
  return out;
}

/** Encode RGBA frames (all width×height) into an infinitely looping GIF. `delayMs` per frame (≥ 20 ms in practice). */
export function encodeGif(frames: RgbaFrame[], width: number, height: number, delayMs: number): Uint8Array {
  return encodeGifFrom(width, height, delayMs, frames.length, (i) => frames[i], buildPalette(frames));
}

/**
 * Same GIF, frames produced on demand so a long or large export never holds every RGBA frame at once (a workout
 * strip at 720 px wide is ~4 MB a frame). The palette is sampled from a few frames unless one is given.
 */
export function encodeGifFrom(width: number, height: number, delayMs: number, count: number, frameAt: (i: number) => RgbaFrame, palette?: Uint8Array): Uint8Array {
  const w = gifWriter(width, height, delayMs, palette ?? samplePalette(count, frameAt));
  for (let i = 0; i < count; i++) w.add(frameAt(i));
  return w.finish();
}

/** The same, yielding to the event loop after every frame so the UI can show progress (the render runs on the JS thread). */
export async function encodeGifFromAsync(width: number, height: number, delayMs: number, count: number, frameAt: (i: number) => RgbaFrame | Promise<RgbaFrame>, palette?: Uint8Array): Promise<Uint8Array> {
  const tick = () => new Promise<void>((r) => setTimeout(r, 0));
  let pal = palette;
  if (!pal) {
    const samples: RgbaFrame[] = [];
    for (const i of sampleIndices(count)) { samples.push(await frameAt(i)); await tick(); }
    pal = buildPalette(samples);
  }
  const w = gifWriter(width, height, delayMs, pal);
  for (let i = 0; i < count; i++) { w.add(await frameAt(i)); await tick(); }
  return w.finish();
}

function sampleIndices(count: number) { return [0, Math.floor(count / 2), Math.max(0, count - 1)].filter((v, i, a) => a.indexOf(v) === i); }
function samplePalette(count: number, frameAt: (i: number) => RgbaFrame) { return buildPalette(sampleIndices(count).map((i) => frameAt(i))); }

/** Header, loop block, one image per `add`, trailer on `finish` — the GIF89a layout both encoders share. */
function gifWriter(width: number, height: number, delayMs: number, pal: Uint8Array) {
  const cache = newIndexCache();
  const parts: Uint8Array[] = [];
  const push = (...bytes: number[]) => parts.push(Uint8Array.from(bytes));
  const u16 = (v: number) => [v & 255, (v >> 8) & 255];
  // header + logical screen descriptor (global colour table, 256 entries)
  push(0x47, 0x49, 0x46, 0x38, 0x39, 0x61, ...u16(width), ...u16(height), 0xf7, 0, 0);
  parts.push(pal);
  // NETSCAPE2.0 loop forever
  push(0x21, 0xff, 0x0b, 0x4e, 0x45, 0x54, 0x53, 0x43, 0x41, 0x50, 0x45, 0x32, 0x2e, 0x30, 0x03, 0x01, 0, 0, 0);
  const delay = Math.max(2, Math.round(delayMs / 10));
  return {
    add(f: RgbaFrame) {
      const idx = indexFrame(f, pal, cache);
      // graphic control extension: no disposal, no transparency
      push(0x21, 0xf9, 0x04, 0x00, ...u16(delay), 0, 0);
      // image descriptor (no local colour table)
      push(0x2c, 0, 0, 0, 0, ...u16(width), ...u16(height), 0);
      push(8); // LZW minimum code size
      parts.push(lzwEncode(idx, 8));
    },
    finish() {
      push(0x3b); // trailer
      const total = parts.reduce((s, p) => s + p.length, 0);
      const out = new Uint8Array(total);
      let o = 0;
      for (const p of parts) { out.set(p, o); o += p.length; }
      return out;
    },
  };
}
