import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { exportWorkoutPackage } from '../../src/db/workoutTransfer';
import { shareWorkoutFile } from '../../src/export/workoutFile';
import { shareWorkoutGif, type WorkoutGifSection } from '../../src/export/workoutGif';
import { doseText } from '../../src/ui/DrillRow';
import { getSetting, SETTING_SENDER_NAME, setSetting } from '../../src/db/settings';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { eq } from 'drizzle-orm';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { Ionicons } from '@expo/vector-icons';
import { db, schema } from '../../src/db';
import { useClipCache } from '../../src/ui/useClipCache';
import { deleteWorkout, suggestWorkoutTags, updateWorkoutBlocks, updateWorkoutItems, updateWorkoutMeta } from '../../src/db/workoutRepo';
import { reorderDrills } from '../../src/db/builder';
import { DragHandle, DraggableList } from '../../src/ui/DraggableList';
import { GuidanceStrip } from '../../src/ui/Guidance';
import { fingerprintOf, type ReportDrill } from '../../src/similarity';
import { WORKOUT_TAGS, type Dosage, type WorkoutTag } from '../../src/db/vocab';
import type { Exercise } from '../../src/db/schema';
import type { FrameworkSlot, WorkoutItem } from '../../src/db/types';
import { itemSeconds } from '../../src/generator';
import { toGenExercise } from '../../src/db/workoutRepo';
import { Button, Chip, ChipRow, IconButton } from '../../src/ui/Button';
import { Divider, OptionRow, PromptSheet, Screen, SectionHeader, Sheet } from '../../src/ui/primitives';
import { SectionBankSheet } from '../../src/ui/SectionBank';
import { applySection, sectionDrills } from '../../src/db/sections';
import { saveSectionPreset } from '../../src/db/sectionRepo';
import { DrillRow } from '../../src/ui/DrillRow';
import { DosageSheet } from '../../src/ui/DosageSheet';
import { ExercisePicker } from '../../src/ui/ExercisePicker';
import { WorkoutViewer, type ViewerEntry } from '../../src/ui/WorkoutViewer';
import { SwipeRow } from '../../src/ui/SwipeRow';
import { colors, hit, radius, slotColor, space, type } from '../../src/ui/theme';

const BREAKS = [60, 90, 120, 180];
const DRILL_RESTS = [0, 15, 30, 45];
const SECTION_BREAKS = [0, 30, 60, 90, 120];

