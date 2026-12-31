# 07 — Changelog and working log

_What was done, when, and what is open. Newest first. Keep entries short; details live in the phase docs,
`docs/06-design-direction.md` and the commit history (`git log --format='%ad %s' --date=short`)._

## 2026-12-31 (Wednesday) — the no-app workout share
Owner on trainer adoption: "the client must need nothing" → "i love the no app workout share do it now".
- **Workout as one animated GIF** (`src/export/workoutGif.ts`): title, sender and length in a header, a label row per
  section ("3 rounds" at the right), the drills two across, each figure moving on its own paper stage with its name
  and sets or time under it, "Made with MoveLab" at the foot. 720 px wide, 10 fps, 6 s, about 2.5 MB for five drills;
  opens inline in WhatsApp, iMessage, mail. Rendered by the same Skia `drawFrame` as the cards; skeletons only.
- `encodeGifFrom` (`src/export/gif.ts`): frames produced on demand, palette sampled from three of them, so a tall
  strip never holds every RGBA frame (4 MB each) at once; `encodeGif` now wraps it, test added.
- Workout screen: the share icon opens a sheet — "To anyone, as a GIF" / "To a MoveLab user, as a file". Dev hook
  `devgif?workout=<id>` renders a workout to Documents.

## 2026-12-26 (Friday) — first-launch welcome; landing page; sharp GIF export
- **Welcome flow** (`app/welcome.tsx`): six swipeable screens shown once on first launch (setting `welcomeSeen`), the
  figure moving on three of them (the owner's wall plank, the staff flow, the burpee loop, drawn live from bundled
  captures). Opener "Every move you love, drawn."; then how to catch a move, the library, workouts, sharing with
  "your people" (coaches and physios), and "Start with one move" landing in the Add sheet (`/library?add=…`). Skipped
  when the app opens from a share or a dev hook. Dev tab ▸ Welcome ▸ "Show the welcome again".
- **Landing page** (`~/Desktop/workspace/movelab-landing`, outside the repo): built with the Hallmark design skill
  (theme Ink), reviewed by a fresh-eyes subagent, cut down at the owner's request to one hero screen aimed at
  coaches and physios ("Your exercises, drawn for your people."). The figure is an 880 px GIF rendered by the app
  through the new dev-only `app/devgif.tsx` route (any raw capture, any width → Documents/devgif.gif).
- Re-signed 2026-12-18 (full rebuild after an Xcode update) and 2026-12-26; profile to 2027-01-02.

## 2026-12-18 (Thursday) — player time flexibility, dosing with the drill in view, "next ends the workout"
Owner's list after a week of use: ±15 s on every time during a workout; the builder's dose step "is not comfortable
cause we can't see the drill"; "a click on next ends the workout which is probably a bug"; keep the how-was-it data.
- **Player**: −15 s / +15 s chips flank the timer on every step (drill, rest, get-ready); never below one second
  (`plus` clamps — cutting short is what skip is for). The long-press "jump a section" on the small skip/back
  buttons is gone (a held tap on next with one section left ended the workout) and `skipBlock` is a no-op when
  there is no next section (the section arrow hides). Tests for both.
  **Later the same day**, owner: "I want the option to move between rounds and you removed it" → the section pill's
  arrows / swipe and the long-press on the small skip/back buttons now move by *round* (`skipRound` / `backRound`:
  next round, or the next section after the last round; back to the start of this round, then the previous round,
  then the previous section). Never ends the workout. Tests.
- **Dose with the drill moving** (`src/ui/DosageSheet.tsx`): the builder's Dose step lists drills as rows (figure,
  dose, ≈ seconds) and a tap opens a sheet with the drill playing, For time / For reps, −/+ (5 s / 1 rep), presets,
  "each side", and what it comes to in the workout (tempo from the reel when known). The saved-workout screen's
  viewer got a "Dose" action opening the same sheet (replaces Less / More).
- **Session memory** (`session.stats`, migration 0005): elapsed vs planned seconds, drills done vs total, drills
  skipped before half their time, ±15 s per exercise, `left` when the workout was abandoned (feedback stays null
  then; the generator already ignores sessions without feedback). Nothing reads it yet — "discuss later".
- Xcode updated itself to 27B52 → the weekly re-sign took a full native rebuild (~1 h); profile to 2026-12-25.

