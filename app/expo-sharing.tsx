import React, { useEffect } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { parseReel } from '../src/capture/embed';
import { colors } from '../src/ui/theme';

/** Target of the share extension's deep link (movelab:///expo-sharing): route the payload and leave. */
export default function ExpoSharingRoute() {
  const router = useRouter();
  useEffect(() => {
    let payloads: ReturnType<typeof Sharing.getSharedPayloads> = [];
    try { payloads = Sharing.getSharedPayloads(); } catch {}
    try { Sharing.clearSharedPayloads(); } catch {}
    const p = payloads[0];
    const val = p ? String(p.value ?? '') : '';
    const reel = val ? parseReel(val) : null;
    console.log('share-into route:', payloads.length, p?.shareType, reel ? `reel ${reel.code}` : val.slice(0, 80));
    const t = setTimeout(() => {
      if (reel) router.replace({ pathname: '/capture', params: { code: reel.code, kind: reel.kind, url: val } });
      else if (p && (p.shareType === 'video' || p.shareType === 'file' || /\.(mp4|mov)$/i.test(val))) router.replace({ pathname: '/review', params: { uri: val, title: 'shared video' } });
      // no payload left: the layout's share handler (app resume / URL event) already opened Capture or Review
      // underneath — step out of the way instead of replacing it (Android 2026-12-09: sharing into the running
      // app always ended on the Library because this replace() won the race)
      else if (router.canGoBack()) router.back();
      else router.replace('/library');
    }, 50);
    return () => clearTimeout(t);
  }, []);
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg, gap: 10 }}>
      <ActivityIndicator color={colors.accent} />
      <Text style={{ color: colors.muted }}>Opening the shared reel…</Text>
    </View>
  );
}
