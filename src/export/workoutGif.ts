/**
 * The no-app share (owner 2026-12-31: "the client must need nothing"): a whole workout as one animated GIF that
 * opens inline in WhatsApp, iMessage, mail or Instagram DMs. Every drill's figure moves in its own cell, its
 * sets or time written under it, sections and rounds as labels. Rendered by the same Skia drawFrame as the
 * cards; skeletons only, never video.
 */
import { AlphaType, ColorType, PaintStyle, Skia, matchFont, type SkCanvas, type SkFont } from '@shopify/react-native-skia';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import { COLORS, drawFrame } from '../figure/draw';
import { prepare, type FigureClip, type Prepared } from '../figure/prepare';
import { encodeGifFromAsync } from './gif';

export type WorkoutGifDrill = { name: string; dose: string; clip: FigureClip | null };
export type WorkoutGifSection = { name: string; rounds: number; drills: WorkoutGifDrill[] };
export type WorkoutGifSpec = { title: string; sender?: string | null; minutes?: number; sections: WorkoutGifSection[] };
export type WorkoutGifOptions = { width?: number; fps?: number; seconds?: number; onProgress?: (p: number) => void };

const INK = '#22262f';
const MUTED = '#6b7080';
const RULE = '#e2dcd1';

type Cell = { x: number; y: number; drill: WorkoutGifDrill; prep: Prepared | null };
type Label = { y: number; text: string; sub?: string };

/** Lay the strip out: a header, then per section a label row and the drills two across. */
function layout(spec: WorkoutGifSpec, width: number) {
  const margin = Math.round(width * 0.04);
  const gap = Math.round(width * 0.025);
  const cols = 2;
  const cellW = Math.floor((width - margin * 2 - gap * (cols - 1)) / cols);
  const stageH = Math.round(cellW * 0.86);
  const textH = Math.round(width * 0.11);
  const cellH = stageH + textH;
  const header = Math.round(width * 0.19);
  const labelH = Math.round(width * 0.075);
  const footer = Math.round(width * 0.08);
  const cells: Cell[] = [];
  const labels: Label[] = [];
  let y = header;
  for (const sec of spec.sections) {
    if (sec.drills.length === 0) continue;
    labels.push({ y, text: sec.name, sub: sec.rounds > 1 ? `${sec.rounds} rounds` : undefined });
    y += labelH;
    sec.drills.forEach((d, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      cells.push({ x: margin + col * (cellW + gap), y: y + row * (cellH + gap), drill: d, prep: d.clip ? prepare(d.clip, cellW, stageH) : null });
    });
    y += Math.ceil(sec.drills.length / cols) * (cellH + gap) - gap + gap * 2;
  }
  const height = y + footer;
  return { margin, gap, cellW, stageH, textH, cellH, header, labelH, footer, cells, labels, height: height % 2 ? height + 1 : height };
}

function font(size: number, bold: boolean): SkFont {
  return matchFont({ fontFamily: Platform.OS === 'ios' ? 'Helvetica Neue' : 'sans-serif', fontSize: size, fontWeight: bold ? 'bold' : 'normal' });
}