/** Workout preview: see every drill, step through them, change any of them, adjust dosage and breaks, then start. */
export default function WorkoutScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { data: rows } = useLiveQuery(db.select().from(schema.workout).where(eq(schema.workout.id, id)), [id]);
  const w = rows?.[0];
  const { data: fws } = useLiveQuery(db.select().from(schema.framework));
  const { data: exercises } = useLiveQuery(db.select().from(schema.exercise));
  const fwRow = fws?.find((f) => f.id === w?.frameworkId);
  // a built (or hand-reordered) workout owns its sections; otherwise the framework's
  const fw = w ? (w.blocks ? { name: fwRow?.name ?? 'Built by hand', blocks: w.blocks } : fwRow) : undefined;
  const byId = useMemo(() => new Map((exercises ?? []).map((e) => [e.id, e])), [exercises]);
  const clips = useClipCache(exercises);
  const [picker, setPicker] = useState<{ blockId: string; slotId: string; slot: FrameworkSlot; extra?: boolean } | null>(null);
  const [view, setView] = useState<number | null>(null);
  const [breakSheet, setBreakSheet] = useState<string | null>(null);
  const [restSheet, setRestSheet] = useState<'drills' | 'sections' | null>(null);
  const [saveFor, setSaveFor] = useState<string | null>(null); // blockId being saved as a section
  const [shareName, setShareName] = useState<{ initial: string } | null>(null); // sender name prompt before sharing
  const [shareSheet, setShareSheet] = useState(false);
  const [gifProgress, setGifProgress] = useState<number | null>(null); // 0..1 while the workout GIF renders
  const [sharing, setSharing] = useState(false);
  const [bankFor, setBankFor] = useState<string | null>(null); // blockId being replaced from the bank
  const [doseFor, setDoseFor] = useState<{ blockId: string; slotId: string } | null>(null); // drill being dosed in the sheet
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  useEffect(() => { if (w) { setName(w.name ?? ''); setDesc(w.description ?? ''); } }, [w?.id]);
  if (!w || !fw) return <Screen><Text style={[styles.small, { padding: space.xl }]}>Loading…</Text></Screen>;
  const ROW_H = 84;
  /** drag reorder: the workout takes ownership of its sections (every drill its own slot) */
  const reorder = (blockId: string, from: number, to: number) => { const r = reorderDrills(fw.blocks, w.items, blockId, from, to); updateWorkoutBlocks(db, w.id, r.blocks, r.items).catch((e) => Alert.alert('Save failed', String(e))); };

  const entries: ViewerEntry[] = [];
  for (const b of fw.blocks.blocks) {
    if (w.inputs.blockOverrides?.[b.id]?.skipped) continue;
    const slotIds = [...b.slots.map((s) => s.id), ...w.items.filter((i) => i.blockId === b.id && !b.slots.some((s) => s.id === i.slotId)).map((i) => i.slotId)];
    for (const sid of [...new Set(slotIds)]) {
      const it = w.items.find((i) => i.blockId === b.id && i.slotId === sid && i.round === 1);
      const ex = it ? byId.get(it.exerciseId) : undefined;
      if (it && ex) entries.push({ blockId: b.id, slotId: sid, sectionName: b.name, exercise: ex, dosage: it.dosage, locked: it.locked });
    }
  }
  const reportDrills: ReportDrill[] = entries.map((en) => ({ id: en.exercise.id, name: en.exercise.name, sectionId: en.blockId, sectionName: en.sectionName, pattern: en.exercise.pattern, slots: en.exercise.slots, fp: fingerprintOf(en.exercise), seconds: itemSeconds(toGenExercise(en.exercise), en.dosage) }));
  const avoid = entries.map((en) => ({ id: en.exercise.id, name: en.exercise.name, fp: fingerprintOf(en.exercise) }));
  const save = (items: WorkoutItem[], inputs = w.inputs) => updateWorkoutItems(db, w.id, items, inputs).catch((e) => Alert.alert('Save failed', String(e)));
  const key = (b: string, s: string) => `${b}/${s}`;
  const replace = (blockId: string, slotId: string, ex: Exercise) => {
    const slot = fw.blocks.blocks.find((b) => b.id === blockId)?.slots.find((s) => s.id === slotId);
    const dosage = slot?.dosage ?? ex.dosageDefault ?? { type: 'time' as const, value: 45 };
    const exists = w.items.some((i) => key(i.blockId, i.slotId) === key(blockId, slotId));
    const block = fw.blocks.blocks.find((b) => b.id === blockId)!;
    const rounds = block.kind === 'rounds' ? block.rounds ?? 1 : 1;
    const items = exists
      ? w.items.map((i) => (key(i.blockId, i.slotId) === key(blockId, slotId) ? { ...i, exerciseId: ex.id, dosage, locked: true } : i))
      : [...w.items, ...Array.from({ length: rounds }, (_, r) => ({ blockId, slotId, round: r + 1, exerciseId: ex.id, dosage, locked: true }))];
    save(items);
    setPicker(null);
  };
  const remove = (blockId: string, slotId: string) => save(w.items.filter((i) => key(i.blockId, i.slotId) !== key(blockId, slotId)));
  const meta = (patch: Parameters<typeof updateWorkoutMeta>[2]) => updateWorkoutMeta(db, w.id, patch).catch((e) => Alert.alert('Save failed', String(e)));
  const tags: WorkoutTag[] = w.tags ?? [];
  const suggested = suggestWorkoutTags(w.items, byId).filter((t) => !tags.includes(t));
  const toggleTag = (t: WorkoutTag) => meta({ tags: tags.includes(t) ? tags.filter((x) => x !== t) : [...tags, t] });
  /** Share as a .movelab file: the drills, dosages and stick figures — never video. Asks the sender's name once. */
  const share = async (sender: string) => {
    setSharing(true);
    try {
      if (sender.trim()) await setSetting(db, SETTING_SENDER_NAME, sender.trim());
      await shareWorkoutFile(await exportWorkoutPackage(db, w.id, sender.trim() || null), w.name?.trim() || fw.name);
    } catch (e) { Alert.alert('Could not share', String(e)); } finally { setSharing(false); }
  };
  const askShare = async () => { const saved = await getSetting(db, SETTING_SENDER_NAME); if (saved) share(saved); else setShareName({ initial: '' }); };
  /** The no-app share: one animated GIF of the whole workout, every drill's figure moving, sets or time under it. */
  const shareGif = async () => {
    setSharing(true);
    try {
      const sender = await getSetting(db, SETTING_SENDER_NAME);
      const sections: WorkoutGifSection[] = fw.blocks.blocks.filter((b) => !w.inputs.blockOverrides?.[b.id]?.skipped).map((b) => ({
        name: b.name,
        rounds: b.kind === 'rounds' ? (w.inputs.blockOverrides?.[b.id]?.rounds ?? b.rounds ?? 1) : 1,
        drills: entries.filter((en) => en.blockId === b.id).map((en) => ({ name: en.exercise.name, dose: doseText(en.dosage), clip: clips.get(en.exercise) ?? null })),
      }));
      setGifProgress(0);
      await shareWorkoutGif({ title: w.name?.trim() || fw.name, sender, minutes: Math.round(total / 60), sections }, { onProgress: (p) => { setGifProgress(p); if (p >= 1) setTimeout(() => setGifProgress(null), 300); } });
    } catch (e) { Alert.alert('Could not make the GIF', String(e)); } finally { setSharing(false); setGifProgress(null); }
  };
  const ov = (blockId: string) => w.inputs.blockOverrides?.[blockId] ?? {};
  const setOv = (blockId: string, patch: { skipped?: boolean; rounds?: number }) => save(w.items, { ...w.inputs, blockOverrides: { ...(w.inputs.blockOverrides ?? {}), [blockId]: { ...ov(blockId), ...patch } } });
  const addExtra = (blockId: string, ex: Exercise) => {
    const block = fw.blocks.blocks.find((b) => b.id === blockId)!;
    const rounds = block.kind === 'rounds' ? ov(blockId).rounds ?? block.rounds ?? 1 : 1;
    const slotId = `extra-${Date.now().toString(36)}`;
    const dosage = ex.dosageDefault ?? { type: 'time' as const, value: 45 };
    save([...w.items, ...Array.from({ length: rounds }, (_, r) => ({ blockId, slotId, round: r + 1, exerciseId: ex.id, dosage, locked: true }))]);
    setPicker(null);
  };
  const setDosage = (blockId: string, slotId: string, dosage: Dosage) =>
    save(w.items.map((i) => (key(i.blockId, i.slotId) !== key(blockId, slotId) ? i : { ...i, dosage })));
  const total = w.items.reduce((s, i) => { const ex = byId.get(i.exerciseId); return s + itemSeconds(ex ? toGenExercise(ex) : undefined, i.dosage); }, 0);
  const breakOf = (b: { restBetweenRoundsSec?: number }) => w.inputs.restBetweenRoundsSec ?? b.restBetweenRoundsSec ?? 0;
  const confirmDelete = () => Alert.alert('Delete workout?', undefined, [{ text: 'Cancel' }, { text: 'Delete', style: 'destructive', onPress: () => deleteWorkout(db, w.id).then(() => router.back()) }]);

  return (
    <Screen scroll contentStyle={{ gap: space.m }} footer={<Button title={`Start · ${Math.round(total / 60)} min`} size="l" icon="play" onPress={() => router.push({ pathname: '/player/[workoutId]', params: { workoutId: w.id } })} />}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}>
        <TextInput
          style={[styles.h1Input, { flex: 1 }]}
          value={name}
          onChangeText={setName}
          placeholder={fw.name}
          placeholderTextColor={colors.muted}
          onBlur={() => (name.trim() || null) !== (w.name ?? null) && meta({ name: name.trim() || null })}
          returnKeyType="done"
        />
        <IconButton icon="share-outline" size={40} onPress={() => setShareSheet(true)} disabled={sharing} />
        <IconButton icon="person-outline" size={40} onPress={async () => setShareName({ initial: (await getSetting(db, SETTING_SENDER_NAME)) ?? '' })} />
      </View>
      <Modal visible={gifProgress !== null} transparent animationType="fade" onRequestClose={() => {}}>
        <View style={styles.progressWrap}><View style={styles.progressCard}><ActivityIndicator color={colors.accent} /><Text style={styles.progressText}>Drawing the workout… {Math.round((gifProgress ?? 0) * 100)} %</Text></View></View>
      </Modal>
      <Sheet visible={shareSheet} onClose={() => setShareSheet(false)} title="Send this workout">
        <OptionRow icon="images-outline" label="To anyone, as a GIF" caption="Opens in WhatsApp, iMessage or mail. Every drill moves, with its sets or time. No app needed." onPress={() => { setShareSheet(false); shareGif(); }} />
        <OptionRow icon="document-outline" label="To a MoveLab user, as a file" caption="They open it in MoveLab and can play it with the timer" onPress={() => { setShareSheet(false); askShare(); }} />
      </Sheet>
      <PromptSheet visible={!!shareName} title="Your name on shared workouts" placeholder="e.g. Dana, physio" initial={shareName?.initial ?? ''} confirm="Share" onConfirm={(t) => { setShareName(null); share(t); }} onClose={() => setShareName(null)} />
      <TextInput
        style={styles.descInput}
        value={desc}
        onChangeText={setDesc}
        placeholder="What is this workout about? (legs day, quick aerobic…)"
        placeholderTextColor={colors.muted}
        multiline
        onBlur={() => (desc.trim() || null) !== (w.description ?? null) && meta({ description: desc.trim() || null })}
      />
      <ChipRow>
        {tags.map((t) => <Chip key={t} label={t} color={slotColor[t as never] ?? colors.accent} on onPress={() => toggleTag(t)} />)}
        {suggested.map((t) => <Chip key={`s-${t}`} label={`+ ${t}`} on={false} onPress={() => toggleTag(t)} />)}
        {WORKOUT_TAGS.filter((t) => !tags.includes(t) && !suggested.includes(t)).map((t) => <Chip key={t} label={t} on={false} onPress={() => toggleTag(t)} />)}
      </ChipRow>
      <Text style={styles.small}>{fw.name} · {new Date(w.createdAt).toLocaleString()} · ≈ {Math.round(total / 60)} min of work{w.why ? `\n${w.why}` : ''}</Text>
      <GuidanceStrip drills={reportDrills} />
      <View style={styles.headerTools}>
        <Pressable onPress={() => setRestSheet('drills')} hitSlop={8} style={styles.breakBtn}><Ionicons name="pause-outline" size={14} color={colors.muted} /><Text style={styles.breakText}>{w.inputs.restBetweenExercisesSec ?? 15} s between drills</Text><Ionicons name="chevron-down" size={14} color={colors.muted} /></Pressable>
        <Pressable onPress={() => setRestSheet('sections')} hitSlop={8} style={styles.breakBtn}><Ionicons name="cafe-outline" size={14} color={colors.muted} /><Text style={styles.breakText}>{w.inputs.restBetweenSectionsSec ?? 60} s between sections</Text><Ionicons name="chevron-down" size={14} color={colors.muted} /></Pressable>
      </View>

      {fw.blocks.blocks.map((b) => {
        const o = ov(b.id);
        const rounds = b.kind === 'rounds' ? o.rounds ?? b.rounds ?? 1 : 1;
        const extraSlots = [...new Set(w.items.filter((i) => i.blockId === b.id && !b.slots.some((s) => s.id === i.slotId)).map((i) => i.slotId))];
        const allSlotIds: { id: string; slot: FrameworkSlot }[] = [...b.slots.map((s) => ({ id: s.id, slot: s })), ...extraSlots.map((id) => ({ id, slot: { id, tags: [...new Set(b.slots.flatMap((s) => s.tags))] } as FrameworkSlot }))];
        const title = b.kind === 'rounds' ? `${b.name} × ${rounds}` : b.seconds ? `${b.name} · ${Math.round(b.seconds / 60)} min` : b.name;
        return (
          <View key={b.id} style={[{ gap: 2, marginTop: space.s }, o.skipped && { opacity: 0.5 }]}>
            <SectionHeader
              title={o.skipped ? `${title} · skipped` : title}
              trailing={
                <Pressable onPress={() => setOv(b.id, { skipped: !o.skipped })} hitSlop={8} style={[styles.skipBtn, o.skipped && { backgroundColor: colors.accentDeep }]}>
                  <Text style={[styles.skipText, o.skipped && { color: colors.onAccent }]}>{o.skipped ? 'include' : 'skip'}</Text>
                </Pressable>
              }
            />
            {!o.skipped && (
              <View style={[styles.headerTools, { marginBottom: space.xs }]}>
                {b.kind === 'rounds' && (
                  <>
                    <IconButton icon="remove" size={32} onPress={() => setOv(b.id, { rounds: Math.max(1, rounds - 1) })} />
                    <Text style={styles.roundsText}>× {rounds}</Text>
                    <IconButton icon="add" size={32} onPress={() => setOv(b.id, { rounds: Math.min(8, rounds + 1) })} />
                    {rounds > 1 && (
                      <Pressable onPress={() => setBreakSheet(b.id)} hitSlop={8} style={styles.breakBtn}>
                        <Text style={styles.breakText}>{breakOf(b)} s break</Text>
                        <Ionicons name="chevron-down" size={14} color={colors.muted} />
                      </Pressable>
                    )}
                  </>
                )}
                <View style={{ flex: 1 }} />
                <IconButton icon="add" size={32} onPress={() => setPicker({ blockId: b.id, slotId: 'extra', slot: { id: 'extra', tags: [...new Set(b.slots.flatMap((s) => s.tags))] } as FrameworkSlot, extra: true })} />
                <IconButton icon="bookmark-outline" size={32} onPress={() => setSaveFor(b.id)} />
                <IconButton icon="albums-outline" size={32} onPress={() => setBankFor(b.id)} />
              </View>
            )}
            {!o.skipped && (
              <DraggableList
                data={allSlotIds}
                keyOf={(x) => x.id}
                rowHeight={ROW_H}
                onReorder={(f, t) => reorder(b.id, f, t)}
                render={({ id: sid, slot: s }, si, dragging, lift) => {
                  const it = w.items.find((i) => i.blockId === b.id && i.slotId === sid && i.round === 1);
                  const ex = it ? byId.get(it.exerciseId) : undefined;
                  const choose = () => setPicker({ blockId: b.id, slotId: sid, slot: s });
                  const open = () => { const i = entries.findIndex((en) => en.blockId === b.id && en.slotId === sid); if (i >= 0) setView(i); else choose(); };
                  return (
                    <View style={{ height: ROW_H, justifyContent: 'center' }}>
                      {si > 0 && !dragging ? <Divider style={{ position: 'absolute', top: 0, left: 0, right: 0 }} /> : null}
                      <SwipeRow disabled={!ex} actions={[{ label: 'Change', icon: 'albums-outline', color: colors.accentDeep, onPress: choose }, { label: 'Remove', icon: 'trash-outline', color: colors.danger, onPress: () => remove(b.id, sid) }]}>
                        <DrillRow ex={ex} clip={clips.get(ex)} dosage={it?.dosage} locked={it?.locked} onPress={open} onLongPress={ex ? lift : undefined} missingText={`empty slot (${s.tags.join(' / ')}) · tap to choose`} trailing={ex ? <DragHandle onLift={lift} dragging={dragging} /> : undefined} />
                      </SwipeRow>
                    </View>
                  );
                }}
              />
            )}
          </View>
        );
      })}
      <Button title="Delete this workout" ghost danger={false} onPress={confirmDelete} style={{ marginTop: space.l }} />

      {picker && (
        <ExercisePicker
          visible
          title={picker.extra ? 'Add a drill' : `Choose for ${picker.slot.tags.join(' / ')}`}
          exercises={exercises ?? []}
          preferTags={picker.slot.tags}
          inSectionIds={w.items.filter((i) => i.blockId === picker.blockId && i.slotId !== picker.slotId).map((i) => i.exerciseId)}
          avoid={avoid.filter((a) => !w.items.some((i) => i.blockId === picker.blockId && i.slotId === picker.slotId && i.exerciseId === a.id))}
          onPick={(e) => (picker.extra ? addExtra(picker.blockId, e) : replace(picker.blockId, picker.slotId, e))}
          onClose={() => setPicker(null)}
        />
      )}
      {view !== null && entries.length > 0 && (
        <WorkoutViewer
          visible
          entries={entries}
          index={Math.min(view, entries.length - 1)}
          onIndex={setView}
          onClose={() => setView(null)}
          clipOf={(e) => clips.get(e)}
          actions={(en) => {
            const block = fw.blocks.blocks.find((b) => b.id === en.blockId)!;
            const slot = block.slots.find((s) => s.id === en.slotId) ?? ({ id: en.slotId, tags: [...new Set(block.slots.flatMap((s) => s.tags))] } as FrameworkSlot);
            return [
              { label: 'Replace', icon: 'albums-outline', onPress: () => { setView(null); setPicker({ blockId: en.blockId, slotId: en.slotId, slot }); } },
              { label: 'Dose', icon: 'timer-outline', onPress: () => setDoseFor({ blockId: en.blockId, slotId: en.slotId }) },
              { label: 'Card', icon: 'id-card-outline', onPress: () => { setView(null); router.push({ pathname: '/exercise/[id]', params: { id: en.exercise.id } }); } },
              { label: 'Remove', icon: 'trash-outline', destructive: true, onPress: () => { if (entries.length <= 1) setView(null); remove(en.blockId, en.slotId); } },
            ];
          }}
        />
      )}
      {doseFor && (() => {
        const it = w.items.find((i) => i.blockId === doseFor.blockId && i.slotId === doseFor.slotId && i.round === 1);
        const ex = it ? byId.get(it.exerciseId) : undefined;
        if (!it || !ex) return null;
        return <DosageSheet visible name={ex.name} clip={clips.get(ex)} dosage={it.dosage} repSeconds={ex.repSeconds} onChange={(d) => setDosage(doseFor.blockId, doseFor.slotId, d)} onClose={() => setDoseFor(null)} />;
      })()}
      <PromptSheet
        visible={!!saveFor}
        title="Save this section"
        placeholder="e.g. Saturday warm-up"
        initial={fw.blocks.blocks.find((b) => b.id === saveFor)?.name ?? ''}
        onClose={() => setSaveFor(null)}
        onConfirm={async (name) => {
          const b = fw.blocks.blocks.find((x) => x.id === saveFor);
          if (!b) return;
          const drills = sectionDrills(w.items, b.id, b.slots.map((s) => s.id));
          if (drills.length === 0) { Alert.alert('Nothing to save', 'This section has no drills yet.'); return; }
          await saveSectionPreset(db, { name, drills, fromBlockName: b.name });
          setSaveFor(null);
          Alert.alert('Saved', `"${name}" · ${drills.length} drills. Use the ⊞ button on any section to drop it in.`);
        }}
      />
      <SectionBankSheet
        visible={!!bankFor}
        onClose={() => setBankFor(null)}
        exercisesById={byId}
        onPick={(preset) => {
          const b = fw.blocks.blocks.find((x) => x.id === bankFor);
          if (!b) return;
          const rounds = b.kind === 'rounds' ? ov(b.id).rounds ?? b.rounds ?? 1 : 1;
          save(applySection(w.items, b.id, rounds, preset.drills));
          setBankFor(null);
        }}
      />
      <Sheet visible={restSheet === 'drills'} onClose={() => setRestSheet(null)} title="Rest between drills">
        {DRILL_RESTS.map((r) => <OptionRow key={r} label={r === 0 ? '0 s (just a 5 s cue)' : `${r} s`} selected={(w.inputs.restBetweenExercisesSec ?? 15) === r} onPress={() => { save(w.items, { ...w.inputs, restBetweenExercisesSec: r }); setRestSheet(null); }} />)}
      </Sheet>
      <Sheet visible={restSheet === 'sections'} onClose={() => setRestSheet(null)} title="Break between sections">
        {SECTION_BREAKS.map((r) => <OptionRow key={r} label={r === 0 ? '0 s (just a 10 s get-ready)' : `${r} s`} selected={(w.inputs.restBetweenSectionsSec ?? 60) === r} onPress={() => { save(w.items, { ...w.inputs, restBetweenSectionsSec: r }); setRestSheet(null); }} />)}
      </Sheet>
      <Sheet visible={!!breakSheet} onClose={() => setBreakSheet(null)} title="Break between rounds">
        {BREAKS.map((r) => {
          const b = fw.blocks.blocks.find((x) => x.id === breakSheet);
          return <OptionRow key={r} label={`${r} s`} selected={!!b && breakOf(b) === r} onPress={() => { save(w.items, { ...w.inputs, restBetweenRoundsSec: r }); setBreakSheet(null); }} />;
        })}
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  progressWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.45)' },
  progressCard: { flexDirection: 'row', alignItems: 'center', gap: space.m, backgroundColor: colors.surface, borderRadius: radius.l, paddingHorizontal: space.xl, paddingVertical: space.l },
  progressText: { ...type.bodyStrong, color: colors.ink, fontVariant: ['tabular-nums'] },
  h1Input: { ...type.h2, color: colors.ink, paddingVertical: 4 },
  descInput: { ...type.body, fontSize: 14, color: colors.inkSoft, paddingVertical: 2, minHeight: 22 },
  small: { ...type.caption, color: colors.muted },
  headerTools: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  breakBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 28, paddingHorizontal: space.s, borderRadius: radius.pill, backgroundColor: colors.surface },
  breakText: { ...type.caption, color: colors.inkSoft, fontVariant: ['tabular-nums'] },
  roundsText: { ...type.bodyStrong, color: colors.ink, fontVariant: ['tabular-nums'], minWidth: 34, textAlign: 'center' },
  skipBtn: { minHeight: 32, paddingHorizontal: space.m, borderRadius: radius.pill, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
  skipText: { ...type.caption, fontWeight: '700', color: colors.ink },
  addRow: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: hit.min, paddingHorizontal: space.xs },
  link: { ...type.body, fontSize: 14, fontWeight: '600', color: colors.accent },
});
