import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { File, Paths } from 'expo-file-system';
import type { NormRect, PoseResult } from '../modules/pose';
import { clipFromProcessed } from '../src/figure';
import { exerciseGifFile } from '../src/export/exerciseGif';
import { workoutGifFile, type WorkoutGifSection } from '../src/export/workoutGif';
import { db, schema } from '../src/db';
import { eq } from 'drizzle-orm';
import { clipForExercise } from '../src/db/repo';
import { getWorkout, workoutBlocks } from '../src/db/workoutRepo';
import { doseText } from '../src/ui/DrillRow';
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
  const { raw, width, workout } = useLocalSearchParams<{ raw?: string; width?: string; workout?: string }>();
  const [status, setStatus] = useState('rendering…');
  useEffect(() => {
    (async () => {
      try {
        if (workout) {
          const w = await getWorkout(db, workout);
          const blocks = w ? await workoutBlocks(db, w) : undefined;
          if (!w || !blocks) throw new Error('workout not found');
          const rows = await db.select().from(schema.exercise);
          const byId = new Map(rows.map((e) => [e.id, e]));
          const sections: WorkoutGifSection[] = blocks.blocks.map((b) => ({ name: b.name, rounds: b.kind === 'rounds' ? b.rounds ?? 1 : 1, drills: w.items.filter((i) => i.blockId === b.id && i.round === 1).map((i) => { const ex = byId.get(i.exerciseId); return { name: ex?.name ?? '?', dose: doseText(i.dosage), clip: ex ? clipForExercise(ex) : null }; }) }));
          const file = await workoutGifFile({ title: w.name ?? 'Workout', sender: 'Segev', minutes: 24, sections }, { width: Number(width ?? 720), onProgress: (p) => setStatus(`rendering ${Math.round(p * 100)} %`) });
          const out = new File(Paths.document, 'devgif-workout.gif');
          if (out.exists) out.delete();
          file.copy(out);
          setStatus(`done: ${out.uri}`);
          return;
        }
        const json = JSON.parse(await new File(raw!).text()) as { crop?: NormRect | null; timeline?: { e: string; t: number; d: number; rec: number }[]; result: PoseResult };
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
  }, [raw, width, workout]);
  return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg, padding: 24 }}><Text style={{ color: colors.ink }}>{status}</Text></View>;
}