## 2026-12-09 (Tuesday) — Android share-into fixed on the owner's wife's phone
Owner: "i get it on the share menu but when sharing nothin happens. checked on two videos".
- Reproduced on the emulator: sharing a reel link while MoveLab was already open brought it to the front on the
  Library. Chain on Android: expo-sharing turns the SEND intent into a `movelab://expo-sharing` URL event (cold and
  warm) → expo-router lands on `app/expo-sharing.tsx`. But the layout's `useSharedPayloads` (app-resume handler, added
  for iOS) consumed the payload first and pushed Capture; the sharing screen then found nothing and `replace`d the top
  screen with the Library — Capture never showed. `router.back()` from that screen does nothing either (stuck on
  "Opening the shared reel…"). Fix: on Android the sharing screen is the only consumer (`useSharedPayloads` is iOS-only
  now); the screen steps back instead of replacing when it has nothing. Verified cold and warm on the emulator (two
  different reels, Capture each time). APK `MoveLab-0.0.7-instagram-fix.apk`.
- Still unknown from the owner's report: "I don't see the record screen / record yourself and capture" — asked for a
  screenshot of the + sheet; the emulator's 0.0.6 shows all four rows.

## 2026-12-01 (Monday) — Instagram capture on Android; phone re-signed
Owner: "do u have an apk for my wife with screen recording and what we did?" → "do instagram as well".
- **Android screen recorder** (`modules/screen-recorder/android`, Kotlin): MediaProjection mirrored onto a MediaRecorder
  surface (H.264, 30 fps, long side ≤ 1920, video only), inside a foreground service of type *mediaProjection* — Android 14+
  only hands the projection to a running foreground service, so the recorder lives in `ScreenRecordService` and the
  module talks to it through its companion. Same JS surface as ReplayKit (`start` / `stop` / `discard` / `isRecording` /
  `screenInfo`); `start()` goes through the system consent dialog every time (the token is single-use). Found on the
  emulator: Android 14+ defaults the dialog to "A single app", which then asks the user to pick one and does not list
  MoveLab itself → the request now asks for the whole display (`MediaProjectionConfig.createConfigForDefaultDisplay()`),
  one tap on "Start". A recording the system ends on its own (status-bar stop, screen lock) is kept for the next `stop()`.
- **Share into MoveLab from Instagram on Android**: `SEND` intent filters (`text/plain`, `video/*`) via expo-sharing's
  Android option in `app.json` (+ `share_into_scheme` string); the existing `useSharedPayloads` / `expo-sharing` route
  handle the link. The Add sheet's "Paste an Instagram link" works on Android now (the iPhone-only alert is gone).
