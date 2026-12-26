import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Dimensions, Pressable, ScrollView, StyleSheet, Text, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { db } from '../src/db';
import { SETTING_WELCOME_SEEN, setSetting } from '../src/db/settings';
import { FigurePlayer, clipFromProcessed, type FigureClip } from '../src/figure';
import { processCapture, type RawFrame } from '../src/pipeline';
import { Button } from '../src/ui/Button';
import { Brand } from '../src/ui/primitives';
import { colors, radius, space, type } from '../src/ui/theme';

type IconName = React.ComponentProps<typeof Ionicons>['name'];
type Page = { title: string; body: string; clip?: number; rows?: { icon: IconName; text: string }[] };

/**
 * First-launch welcome (owner 2026-12-26: "a wizard for new installations that explains the essence of the app,
 * how to use it and how to share your workouts … salesy, with a very strong and friendly opener"). Six swipeable
 * screens, the figure moving on three of them (bundled lab reels and the owner's wall plank, drawn live by the
 * same renderer as the cards). Shown once (setting `welcomeSeen`); Dev tab ▸ "Show the welcome again".
 */
const PAGES: Page[] = [
  { title: 'Every move you love, drawn.', body: 'Film an exercise or share a reel. MoveLab draws it as a clean, moving figure: no face, no gym, just the move.', clip: 0 },
  { title: 'Catch a move in seconds.', body: 'The video is deleted the moment the figure is made. Nothing leaves your phone.', rows: [
    { icon: 'logo-instagram', text: 'Share a reel from Instagram to MoveLab' },
    { icon: 'videocam-outline', text: 'Film yourself or a friend with the camera' },
    { icon: 'images-outline', text: 'Pick any clip you already saved' },
  ] },
  { title: 'Your library draws itself.', body: 'Every capture becomes a card: tags, tempo, reps, the floor, even the wall it leaned on. Search it, filter it, share a card as a GIF.', clip: 1 },
  { title: 'Workouts, ready when you are.', body: 'Tap Today for a workout built from your own cards, or build one by hand. Big figure, big timer, fifteen seconds more whenever you need them.', clip: 2 },
  { title: 'Share it with your people.', body: 'Coaches and physios: this part is for you.', rows: [
    { icon: 'construct-outline', text: 'Build a workout from your drills' },
    { icon: 'share-outline', text: 'Send it as a file: WhatsApp, AirDrop, mail' },
    { icon: 'phone-portrait-outline', text: 'They open it in MoveLab and see the move, not your video' },
  ] },
  { title: 'Start with one move.', body: 'One reel, one clip, one minute. The rest follows.', clip: 0 },
];

const CLIPS: { load: () => RawFrame[]; pick: (segs: ReturnType<typeof processCapture>) => ReturnType<typeof processCapture>[number] }[] = [
  { load: () => require('../src/pipeline/__fixtures__/owner/capture-2026-11-17-DfSGZN3Dn7V-wallplank.json').result.frames, pick: (s) => s.reduce((a, b) => (b.xy.length > a.xy.length ? b : a)) },
  { load: () => require('../reference/sample-data/reel2_staff_mp33.json'), pick: (s) => s[0] },
  { load: () => require('../reference/sample-data/reel3_burpee_mp33.json'), pick: (s) => s.reduce((a, b) => (b.xy.length > a.xy.length ? b : a)) },
];

