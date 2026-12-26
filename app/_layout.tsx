import React, { useEffect, useState } from 'react';
import { ActivityIndicator, AppState, I18nManager, Linking, Platform, Text, View } from 'react-native';
import { isWorkoutFileUrl } from '../src/db/workoutPackage';

// The UI is English/LTR; on Hebrew devices iOS would mirror rows (close buttons end up on the far edge).
if (I18nManager.isRTL) { I18nManager.allowRTL(false); I18nManager.forceRTL(false); }
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as Sharing from 'expo-sharing';
import { parseReel } from '../src/capture/embed';
import { sql } from 'drizzle-orm';
import { db, useDbMigrations } from '../src/db';
import { seedIfNeeded } from '../src/db/seed';
import { colors } from '../src/ui/theme';
import { importLabReels } from '../src/db/devImport';
import Constants from 'expo-constants';
import { SETTING_WELCOME_SEEN, getSetting } from '../src/db/settings';
import { File, Paths } from 'expo-file-system';

/** Share sheet → app (expo-sharing "share into"): a reel link opens Capture, a video opens Review. */
function useSharedPayloads(enabled: boolean) {
  const router = useRouter();
  useEffect(() => {
    if (!enabled) return;
    const handle = (why: string) => {
      let payloads: ReturnType<typeof Sharing.getSharedPayloads> = [];
      try { payloads = Sharing.getSharedPayloads(); } catch (e) { console.log('share-into:', why, 'getSharedPayloads failed', String(e)); return; }
      if (!payloads.length) return;
      try { Sharing.clearSharedPayloads(); } catch {}
      const p = payloads[0];
      const val = String(p.value ?? '');
      const reel = parseReel(val);
      console.log('share-into:', why, p.shareType, reel ? `reel ${reel.code}` : val.slice(0, 80));
      if (reel) {
        router.push({ pathname: '/capture', params: { code: reel.code, kind: reel.kind, url: val } });
      } else if (p.shareType === 'video' || p.shareType === 'file' || /\.(mp4|mov)$/i.test(val)) {
        router.push({ pathname: '/review', params: { uri: val, title: 'shared video' } });
      }
    };
    handle('mount');
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') handle('active'); });
    return () => sub.remove();
  }, [enabled]);
}

/** A .movelab workout file opened with the app (Files, WhatsApp, AirDrop, mail) → the import screen. */
function useWorkoutFiles(enabled: boolean) {
  const router = useRouter();
  useEffect(() => {
    if (!enabled) return;
    const open = (url: string | null | undefined) => { if (isWorkoutFileUrl(url) || (url?.startsWith('content://') ?? false)) router.push({ pathname: '/import', params: { uri: url! } }); };
    Linking.getInitialURL().then(open).catch(() => {});
    const sub = Linking.addEventListener('url', (e) => open(e.url));
    return () => sub.remove();
  }, [enabled]);
}

export default function Layout() {
  const router = useRouter();
  const { success, error } = useDbMigrations();
  const [seeded, setSeeded] = useState(false);
  // Android always routes a share to app/expo-sharing.tsx (expo-sharing turns the SEND intent into a
  // movelab://expo-sharing URL, cold and warm); that screen owns the payload there. Consuming it here as well made
  // the screen find nothing and replace Capture with the Library (owner's wife's phone + emulator, 2026-12-09).
  useSharedPayloads(!!success && seeded && Platform.OS !== 'android');
  useWorkoutFiles(!!success && seeded);
  useEffect(() => {
    if (error) console.error('db: migration error', error);
    if (success) {
      let autorouted = false;
      seedIfNeeded(db)
        .then(async () => {
          const tables = await db.all<{ name: string }>(sql`select name from sqlite_master where type = 'table' order by name`);
          if (!(globalThis as any).__movelabDbLogged) { (globalThis as any).__movelabDbLogged = true; console.log(`db: ready; tables = ${tables.map((t) => t.name).join(', ')}`); }
          // simulator only (no capture possible there): fill an empty library with the 3 lab reels
          if (__DEV__ && !Constants.isDevice) {
            const n = await db.all<{ c: number }>(sql`select count(*) as c from exercise`);
            if (n[0]?.c === 0) console.log(`dev: simulator auto-import → ${await importLabReels(db)} exercises`);
            // drop a video at Documents/autoreview.mp4 (xcrun simctl … container) to open Review on launch
            const auto = new File(Paths.document, 'autoreview.mp4');
            if (auto.exists) setTimeout(() => router.push({ pathname: '/review', params: { uri: auto.uri, title: 'autoreview.mp4' } }), 800);
            // drop a route name in Documents/autoroute.txt (e.g. "devshare") to open that screen on launch
            const route = new File(Paths.document, 'autoroute.txt');
            if (route.exists) { const r = (await route.text()).trim(); if (r) { autorouted = true; setTimeout(() => router.push(`/${r}` as never), 800); } }
          }
          setSeeded(true);
          // first launch: the welcome flow, unless the app was opened by a share or a dev hook
          if (!autorouted && !(await getSetting(db, SETTING_WELCOME_SEEN))) {
            let shared = false;
            try { shared = Sharing.getSharedPayloads().length > 0; } catch {}
            if (!shared) setTimeout(() => router.push('/welcome'), 600);
          }
        })
        .catch((e) => console.error('seed failed', e));
    }
  }, [success, error]);

  if (error) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: 24, backgroundColor: colors.bg }}>
        <Text style={{ fontWeight: '700', color: colors.ink }}>Database migration failed</Text>
        <Text selectable style={{ color: colors.inkSoft }}>{String(error)}</Text>
      </View>
    );
  }
  if (!success || !seeded) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.bg }}>
        <ActivityIndicator color={colors.muted} />
      </View>
    );
  }
  return (
    <>
    <StatusBar style="light" />
    <Stack screenOptions={{ headerBackTitle: 'Back', headerTitleStyle: { fontSize: 16, fontWeight: '700', color: colors.ink }, headerTintColor: colors.accent, headerTransparent: false, headerShadowVisible: false, headerStyle: { backgroundColor: colors.bg }, contentStyle: { backgroundColor: colors.bg } }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="exercise/[id]" options={{ title: 'Exercise' }} />
      <Stack.Screen name="exercise/new" options={{ title: 'New exercise', presentation: 'modal' }} />
      <Stack.Screen name="capture" options={{ title: 'Capture' }} />
      <Stack.Screen name="review" options={{ title: 'Review', headerBackVisible: false }} />
      <Stack.Screen name="expo-sharing" options={{ headerShown: false }} />
      <Stack.Screen name="frameworks/index" options={{ title: 'Frameworks' }} />
      <Stack.Screen name="frameworks/[id]" options={{ title: 'Edit framework' }} />
      <Stack.Screen name="player/[workoutId]" options={{ headerShown: false, gestureEnabled: false }} />
      <Stack.Screen name="workout/[id]" options={{ title: 'Workout' }} />
      <Stack.Screen name="build" options={{ title: 'Build a workout', presentation: 'modal' }} />
      <Stack.Screen name="import" options={{ title: 'Shared workout', presentation: 'modal' }} />
      <Stack.Screen name="similar" options={{ title: 'Alike drills (calibration)' }} />
      <Stack.Screen name="debug" options={{ title: 'Pose debug' }} />
      <Stack.Screen name="login" options={{ title: 'Instagram login (your session)' }} />
      <Stack.Screen name="figures" options={{ title: 'Figure renderer (Phase 2)' }} />
      <Stack.Screen name="welcome" options={{ headerShown: false, presentation: 'fullScreenModal', gestureEnabled: false }} />
    </Stack>
    </>
  );
}