- Verified end to end on the Android 35 emulator: shared link → Capture (embed plays under the desktop UA) → "Model it"
  → consent → recording (cast icon) → stop → Review: 67/67 frames, the wall plank found, tagged `core` + `wall`, wall
  drawn behind the figure, 862×1078 crop from the video rect. (The emulator's recorder only kept ~5 fps; a phone records 30.)
- APKs on the Desktop: `MoveLab-0.0.5-walls.apk` (walls/bars, Photos/camera capture) and `MoveLab-0.0.6-instagram.apk`
  (the above). iPhone re-signed (profile to 2026-12-04); Apple Developer enrollment still pending.
- Open: real-phone speed; APK size (260 MB, models bundled); app audio is not recorded (never needed); the Instagram
  *page* mode on Android shares the WebView's cookie jar, so the owner's wife logs in once in the app's Login screen.

## 2026-11-17 (Tuesday) — walls and bars from the body; Android capture port in progress
Owner: "u can do all android captures, and than move on to the walls and bars and well test it all together".
- **Walls and bars** (`src/pipeline/support.ts`, commit `e4780f5`): never seen, inferred from where the body holds
  still. Wall = a foot or hand still ≥ 1 s, off the floor and above the hips, beyond every joint on that side, hips
  well off the floor, body leaning on it (feet above the shoulders, or the shoulders leaning toward it; hands only by
  leaning — reel 2's staff held out to the side passed everything else). Bar = both hands still above the shoulders
  and level while the hips swing ≥ 0.3 torso beneath them, reaching ≥ 1.2 torso below the hands (a standing overhead
  hold has the shape but nothing hangs; the floor cannot tell them apart because hanging feet count as contacts, the
  motion can). Stored as `scene.wall` / `scene.bar` on the card, drawn as a slab / a rod behind the figure, tagger
  suggests `wall` / `pullup-bar`. No false support on the three lab reels and the owner captures.
  **Owner test the same evening** (hannahbarrettyoga wall plank, fixture `capture-2026-11-17-DfSGZN3Dn7V-wallplank.json`):
  no wall at first — the feet were "contacts", so the fitted floor tilted 19° up to them and against it they were on
  the floor. Fixes: "off the floor" is judged against a level line through the clip's lowest contacts; a horizontal
  body with raised feet counts as leaning on the wall; the face is a *band* between the nearest and farthest touch
  points, measured from the drawn feet (the analysis track's toes sat 15–25 px off them: "one leg looks like it's
  floating"). Open: the fitted floor itself still tilts toward wall contacts (re-fit from the other contacts once a
  wall is found); the 3/4 view knows nothing about walls (parked with Phase 14).
- **Android capture** (`modules/pose/android`, Kotlin): port of the iOS module — MediaMetadataRetriever frame reader,
  MediaPipe Pose Landmarker (GPU → CPU fallback), RTMW through ONNX Runtime (NNAPI → CPU), scene analysis and scene
  diff ports, same JSON. Both models ship as assets (APK ≈ 260 MB). Found on the emulator: R8 renamed the protobuf
  fields MediaPipe reads by reflection → keep rules; ORT 1.32's telemetry JNI symbol missing → pinned 1.20. Verification
  on the Android 35 arm64 emulator (4 GB): the owner's 6 s lying-drill recording → auto-crop, 184/188 frames with
  a person, one push exercise with fingers, saved to the library (309 ms/fr on the emulator's software path; a
  real phone is the open question). Also found: the GPU delegate can fail on its first *run* (software GL) → CPU
  retry on that frame; the .onnx asset is stored compressed → streamed out once. APK `MoveLab-0.0.4-capture.apk`
  (≈ 260 MB with both models) on the Desktop. Vision second opinion and reel-link capture stay iOS-only.
- Weekend: the owner's phone needed re-signing (profile to 2026-11-24); Apple Developer enrollment still pending.

## 2026-11-13 (Friday) — fingers and feet from the whole-body model (Phase 17 step 3)
Owner: "lets go in order" (fingers/feet → re-capture old cards → Android capture → staff/props). Commit `05417fb`.
- **Hands:** `src/pipeline/hands.ts` carries the 21 points per hand in the forearm frame (same recipe as `feet()`),
  smoothed 0.25 s; a hand whose own wrist is not at this arm's wrist is dropped, points beyond a hand's reach are
  dropped, gaps ≤ 2 s bridged (hold rule), longer stay empty. Drawn as a palm (wrist + four finger bases) and
  tapered finger chains; MediaPipe-only clips keep the three-point wedge. On the owner's 11-10 hybrid capture both
  hands are drawn in ≥ 94 % of frames.
- **Feet bug found while measuring:** the raw heel/toe points were measured against the *pinned* ankle, so every
  foot was off by the root-pinning offset (30 px on a 73 px shin in the lying drill — misplaced, and many rejected
  by `maxRatio`). `feet()` now takes `pinOffset`; measured frames 108 → 187, toe error vs the model 15 → 2 px median.
  Whole-body feet use score ≥ 0.4 (two 30 px misses sat in the 0.3–0.4 band, none above). The small toe (`wb.feet`)
  gives the foot a sole. Codec flags bit 3 (hands) and bit 4 (small toes); ≈ 4.9 KB/s at 15 fps with hands.
- Dev: `app/figures.tsx` shows the hybrid owner capture as a fourth fixture (default selection).
- **Walls / bars (owner question):** infer the support surface from the body, like the floor from contacts — hands
  or feet still, off the floor, at one x → a wall; hands still above the head with the body hanging → a bar. Manual
  prop tag as fallback; moving props (bands, kettlebells) still need a detector. Planned as the first item of the
  props step (plan Phase 16).
- APK `MoveLab-0.0.3.apk` built 11-11 from the same main (import/play only; no capture on Android).
- Open: re-capture older cards with the new engine; Android capture; staff/props detectors; 3D view follow-up.

## 2026-11-10 (Tuesday) — "the core of our product, we can't compromise here"
Owner's capture DfWjXHKuRpu (a lying floor drill filmed head-on): the mat in a strange perspective, an arm
"firing to the sky", one drill split into three of which only one could be added. Fixture
`capture-2026-11-10-DfWjXHKuRpu-lying.json`, four fixes, all owner tests green:
- **Floor slope capped at 20°** (`MAX_FLOOR_SLOPE`): a one-sided contact fit (left toe + knee + hand) had given
  a = −0.70; reels never roll the camera that far, so the level is kept and the slope dropped.
- **Segmenter: glitches and flashes are not cuts.** A jump that comes back to the last trusted pose within 0.5 s
  is the model losing the body (the reference never advances onto a glitch frame); a scene cut with the same
  pose on both sides is a flash / overlay. The clip is now one periodic exercise (1.9 s/rep). Review also got
  "These are one exercise — merge all N".
- **2D bone-jump gate** in `sanityCheck`: a bone that changes > 50 % between frames and sits > 40 % off its median
  is rejected (the 3D rule missed an arm whose 3D length was plausible).
- **Inverted posture needs the 3D torso pointing down** (shoulders below hips, y > 0.8); a torso pointing at
  the camera is 'floor', not a handstand → no more "inverted → skill" on lying drills.
- **What stays wrong**: the legs. MediaPipe's own leg visibility on this clip averages 0.27 and Vision is worse;
  no cleaning fixes what the detector never saw. Owner's decision: **bring in the stronger whole-body model**
  (RTMW, 133 keypoints incl. fingers and feet). `scripts/rtmw_spike.py` runs it on a screen recording on the Mac
  and writes a MoveLab raw capture; the owner is recording the reel for the comparison.
- **Spike result (16:25)**: on the owner's screen recording of that reel (a kneeling plank-to-pike drill filmed low
  and head-on), both models were run on the identical cropped frames (`scripts/mp_spike.py` runs the app's own
  pose_landmarker_heavy). MediaPipe: a person in 153/188 frames, leg visibility 0.15, torso drawn floating
  off the body. RTMW-x-l (256×192): a person in 188/188, leg score 0.58, knees and feet on the mat in every
  sampled frame, fingers on the floor. Gotcha found on the way: the reel carries an anatomy graphic (three
  drawn torsos) and the person detector preferred those "people" — the spike now crops to the video area and
  keeps the largest body (`--crop`, `--pick largest`); the app must do the same (Vision human rectangles or
  MediaPipe's box, largest wins). **Decision: RTMW goes into the app (Phase 17 step 2).** Model size is the
  open question (x-l 229 MB; the lightweight l-m variant is being measured).
- **On device (evening)**: `modules/pose/ios/RTMW.swift` — ONNX Runtime (`onnxruntime-objc` 1.30, CoreML
  execution provider when available) running `rtmw-dw-l-m` 256×192 (129 MB; on the spike clip legs 0.46 vs 0.58
  for the 229 MB x-l, same joints visually — `compare-light.jpg`). Person box from Vision's human rectangles
  (largest), else MediaPipe's landmarks, else the whole frame. `engine: 'hybrid'` in `Pose.process` keeps
  MediaPipe for the 3D world track and replaces the 2D points with RTMW's (MediaPipe's kept under `mp`; hands
  21×2, feet and the box under `wb`). Review uses hybrid; the stats line shows the engine, ANE/CPU and ms per
  frame. The model is git-ignored (GitHub refuses > 100 MB): `scripts/fetch-models.sh` downloads it.
- **First device runs (16:53, 17:05)**: ANE, 7 ms/frame. Run 1 accepted only 114/409 frames with scores half of
  the Mac's — the crop was upside down (a CTM flip in the CGContext draw); found by running the phone's crop code
  on macOS against rtmlib's warpAffine (`abs diff 39 → 2.6`, model score on the crop 0.19 → 0.55). Run 2:
  379/395 frames, one exercise, 1.9 s/rep, the figure on the mat ("much better and now actually visible").
  Pipeline then re-tuned for the hybrid engine: MediaPipe's 3D bone flags no longer veto the 2D joints, and the
  limb "collapse" rule (a MediaPipe failure mode) is off for hybrid frames — knees together in the pike were
  flagged every rep. Quality on the fixture `capture-2026-11-10-DfWjXHKuRpu-hybrid.json`: 3 % (MediaPipe) →
  51 % (hybrid, first run) → 82 % (no 3D veto) → ≥ 90 % (no collapse rule), legs known in every frame.
  The Review path (`processRange`) needed the same two rules (57 % on the phone until it had them; a test now
  keeps both paths in step). Owner, 17:40: **"this is insane, I get good tracking, everything looks much clearer."**

## 2026-11-08 (Sunday) — the first version other people can use
Owner: "a version a person can record himself, upload videos from his gallery, create his own workouts and
get new workouts from me or from every other creator" — for a physical therapist handing patients exercises.
- **Share a workout as a file** (`.movelab`, `src/db/workoutPackage.ts` pure + `workoutTransfer.ts`): the
  workout's sections, drills, dosages, rests and every exercise it uses — name, tags, skeleton, 3D track,
  source link; never video. Share icon on the workout screen; the sender's name is asked once (new `setting`
  table, migration 0004) and shown to the receiver ("Dana sent you a workout"). Opening the file from Files /
  WhatsApp / AirDrop / mail (iOS UTI `com.segev.movelab.workout`; Android intent filters for content://)
  lands on `app/import.tsx`: preview, then "Add to my workouts" upserts the exercises by id (newer wins, local
  edits kept), puts the workout under Recent, and a re-sent file replaces the earlier copy. No backend.
- **Add sheet** on the Library "+" (`src/ui/AddSheet.tsx`): record with the camera (ImagePicker camera, video,
  90 s max; camera + microphone permission strings), pick a video from Photos, paste an Instagram link, type it
  in. Videos go through the same Review and are deleted after processing. On Android the video paths say
  "Not on Android yet" (pose is iOS-only until the Kotlin port).
- **Long-press a card** in the Library: add to a workout (the old select mode), open, share as GIF, archive,
  delete.
- **Hands** (owner, evening: "we don't have hands … hands have joints"): MediaPipe's index / pinky / thumb bases
  were captured but never drawn. The figure now has a palm wedge (wrist → index → pinky) and a thumb taper, only
  when detected; hold carries them with the arm. Finger joints (21/hand) stay a Phase 16 step 2 item.
- **Props, step 1 — the staff**: `src/pipeline/props/staff.ts` ports the rigid-rod tracker (staffproc3.py):
  constant length (p97), completion on the side that continues the previous centre, hands-following through
  gaps, One-Euro, outlier gating, behind-body hysteresis. On the lab staff reel the end-jerk spikes drop
  338 → 66 px/frame (prototype 449 → 76). Stored in the figure blob (codec flag bit 2), drawn as a wood rod
  behind or in front of the body. **Missing: the on-device line detector** — the prototype's colour mask is
  specific to a wooden staff; a colour-agnostic detector near both wrists is the next step, so real captures
  do not get a staff yet (the lab staff reel does, from the prototype's detections).
- **Verified end to end** (evening): iPhone → WhatsApp → wife's Android, workout imported ("amazing … it works").
  Android needed one more fix: a WhatsApp `content://` URI cannot be read as a string; it is copied into the cache
  first (`copyAsync`) and read from there.
- **Share failed with "You don't have access to the provided file"** (owner, first try): `File.write()` is async
  in this SDK and the call was not awaited, so expo-sharing checked a file that did not exist yet (simulator log:
  `exists=false size=0` right after the write). The React Native Share fallback tried in between presented a
  sheet that vanished and froze the app — removed. Fixed by awaiting `write()` (or `writeSync()`) before every
  share: workout file, GIF, library export, verdicts export, raw captures. Verified on the simulator
  (`Documents/autoroute.txt` dev hook opens a route on launch).
- **Re-signing** (2026-11-04 night): "MoveLab is not available" — the free profile expires 7 days after it is
  *created*, not installed; fixed by deleting the expired profiles and building with
  `xcodebuild -allowProvisioningUpdates` (expo run:ios cannot create profiles). Recipe in memory.

## 2026-11-04 (Wednesday) — capture quality, round two
- **Phase 14, 3D view (approved: "go with ur recommendations")**: every new card stores the cleaned 3D track
  (`figure3d`, 'ML3D' int16 mm, 15 fps, frame-aligned with the figure) and the camera's facing ratio
  (`scene.facing`: image shoulder width over 3D shoulder width, ≈ 1 frontal, ≈ 0 side). `view3d.ts` turns the
  3D track into a 2D clip seen from a camera yawed 35° (hips placed above the fitted floor from the pinned 2D
  track; orthographic; depth flags and feet from the rotated joints). `clipForExercise` picks the view for every
  screen (Library tiles, viewer, player, GIF): the 3/4 view automatically when facing ≥ 0.8, otherwise as
  filmed; the card has "As filmed / 3/4 view" chips (`scene.view` override, "auto" to clear). On the frontal
  kneeling fixture (facing 1.16) the 3/4 render shows the folded legs that the flat view loses
  (`scripts/dump3d.ts` + `scripts/preview.ts`). Older cards have no 3D track: re-process from Dev ▸ Raw captures.
- **3D view, owner's first look: "floating sometimes, the legs look awkward"** (same evening). Two causes:
  MediaPipe's world axes are the camera's and floor reels are filmed looking down (owner fixtures 17–22°, lab
  burpee 12°), so the figure's "vertical" was tilted; and the hips were placed from the 2D height, which the 3D
  leg lengths did not match. Fixed: `floorPlane`/`levelFloor` fit the 3D floor plane to the lowest joints of
  every frame and rotate the world level (one Rodrigues rotation, 3–4 passes because the lowest-joint set shifts),
  and the figure now rests on its own lowest joint (feet, knees or hands; ±0.25 s median). Owner to re-judge.
- **3D view is no longer a default** (owner: a frontal *standing* drill was "really distorted" in the 3/4 view;
  "lets not make it the default in the gallery until we figure things out"). Every card is flat unless its
  "3/4 view" chip is set; frontal reels get a one-line hint instead. The distortion itself: a standing drill's
  feet all sit at one depth, so the floor-plane fit had no depth information and rotated the body by a random
  pitch (lab mobility reel: 9.5° of roll from 0.21 m of spread). A tilt is now only fitted along an axis the
  contact points span by ≥ 0.35 m; otherwise that axis is left as filmed.
- **Visual scene cuts** (Phase 13 step 2): native `SceneDiff.swift` reports per-sample picture change inside the
  crop; pure `sceneCuts.ts` turns spikes into cut times; Review feeds `segment({ cutTimes })` and stores the
  series in raw captures. Needs the owner's captures to calibrate.
- **Floor pose, legs disappear** (fixture DfC8LdUIjV4): hidden frames are genuinely wrong in 2D (87–97 % > 25 %
  off), so the rejection stands; a "trust plausible mid-visibility joints" rule was tried and dropped. Review now
  also runs Apple Vision and keeps its output (`resultVision`) in the raw capture for an offline comparison →
  per-joint merge if it is better (Phase 13 step 3).
- **Floating figure** (fixture DfC8LdUIjV4-float, kneeling / hands on a mat): no contacts were found in the
  hands-and-knees parts (only heels, toes and feet-gated hands counted), so pinning held a stale offset and the
  figure hung 0.5–1 torso above the floor. Fixed: knees are ground points when the leg is folded (a plank's
  straight leg is excluded), hands count when they are the lowest point, and the floor's depth term is now
  fitted across frames from each contact's hip-relative depth (heels 0.5 m nearer sit 0.6 torso lower — one
  straight relation) with the line re-centred at the torso's depth; a scale term (px/m from the tilt-corrected
  torso) follows the figure's distance in frames without contacts; the depth term is capped at 1.2 torso per
  metre (uncapped it drew heels 1.3 torso under the ground) and the renderer's ground margin went from 0.3 to
  0.1 torso. Eval: owner fixtures and lab reels in
  `docs/eval-phase13.json`; `scripts/preview.ts` renders a contact sheet of a processed track (no deps).
