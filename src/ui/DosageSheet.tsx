import React from 'react';
import { Dimensions, Pressable, StyleSheet, Text, View } from 'react-native';
import type { Dosage } from '../db/vocab';
import type { FigureClip } from '../figure/prepare';
import { FigurePlayer } from '../figure';
import { workSeconds } from '../player/timeline';
import { Chip, ChipRow, IconButton } from './Button';
import { Sheet } from './primitives';
import { colors, radius, space, type } from './theme';

const TIME_PRESETS = [20, 30, 45, 60, 90, 120];
const REP_PRESETS = [5, 6, 8, 10, 12, 15, 20];

/**
 * Dose one drill while watching it move (owner 2026-12-18: "we can't see the drill" in the builder's dose step).
 * For time or for reps, −/+ in small steps, presets, per side; shows what it comes to in the workout.
 */
export function DosageSheet({ visible, name, clip, dosage, repSeconds, onChange, onClose }: {
  visible: boolean;
  name: string;
  clip?: FigureClip | null;
  dosage: Dosage;
  /** seconds per rep measured from the reel (null = unknown, 3 s assumed) */
  repSeconds?: number | null;
  onChange: (d: Dosage) => void;
  onClose: () => void;
}) {
  const W = Math.min(Dimensions.get('window').width - space.l * 2, 420);
  const H = Math.round(W * 0.72);
  const isTime = dosage.type === 'time';
  const step = isTime ? 5 : 1;
  const min = isTime ? 5 : 1;
  const set = (patch: Partial<Dosage>) => onChange({ ...dosage, ...patch } as Dosage);
  const bump = (d: 1 | -1) => set({ value: Math.max(min, dosage.value + d * step) });
  const switchTo = (t: Dosage['type']) => { if (t !== dosage.type) onChange({ type: t, value: t === 'time' ? 45 : 10, perSide: dosage.perSide }); };
  const seconds = workSeconds(dosage, repSeconds);
  const tempo = repSeconds && repSeconds > 0.8 ? `${repSeconds.toFixed(1)} s per rep from the reel` : 'about 3 s per rep';
  return (
    <Sheet visible={visible} onClose={onClose} title={name}>
      <View style={{ gap: space.m, alignItems: 'center' }}>
        <View style={[styles.stage, { width: W, height: H }]}>
          {clip ? <FigurePlayer clip={clip} width={W} height={H} playing speed={1} /> : null}
        </View>
        <View style={styles.segment}>
          {(['time', 'reps'] as const).map((t) => (
            <Pressable key={t} onPress={() => switchTo(t)} style={[styles.segmentItem, dosage.type === t && styles.segmentOn]}>
              <Text style={[styles.segmentText, dosage.type === t && styles.segmentTextOn]}>{t === 'time' ? 'For time' : 'For reps'}</Text>
            </Pressable>
          ))}
        </View>
        <View style={styles.valueRow}>
          <IconButton icon="remove" size={48} onPress={() => bump(-1)} />
          <Text style={styles.value}>{dosage.value}<Text style={styles.unit}> {isTime ? 's' : 'reps'}</Text></Text>
          <IconButton icon="add" size={48} onPress={() => bump(1)} />
        </View>
        <ChipRow>
          {(isTime ? TIME_PRESETS : REP_PRESETS).map((v) => <Chip key={v} label={isTime ? `${v} s` : `${v}`} on={dosage.value === v} onPress={() => set({ value: v })} />)}
        </ChipRow>
        <Chip label="each side" on={!!dosage.perSide} onPress={() => set({ perSide: !dosage.perSide })} />
        <Text style={styles.hint}>{isTime ? `${seconds} s in the workout${dosage.perSide ? ' (both sides)' : ''}` : `≈ ${seconds} s in the workout · ${tempo}`}</Text>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  stage: { borderRadius: radius.l, overflow: 'hidden', backgroundColor: colors.paper },
  segment: { flexDirection: 'row', backgroundColor: colors.surface, borderRadius: radius.pill, padding: 3, alignSelf: 'stretch' },
  segmentItem: { flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill },
  segmentOn: { backgroundColor: colors.accentDeep },
  segmentText: { ...type.bodyStrong, color: colors.muted },
  segmentTextOn: { color: colors.onAccent },
  valueRow: { flexDirection: 'row', alignItems: 'center', gap: space.l },
  value: { fontSize: 44, lineHeight: 52, fontWeight: '800', color: colors.ink, fontVariant: ['tabular-nums'], minWidth: 120, textAlign: 'center' },
  unit: { ...type.bodyStrong, color: colors.muted },
  hint: { ...type.caption, color: colors.muted, textAlign: 'center' },
});