export default function Welcome() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const W = Dimensions.get('window').width;
  const H = Dimensions.get('window').height;
  const scroller = useRef<any>(null);
  const [index, setIndex] = useState(0);
  const [clips, setClips] = useState<(FigureClip | null)[]>([]);

  // the three figures are drawn from bundled captures; the pipeline runs once, after the first paint
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        setClips(CLIPS.map((c) => clipFromProcessed(c.pick(processCapture({ frames: c.load() })))));
      } catch (e) {
        console.warn('welcome: clips failed', e);
        setClips(CLIPS.map(() => null));
      }
    }, 50);
    return () => clearTimeout(t);
  }, []);

  const stageW = Math.min(W - space.xl * 2, 420);
  const stageH = Math.round(Math.min(stageW * 0.92, H * 0.38));

  const finish = async (then: 'add' | 'browse') => {
    try { await setSetting(db, SETTING_WELCOME_SEEN, '1'); } catch {}
    if (then === 'add') router.replace({ pathname: '/library', params: { add: String(Date.now()) } });
    else if (router.canGoBack()) router.back();
    else router.replace('/library');
  };
  const goTo = (i: number) => { scroller.current?.scrollTo({ x: i * W, animated: true }); };
  const onEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.round(e.nativeEvent.contentOffset.x / W);
    if (i !== index) { setIndex(i); Haptics.selectionAsync().catch(() => {}); }
  };
  const last = index === PAGES.length - 1;

  return (
    <View style={[styles.root, { paddingTop: insets.top + space.s }]}>
      <View style={styles.top}>
        <Brand size={26} />
        {!last ? <Pressable onPress={() => finish('browse')} hitSlop={10} style={({ pressed }) => [styles.skip, pressed && { opacity: 0.7 }]}><Text style={styles.skipText}>Skip</Text></Pressable> : <View style={{ width: 44 }} />}
      </View>
      <ScrollView ref={scroller} horizontal pagingEnabled showsHorizontalScrollIndicator={false} onMomentumScrollEnd={onEnd} style={{ flex: 1 }} bounces={false}>
        {PAGES.map((p, i) => {
          const clip = p.clip !== undefined ? clips[p.clip] : undefined;
          return (
            <View key={i} style={[styles.page, { width: W }]}>
              <View style={styles.visual}>
                {p.clip !== undefined ? (
                  <View style={[styles.stage, { width: stageW, height: stageH }]}>
                    {clip ? <FigurePlayer clip={clip} width={stageW} height={stageH} playing={Math.abs(i - index) <= 1} speed={1} /> : null}
                  </View>
                ) : (
                  <View style={[styles.rows, { width: stageW }]}>
                    {p.rows!.map((r, k) => (
                      <View key={k} style={styles.row}>
                        <View style={styles.rowIcon}><Ionicons name={r.icon} size={24} color={colors.ink} /></View>
                        <Text style={styles.rowText}>{r.text}</Text>
                      </View>
                    ))}
                  </View>
                )}
              </View>
              <View style={styles.text}>
                <Text style={styles.title}>{p.title}</Text>
                <Text style={styles.body}>{p.body}</Text>
              </View>
            </View>
          );
        })}
      </ScrollView>
      <View style={[styles.bottom, { paddingBottom: insets.bottom + space.l }]}>
        <View style={styles.dots}>{PAGES.map((_, i) => <View key={i} style={[styles.dot, i === index && styles.dotOn]} />)}</View>
        {last ? (
          <View style={{ gap: space.s }}>
            <Button title="Add my first exercise" icon="add" size="l" onPress={() => finish('add')} />
            <Button title="Look around first" secondary onPress={() => finish('browse')} />
          </View>
        ) : (
          <Button title={index === 0 ? 'Show me how' : 'Next'} size="l" onPress={() => goTo(index + 1)} />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.xl, minHeight: 44 },
  skip: { minHeight: 44, justifyContent: 'center', paddingHorizontal: space.s },
  skipText: { ...type.bodyStrong, color: colors.muted },
  page: { flex: 1, justifyContent: 'center', paddingHorizontal: space.xl, gap: space.xl },
  visual: { alignItems: 'center', justifyContent: 'center' },
  stage: { borderRadius: radius.xl, overflow: 'hidden', backgroundColor: colors.paper },
  rows: { gap: space.m },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.l, backgroundColor: colors.surface, borderRadius: radius.l, padding: space.l, minHeight: 72 },
  rowIcon: { width: 44, height: 44, borderRadius: radius.m, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
  rowText: { ...type.bodyStrong, color: colors.ink, flex: 1 },
  text: { gap: space.m },
  title: { ...type.h1, fontSize: 36, lineHeight: 42, color: colors.ink },
  body: { ...type.body, fontSize: 17, lineHeight: 24, color: colors.inkSoft },
  bottom: { paddingHorizontal: space.xl, paddingTop: space.m, gap: space.l },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.surfaceAlt },
  dotOn: { width: 18, backgroundColor: colors.accent },
});