- **Vision second opinion: negative result.** On a fresh capture of the kneeling reel (fixture DfC8LdUIjV4-restart,
  both models stored) Vision's legs are plausible and confident in only 3–20 of ~150 frames where MediaPipe's
  are not; its leg confidence is lower overall. Per-joint merge dropped. Legs folded under a kneeling body
  need a stronger whole-body model (parking lot: RTMW CoreML).
- **Player restart as a visual cut**: the same capture (recorded from the reel log, mid-stream, no timeline
  events) was split in two by a strong picture change at 4.3 s — the reel restarting. `restartPrefix`: a strong
  cut within the first 6 s of a mid-stream recording drops the duplicate prefix instead of splitting.
- **Hidden limbs are held** (owner: "keep the limbs, make them visible"): a limb hidden for ≤ 2 s keeps its last
  detected pose carried with its root joint (`src/pipeline/hold.ts`, tested; CLAUDE.md amended). Review's
  quality line no longer suggests deleting over hidden limbs. Owner: "kind of better but the movement is
  distorted" → the hold now blends the limb's shape between the two ends of a gap (no snap): max leg jump per
  frame 2.9 → 0.4 torso, jumps > 0.3 torso 55 → 11 of 2107 on the kneeling fixture. Root pinning damped too
  (One-Euro 0.5 Hz + 0.03 torso/frame slew): pin step per frame 0.34 → 0.03 torso, hip jumps 0.31 → 0.09; float
  +0.01–0.03 on three segments (eval-phase13.json).
