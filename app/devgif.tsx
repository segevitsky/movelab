import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { File, Paths } from 'expo-file-system';
import type { NormRect, PoseResult } from '../modules/pose';
import { clipFromProcessed } from '../src/figure';
import { exerciseGifFile } from '../src/export/exerciseGif';
import { processRange } from '../src/pipeline/edit';
import { playbackWindow } from '../src/pipeline/playback';
import { estimateFps, resample } from '../src/pipeline/resample';
import { segment } from '../src/pipeline/segment';
import { colors } from '../src/ui/theme';

/**
 * Dev only (not linked from any screen): render a raw capture's longest drill as a GIF at any width, into
 * Documents/devgif.gif, so the landing page can carry a sharp figure. Opened through the autoroute hook:
 *   devgif?raw=file:///…/Documents/captures/x.json&width=880
 */
export default function DevGif() {
  const { raw, width } = useLocalSearchParams<{ raw: string; width?: string }>();
  const [status, setStatus] = useState('rendering…');
  useEffect(() => {
    (async () => {
      try {
        const json = JSON.parse(await new File(raw).text()) as { crop?: NormRect | null; timeline?: { e: string; t: number; d: number; rec: number }[]; result: PoseResult };
        const win = playbackWindow(json.timeline ?? []);
        const frames = json.result.frames.filter((fr) => fr.t >= win.start && fr.t <= (Number.isFinite(win.end) ? win.end - 0.3 : Infinity));
        const f0 = estimateFps(frames);
        const rs = Math.abs(f0 - 30) > 1 ? resample(frames, 30) : frames;
        const fps = Math.abs(f0 - 30) > 1 ? 30 : f0;
        const segs = segment(rs, {});
        const longest = segs.reduce((a, b) => (b.end - b.start > a.end - a.start ? b : a), segs[0]);
        const processed = processRange(rs, { start: longest.start, end: longest.end }, fps);
        const clip = clipFromProcessed(processed);
        const file = await exerciseGifFile('devgif', clip, { width: Number(width ?? 880), fps: 20, onProgress: (p) => setStatus(`rendering ${Math.round(p * 100)} %`) });
        const out = new File(Paths.document, 'devgif.gif');
        if (out.exists) out.delete();
        file.copy(out);
        setStatus(`done: ${out.uri}`);
      } catch (e) {
        setStatus(`failed: ${String(e)}`);
      }
    })();
  }, [raw, width]);
  return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg, padding: 24 }}><Text style={{ color: colors.ink }}>{status}</Text></View>;
}