function fit(text: string, f: SkFont, maxW: number) {
  if (f.measureText(text).width <= maxW) return text;
  let t = text;
  while (t.length > 1 && f.measureText(`${t}…`).width > maxW) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

function text(canvas: SkCanvas, s: string, x: number, y: number, f: SkFont, color: string, align: 'left' | 'center' | 'right' = 'left') {
  const paint = Skia.Paint();
  paint.setColor(Skia.Color(color));
  paint.setAntiAlias(true);
  const w = f.measureText(s).width;
  const dx = align === 'center' ? -w / 2 : align === 'right' ? -w : 0;
  canvas.drawText(s, x + dx, y, paint, f);
}

/** Render the strip's frames and encode the GIF, yielding between frames so progress can show. Returns the bytes. */
export async function renderWorkoutGif(spec: WorkoutGifSpec, opts: WorkoutGifOptions = {}): Promise<{ bytes: Uint8Array; width: number; height: number }> {
  const width = opts.width ?? 720;
  const fps = opts.fps ?? 10;
  const seconds = opts.seconds ?? 6;
  const L = layout(spec, width);
  const surface = Skia.Surface.MakeOffscreen(width, L.height);
  if (!surface) throw new Error('Could not create an offscreen surface');
  const canvas = surface.getCanvas();
  const fTitle = font(Math.round(width * 0.052), true);
  const fSub = font(Math.round(width * 0.028), false);
  const fLabel = font(Math.round(width * 0.03), true);
  const fName = font(Math.round(width * 0.032), true);
  const fDose = font(Math.round(width * 0.028), false);
  const fFoot = font(Math.round(width * 0.024), false);
  const count = Math.max(1, Math.round(fps * seconds));
  const delayMs = 1000 / fps;
  const drills = spec.sections.reduce((n, s) => n + s.drills.length, 0);
  const subtitle = [spec.sender ? `from ${spec.sender}` : null, `${drills} ${drills === 1 ? 'drill' : 'drills'}`, spec.minutes ? `about ${spec.minutes} min` : null].filter(Boolean).join('   ·   ');
  const rulePaint = Skia.Paint(); rulePaint.setColor(Skia.Color(RULE)); rulePaint.setStrokeWidth(1); rulePaint.setStyle(PaintStyle.Stroke); rulePaint.setAntiAlias(true);
  const frameAt = (j: number) => {
    canvas.clear(Skia.Color(COLORS.bg));
    text(canvas, fit(spec.title, fTitle, width - L.margin * 2), L.margin, Math.round(L.header * 0.45), fTitle, INK);
    text(canvas, subtitle, L.margin, Math.round(L.header * 0.45) + Math.round(width * 0.045), fSub, MUTED);
    for (const lb of L.labels) {
      canvas.drawLine(L.margin, lb.y + 2, width - L.margin, lb.y + 2, rulePaint);
      text(canvas, lb.text, L.margin, lb.y + Math.round(L.labelH * 0.72), fLabel, INK);
      if (lb.sub) text(canvas, lb.sub, width - L.margin, lb.y + Math.round(L.labelH * 0.72), fSub, MUTED, 'right');
    }
    for (const c of L.cells) {
      canvas.save();
      canvas.translate(c.x, c.y);
      canvas.clipRRect(Skia.RRectXY(Skia.XYWHRect(0, 0, L.cellW, L.stageH), 14, 14), 1, true);
      if (c.prep) {
        const { i0, i1 } = c.prep.loop;
        const n = i1 - i0 + 1;
        const k = i0 + (Math.round((j / fps) * c.prep.fps) % n);
        drawFrame(canvas, c.prep, k, { background: true });
      } else {
        const p = Skia.Paint(); p.setColor(Skia.Color('#ebe6dd')); canvas.drawRect(Skia.XYWHRect(0, 0, L.cellW, L.stageH), p);
      }
      canvas.restore();
      canvas.drawRRect(Skia.RRectXY(Skia.XYWHRect(0.5 + c.x, 0.5 + c.y, L.cellW - 1, L.stageH - 1), 14, 14), rulePaint);
      text(canvas, fit(c.drill.name, fName, L.cellW), c.x, c.y + L.stageH + Math.round(L.textH * 0.42), fName, INK);
      text(canvas, fit(c.drill.dose, fDose, L.cellW), c.x, c.y + L.stageH + Math.round(L.textH * 0.78), fDose, MUTED);
    }
    text(canvas, 'Made with MoveLab · the move, not the video', L.margin, L.height - Math.round(L.footer * 0.4), fFoot, MUTED);
    surface.flush();
    const img = surface.makeImageSnapshot();
    const px = img.readPixels(0, 0, { width, height: L.height, colorType: ColorType.RGBA_8888, alphaType: AlphaType.Unpremul });
    img.dispose();
    if (!px || !(px instanceof Uint8Array)) throw new Error('Could not read pixels');
    opts.onProgress?.((j + 1) / count);
    return px;
  };
  const bytes = await encodeGifFromAsync(width, L.height, delayMs, count, frameAt);
  surface.dispose();
  return { bytes, width, height: L.height };
}

/** Write the GIF into the cache and return the file. */
export async function workoutGifFile(spec: WorkoutGifSpec, opts: WorkoutGifOptions = {}): Promise<File> {
  const { bytes } = await renderWorkoutGif(spec, opts);
  const safe = spec.title.replace(/[^\w֐-׿-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'workout';
  const file = new File(Paths.cache, `${safe}.gif`);
  if (file.exists) file.delete();
  await file.write(bytes);
  return file;
}

/** Render + open the share sheet (WhatsApp, iMessage, mail…). Resolves when the sheet closes. */
export async function shareWorkoutGif(spec: WorkoutGifSpec, opts: WorkoutGifOptions = {}) {
  const file = await workoutGifFile(spec, opts);
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device');
  await Sharing.shareAsync(file.uri, { mimeType: 'image/gif', UTI: 'com.compuserve.gif', dialogTitle: spec.title });
}