- **Frontal floor poses** (same reel, full-screen preview 16:09): the camera faces the coach (facing ratio 1.16), the
  knees are 0.22 m nearer than the hips, so a kneeling thigh collapses to a stub in a flat drawing and the shin
  behind the thigh is guessed. Not fixable in 2D. Proposed next: **3D view** — store the cleaned 3D track
  (`figure3d`, already computed, never stored) and render from a rotated virtual camera when the pose is
  depth-ambiguous (plan parking lot → candidate Phase 14).
- **The actual floating bug**: `exerciseFromProcessed` spread the caller's fields after the scene it built, so
  Review's scene (crop / mat / camera flag) replaced the one carrying the fitted floor and the renderer fell
  back to "lowest ankle + 1.1 torso" — every card saved through Review since the floor fit existed floated
  in floor poses. Fixed in `src/db/exerciseRow.ts` (pure, tested); owner confirmed "now he is on the floor". The contact / depth-term work above still
  stands on the eval numbers. Review: tap a figure for a full-screen preview before adding.
- **Build pipeline bug**: three Release builds today failed (new Swift file needed `pod install`) while a filtered
  log made them look installed, so the phone ran Sunday's JS until 15:11. Lesson in the status brief + memory:
  keep the full log, check "Build Succeeded" + "Installing", verify a new string inside main.jsbundle.
- Android: fresh release APK (`~/Desktop/MoveLab-android/MoveLab-0.0.1-evening.apk`, 2026-11-01 night).
  Capture stays iOS-only until the Kotlin ports (Phase 9 step 5).

## 2026-11-01 (Sunday) — design pass, Android start, owner's session notes

**Shipped (all on `main`, local commits)**
- **Design pass** (`docs/06-design-direction.md`): dark-first tokens in `src/theme/tokens.ts`, primitives
  (`Button`, `IconButton`, `Chip`, `Screen` with pinned footer, `TitleBar`, `Sheet`, `SectionHeader`,
  `DrillRow`, `DrillPager`, `BigTimer`, `PromptSheet`, `Brand`), restyled Library, Player, Today,
  saved-workout. Figure keeps its paper stage. Player stage is budgeted so text never overlaps.
- **Viewer / picker** page natively (swipe = next drill; arrows scroll the pager). Tap a drill in a saved
  workout opens the viewer (was: the exercise card).
- **Share as GIF** on the exercise card: own GIF89a encoder (`src/export/gif.ts`, unit-tested), offscreen
  Skia render of the loop window, OS share sheet. Skeleton only, never video.
- **Creator handle** in names ("Push 1 · @coach") is a link to the creator's page.
- **Rests**: 15 s between drills (was a 5 s cue), 60 s break when a new section starts; per-workout inputs
  in Today's sheet and on the saved workout; +15 s works in all of them.
- **Swap mid-workout**: the player's "Swap" button also works during rest (swaps the upcoming drill).
- **Saved sections bank** (`section_preset` table, migration 0002): bookmark a section's drills under a
  name, drop a saved section into any section of Today or a saved workout, plus-button to add a drill.
- **Android, Phase 9 steps 1–3**: pose + screen-recorder resolve to a safe stand-in off iOS; Dev tab
  *Export library* / *Import library* (JSON, upsert by id, newer wins; seeds another phone); `expo prebuild
  --platform android` clean; Temurin 17 + Android SDK (platform 35, build-tools 35, NDK 27, cmake)
  installed on the Mac. Debug APK build in progress (first Gradle run stalled on downloads once; restarted).
- Dev tab: *Demo workout → player* (`movelab:///dev?demo=1`). Stack back label "Back". Bigger MoveLab
  wordmark on Today, brand row on Library.
- **Phase 10 — workout builder** (afternoon): `workout.blocks` (migration 0003) lets a workout own its
  sections; `src/db/builder.ts` (tested) builds blocks + items from sections and placed drills, and lets a
  framework workout take ownership when drills are reordered. `app/build.tsx` wizard (Shape → Place → Dose
  → Save / Save & start), Library select mode (long-press, tick, draggable tray, swipe down to cancel, "Build
  workout"), drag handle on every drill of a saved workout, Today menu "Build a workout by hand".
  `DraggableList` = pure-JS long-press-to-lift reorder (vertical + horizontal).
- **Android debug APK builds** (1 m 36 s once restricted to arm64; the four-ABI Skia build ran > 1 h).
  Release APK (standalone, to sideload) building next.
- **Phase 12 steps 1–3** (late afternoon): motion fingerprint + similarity (`src/similarity`, tested on the
  lab reels: upright flows 0.61, lunging drills 0.65, unrelated ≈ 0.4), advisory guidance strips (wizard,
  saved workout, Today), picker note "≈ moves like X", card "Moves like" list, Dev ▸ "Alike drills
  (calibrate)". **Open: owner answers Alike / Different on the pairs and reports the suggested line; then set
  ALIKE_THRESHOLD (now 0.8).** Generator clash rule (step 5) not wired yet.
- **Release APK** built: `~/Desktop/MoveLab-android/MoveLab-0.0.1.apk` (57 MB, arm64, signed with the debug
  key, standalone). **Installed and launched on an Android phone (owner's wife's) the same evening — "looks really
  good on first glance".** Still to check there: library import, player with sound/haptics, GIF share, 60 fps.
- Design pass v2 parked by the owner ("cool enough for the MVP").
- Evening: Release iOS build on the owner's phone (standalone, signature to 2026-11-08); generator avoids
  look-alikes (Phase 12 step 5); calibration screen shows looping pairs; owner answered 60 pairs — the first
  score separates them poorly (AUC to be measured), so `scripts/fit-alike.ts` fits weights + a DTW sequence
  distance from the verdict file (which now carries the skeletons). Export/verdict share hardened (Documents,
  Files-app access). **Phase 13 capture quality** opened (plan) — step 1 shipped: raw pose captures kept in Documents/captures,
  shared from the Dev tab.
- Late evening, capture: owner records until the reel starts over, so the repeated beginning merged with the
  last drill. Fixed: loop tracker per <video> element, auto-stop needs 80 % of the reel recorded, the player
  timeline travels with the raw capture, and Review cuts the recording at the loop point. Owner: "this is much
  better".
- Night: first owner capture fixture (reel DfGIOMWuPrs). Found: the poster frame before playback was processed
  as a drill ("Core 1" was a still image) and the reel's last drill merged with the repeated beginning → Review
  now keeps only the playback window from the player timeline. The reel's two drills join at an edited
  transition that pose statistics cannot separate from fast motion (soft-cut rule tried and dropped: it split
  the staff flow) → next: visual scene cuts on the native side feeding `segment({ cutTimes })`.
- Calibration result (60 verdicts, 19 alike): the motion features reach AUC 0.71 (0.75 with DTW); pattern
  tags carry no signal; "alike" answers cluster on short (3–5 s) clips with unknown joints → the
  comparison is limited by capture quality. Shipped the fitted weights with a strict line (0 false alarms,
  near-duplicates only). Revisit once Phase 13 improves the skeletons.
- Tests: 98 green (`npm test`), `npm run typecheck` clean.

**Verified on the owner's iPhone**: viewer swipe, player layout, export library, section bank save (after
the keyboard fix), rests.

**Owner's notes from the session (to do / to discuss)**
1. **Workout builder wizard from the Library** — ✅ shipped (see above). Owner feedback so far: cards must
   keep looping in select mode (fixed), picked drills must land in the wizard (fixed), swipe down cancels
   the selection (added).
2. **Drag-to-reorder drills** in saved workouts, the wizard and the Library select mode — ✅ shipped.
3. **Bold design pass v2** — display typeface (Barlow Condensed or owner's pick), signature stage (paper
   gradient, pattern rim light, vignette), player ring timer + rest wash, Today as a session hero. Owner:
   "it's cool but not a big difference, can we do more?" → yes, after 1–2.
4. **Balanced workouts + standards for workouts** — owner wants to discuss (remind him). Not designed yet.
5. **Android device pass** — needs the APK (building) and an Android phone (owner's wife's; USB debugging,
   or sideload the release APK + import the library JSON).
6. Section breaks: "fine, discuss later".

## 2026-10-30 (Thursday) — plausibility + workout editing
- Phase 2.5 steps 1–6 (eval harness, contacts, depth-aware floor + root pinning, 3D bone rejection, depth
  order from world z). `docs/phase2.5-results.md`, `docs/phase2.5-handoff.md`.
- Workout preview screen (see / change / remove drills, dosage, breaks, start); swap the current drill from
  the player; per-section skip / rounds ± / add a drill; section jumps in the player; thumbnail clip cache;
  capture auto-stop refinements.

## 2026-10-28 (Tuesday) — Phases 0–7 on the device
- Phase 0 GO; Phases 1–7 built and run on the iPhone 17 Pro Max: pure-TS pipeline (exact match to the
  Python prototype), Skia renderer at ~120 fps, local SQLite, capture via Instagram share → in-app WebView
  → ReplayKit → MediaPipe, frameworks + seeded generator, player, goals as drill ladders, feedback → dosage.
- Branding (icon + splash drawn from a real pose), release build procedure, swipe gestures without
  gesture-handler (it does not link against the prebuilt RN core).

## Earlier
- 2026-10-27: toolchain set up (Node 24, Xcode 27.1, Personal Team signing); product spec, architecture,
  plan, pose-lab findings written; Python prototype in `reference/` is the behavioural spec.
