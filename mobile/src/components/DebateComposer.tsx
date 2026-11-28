import { useEvent } from 'expo';
import { AudioModule, RecordingPresets, useAudioPlayer, useAudioPlayerStatus, useAudioRecorder } from 'expo-audio';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Colors, Spacing } from '@/constants/theme';
import { canonicalArgumentPayload } from '@/lib/canonical';
import { postSigned } from '@/lib/signing';
import { errorCode, uploadMedia } from '@/services/api';

import { ThemedText } from './themed-text';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useLanguagePreference } from '@/hooks/language-preference';
import { serverMessage, t, tf, type Dict } from '@/lib/i18n';

type Side = 'for' | 'against' | 'neutral_info';
type Format = 'text' | 'audio' | 'video';

// Mirrors web's own MAX_MEDIA_SECONDS (DebateComposer.tsx) / media.ts's
// authoritative MAX_DURATION_SECONDS -- this is only the fast client-side
// check (video's is enforced by the OS camera UI itself via
// videoMaxDuration; audio's own recording auto-stops at this mark; a
// library-picked video needs its own check since videoMaxDuration only
// bounds live capture, not an existing file), the server re-checks the
// real uploaded bytes regardless.
const MAX_MEDIA_SECONDS = 180;

const MEDIA_ERROR_KEY: Record<string, keyof Dict> = {
  too_long: 'err_too_long',
  too_large: 'err_too_large',
  invalid: 'err_media_invalid',
  processing_failed: 'err_processing_failed',
  rate_limited: 'err_rate_limited',
};

interface PickedMedia {
  uri: string;
  name: string;
  mimeType: string;
  durationSeconds: number | null;
}

/* Audio/video debate arguments (2026-08-24) -- closing a real web/mobile
   parity gap (web already supported both via a plain
   <input type="file" accept="video/*|audio/*" capture>). Video uses
   expo-image-picker's native camera/library launcher (same idea as web's
   OS file picker -- no custom recording UI to build or maintain); audio
   has no such native-picker shortcut, so it gets a small custom
   record/stop control built on expo-audio.

   Media posts skip the non-repudiation signing text arguments get, same
   as web -- see debates.ts's own comment on that "first pass" scoping
   decision; not revisited here. */
export function DebateComposer({ threadId, onPosted }: { threadId: string; onPosted: () => void }) {
  const router = useRouter();
  const scheme = useColorScheme();
  const colors = Colors[scheme === 'dark' ? 'dark' : 'light'];
  const { lang } = useLanguagePreference();
  const d = t(lang);
  const SIDE_OPTIONS: { value: Side; label: string }[] = [
    { value: 'for', label: d.side_option_for },
    { value: 'against', label: d.side_option_against },
    { value: 'neutral_info', label: d.side_option_neutral },
  ];
  const FORMAT_OPTIONS: { value: Format; label: string }[] = [
    { value: 'text', label: d.comp_format_text },
    { value: 'audio', label: d.comp_format_audio },
    { value: 'video', label: d.comp_format_video },
  ];
  const [side, setSide] = useState<Side>('for');
  const [format, setFormat] = useState<Format>('text');
  const [body, setBody] = useState('');
  const [cite, setCite] = useState('');
  const [needCite, setNeedCite] = useState(false);
  const [claim, setClaim] = useState<string | null>(null);
  const [posted, setPosted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [media, setMedia] = useState<PickedMedia | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [postError, setPostError] = useState<string | null>(null);

  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const elapsedTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordingStartedAt = useRef(0);
  const recordingRef = useRef(false); // mirrors `recording` for the unmount cleanup below, which can't read state
  useEffect(() => {
    recordingRef.current = recording;
  }, [recording]);

  useEffect(() => {
    return () => {
      if (elapsedTimer.current) clearInterval(elapsedTimer.current);
      // Stop a still-running recording on unmount (e.g. the user backs out
      // of this screen mid-recording) -- otherwise the native recording
      // session is never released: no more state updates to react to, but
      // the mic stays open and the next recording attempt anywhere in the
      // app can fail or behave oddly.
      if (recordingRef.current) void recorder.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- recorder is
    // stable for the component's lifetime (useAudioRecorder's own
    // contract); only want this to run once, on unmount.
  }, []);

  // Preview playback (2026-08-24, owner feedback: no way to review a
  // recording before posting it). Separate player instances from the
  // recorder above -- expo-audio's recording and playback objects are
  // different concerns, and video needs its own player entirely
  // (expo-video, not expo-audio). Both hooks are called unconditionally
  // (Rules of Hooks) with a null source when not applicable -- both
  // packages document null as a safe, explicit "no source loaded" value,
  // not something to work around.
  const videoPreviewPlayer = useVideoPlayer(format === 'video' && media ? media.uri : null);
  const { isPlaying: videoPreviewPlaying } = useEvent(videoPreviewPlayer, 'playingChange', {
    isPlaying: videoPreviewPlayer.playing,
  });
  const audioPreviewPlayer = useAudioPlayer(format === 'audio' && media ? media.uri : null);
  const audioPreviewStatus = useAudioPlayerStatus(audioPreviewPlayer);

  function selectFormat(v: Format) {
    // Discard, don't keep: stopRecording() (used by the Stop button) also
    // sets `media` from the just-finished recording, which would race the
    // setMedia(null) below and silently leave an audio file attached to a
    // composer the user just switched to 'video' (or 'text') on -- this
    // stops the native recorder without capturing anything into state.
    if (recording) {
      if (elapsedTimer.current) {
        clearInterval(elapsedTimer.current);
        elapsedTimer.current = null;
      }
      setRecording(false);
      void recorder.stop();
    }
    setFormat(v);
    setMedia(null);
    setMediaError(null);
  }

  function clearMedia() {
    setMedia(null);
    setMediaError(null);
  }

  async function startRecording() {
    setMediaError(null);
    const status = await AudioModule.requestRecordingPermissionsAsync();
    // Only the FIRST denial shows the OS's own rationale dialog -- once a
    // user has denied it before (or picked "don't ask again" on Android),
    // requesting again just silently returns granted: false with no
    // dialog at all. Without this, that second tap would look like a
    // dead/broken button.
    if (!status.granted) {
      setMediaError(d.err_permission_denied);
      return;
    }
    await recorder.prepareToRecordAsync();
    recorder.record();
    setRecording(true);
    setElapsed(0);
    // Wall-clock-based, not an incrementing counter -- immune to
    // setInterval drift, and keeps the max-duration side effect
    // (stopRecording) out of the setElapsed updater below. A React state
    // updater function is meant to be pure; calling an async,
    // side-effecting function from inside one is fragile (StrictMode's
    // double-invoke behavior would call it twice) even though nothing
    // here currently exercises that.
    recordingStartedAt.current = Date.now();
    elapsedTimer.current = setInterval(() => {
      const secs = Math.floor((Date.now() - recordingStartedAt.current) / 1000);
      setElapsed(secs);
      if (secs >= MAX_MEDIA_SECONDS) stopRecording();
    }, 1000);
  }

  async function stopRecording() {
    if (elapsedTimer.current) {
      clearInterval(elapsedTimer.current);
      elapsedTimer.current = null;
    }
    setRecording(false);
    // Computed from the ref, not the `elapsed` state -- stopRecording's own
    // closure over `elapsed` can be stale when it's invoked from inside
    // the setInterval callback above (that callback was created once,
    // back when recording started, and keeps referencing whichever
    // `stopRecording` was in scope then); the ref is always current
    // regardless of which render defined the closure that's calling this.
    const durationSeconds = Math.round((Date.now() - recordingStartedAt.current) / 1000);
    await recorder.stop();
    if (recorder.uri) {
      setMedia({ uri: recorder.uri, name: 'argument.m4a', mimeType: 'audio/m4a', durationSeconds });
    } else {
      setMediaError(d.err_media_invalid);
    }
  }

  function handlePickedVideo(result: ImagePicker.ImagePickerResult) {
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    // videoMaxDuration bounds live camera capture but not an existing file
    // chosen from the library -- same soft client check web's own
    // pickMediaFile does via <video>.loadedmetadata, just reading the
    // metadata expo-image-picker already returned instead of probing it
    // separately.
    const durationSeconds = asset.duration ? asset.duration / 1000 : null;
    if (durationSeconds !== null && durationSeconds > MAX_MEDIA_SECONDS) {
      setMediaError(d.err_too_long);
      return;
    }
    setMedia({
      uri: asset.uri,
      name: asset.fileName ?? 'argument.mp4',
      mimeType: asset.mimeType ?? 'video/mp4',
      durationSeconds,
    });
  }

  async function recordVideo() {
    setMediaError(null);
    const status = await ImagePicker.requestCameraPermissionsAsync();
    // Same "silent no-op on a repeat denial" concern as startRecording
    // above -- without this, a second tap after denying once looks dead.
    if (!status.granted) {
      setMediaError(d.err_permission_denied);
      return;
    }
    const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['videos'], videoMaxDuration: MAX_MEDIA_SECONDS });
    handlePickedVideo(result);
  }

  async function chooseVideo() {
    setMediaError(null);
    const status = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!status.granted) {
      setMediaError(d.err_permission_denied);
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['videos'] });
    handlePickedVideo(result);
  }

  async function submit(claimResponse?: 'marked_as_opinion' | 'dismissed') {
    setBusy(true);

    if (format !== 'text') {
      if (!media) {
        setBusy(false);
        return;
      }
      setMediaError(null);
      try {
        // Not fetch()/FormData -- see uploadMedia's own header comment for
        // why (a real on-device crash, "Unsupported FormDataPart
        // implementation", traced to metro.config.js's enablePackageExports
        // side-swapping the global fetch to expo/fetch, which doesn't
        // support RN's file-part shape at all).
        await uploadMedia(
          `/api/debates/${encodeURIComponent(String(threadId))}/argue`,
          media.uri,
          { side, format },
          { fieldName: 'media', mimeType: media.mimeType },
        );
        setPosted(true);
        clearMedia();
        onPosted();
      } catch (e) {
        console.error('Media argument post failed:', e);
        const code = errorCode(e);
        if (code === 'pay') router.push('/verify-payment');
        else if (code === 'verify') router.push('/verify');
        else setMediaError(d[MEDIA_ERROR_KEY[code ?? ''] ?? 'err_processing_failed']);
      } finally {
        setBusy(false);
      }
      return;
    }

    setPostError(null);
    try {
      // postSigned repairs a rejected signature (re-register, retry, then
      // unsigned) instead of reporting success for something the server
      // threw away (audit 2026-11-28, mobile H2).
      const res = await postSigned<{ prompted?: boolean; claim?: string }>(
        `/api/debates/${encodeURIComponent(String(threadId))}/argue`,
        (userId) => canonicalArgumentPayload({ threadId, userId, side, body, citationUrl: cite || undefined }),
        { side, body, citationUrl: cite || undefined, claimResponse },
      );
      if (res.prompted && res.claim) {
        setClaim(res.claim);
        return;
      }
      setPosted(true);
      setClaim(null);
      setBody('');
      setCite('');
      setNeedCite(false);
      onPosted();
    } catch (e) {
      console.error('Argument post failed:', e);
      // Defense in depth: the parent only renders this composer once
      // payment_verified is already true, but tier can lapse mid-session
      // (e.g. a refund) between that check and this submit.
      const code = errorCode(e);
      if (code === 'pay') router.push('/verify-payment');
      else if (code === 'verify') router.push('/verify');
      // Anything else used to show nothing at all, and the text the person
      // had written looked as if it had vanished into a broken button. The
      // text is KEPT (body is not cleared on failure) and the reason shown.
      else setPostError(serverMessage(code, d));
    } finally {
      setBusy(false);
    }
  }

  if (posted) {
    return (
      <View style={[styles.card, { backgroundColor: colors.backgroundElement }]}>
        <ThemedText type="small">{d.pending_moderation_full}</ThemedText>
        <Pressable onPress={() => setPosted(false)}>
          <ThemedText type="linkPrimary">{d.post_another_argument}</ThemedText>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={[styles.card, { backgroundColor: colors.backgroundElement }]}>
      <ThemedText type="smallBold">{d.add_your_argument}</ThemedText>
      <View style={styles.sideRow}>
        {SIDE_OPTIONS.map((o) => (
          <Pressable
            key={o.value}
            onPress={() => setSide(o.value)}
            style={[
              styles.sideBtn,
              {
                borderColor: side === o.value ? colors.evidence : colors.textSecondary,
                backgroundColor: side === o.value ? colors.backgroundSelected : 'transparent',
              },
            ]}
          >
            <ThemedText type="small">{o.label}</ThemedText>
          </Pressable>
        ))}
      </View>
      <View style={styles.sideRow}>
        {FORMAT_OPTIONS.map((o) => (
          <Pressable
            key={o.value}
            onPress={() => selectFormat(o.value)}
            style={[
              styles.sideBtn,
              {
                borderColor: format === o.value ? colors.evidence : colors.textSecondary,
                backgroundColor: format === o.value ? colors.backgroundSelected : 'transparent',
              },
            ]}
          >
            <ThemedText type="small">{o.label}</ThemedText>
          </Pressable>
        ))}
      </View>

      {format === 'text' && (
        <>
          <TextInput
            value={body}
            onChangeText={setBody}
            placeholder={d.argument_placeholder}
            placeholderTextColor={colors.textSecondary}
            multiline
            numberOfLines={4}
            // The server stores at most 4,000 characters, and a signature is
            // made over exactly what is stored -- a longer text used to be
            // signed in full, cut on the server, and rejected (audit H2).
            maxLength={4000}
            style={[styles.input, styles.textArea, { borderColor: colors.textSecondary, color: colors.text }]}
          />
          {postError && (
            <ThemedText type="small" accessibilityRole="alert">
              {postError}
            </ThemedText>
          )}
          {(needCite || cite) && (
            <TextInput
              value={cite}
              onChangeText={setCite}
              placeholder={d.source_url_placeholder}
              placeholderTextColor={colors.textSecondary}
              autoCapitalize="none"
              keyboardType="url"
              style={[styles.input, { borderColor: colors.textSecondary, color: colors.text }]}
            />
          )}
        </>
      )}

      {format === 'audio' && (
        <View style={styles.mediaBox}>
          {!media && !recording && (
            // Neutral border, not colors.evidence -- that color is reserved
            // for an actually-selected/active state elsewhere in this same
            // composer (the side/format toggles above, and the recording-
            // in-progress fill below). This is just an idle action button,
            // not a member of a toggle group.
            <Pressable
              onPress={startRecording}
              style={[styles.mediaBtn, { borderColor: colors.textSecondary }]}
            >
              <ThemedText type="small">{d.record_btn}</ThemedText>
            </Pressable>
          )}
          {recording && (
            <Pressable
              onPress={stopRecording}
              style={[styles.mediaBtn, { borderColor: colors.evidence, backgroundColor: colors.backgroundSelected }]}
            >
              <ThemedText type="small">
                {tf(d.recording_label, { elapsed: `${elapsed}s` })} — {d.stop_recording_btn}
              </ThemedText>
            </Pressable>
          )}
          {media && !recording && (
            <View style={styles.sideRow}>
              {/* Preview playback (2026-08-24, owner feedback) -- lets you
                  actually hear what you recorded before posting it. */}
              <Pressable
                onPress={() => (audioPreviewStatus.playing ? audioPreviewPlayer.pause() : audioPreviewPlayer.play())}
              >
                <ThemedText type="linkPrimary">{audioPreviewStatus.playing ? d.pause_btn : d.play_btn}</ThemedText>
              </Pressable>
              <ThemedText type="small">{tf(d.media_ready, { duration: Math.round(media.durationSeconds ?? 0) })}</ThemedText>
              <Pressable onPress={() => { clearMedia(); startRecording(); }}>
                <ThemedText type="linkPrimary">{d.re_record_btn}</ThemedText>
              </Pressable>
            </View>
          )}
        </View>
      )}

      {format === 'video' && (
        <View style={styles.mediaBox}>
          {!media && (
            <View style={styles.sideRow}>
              {/* Neutral borders here too, same reasoning as audio's Record
                  button above -- these are two independent one-tap actions
                  (each launches its own native picker/camera and returns
                  a result or a cancellation), not a persistent toggle
                  pair, so neither should look "selected" while idle. */}
              <Pressable onPress={recordVideo} style={[styles.mediaBtn, { borderColor: colors.textSecondary }]}>
                <ThemedText type="small">{d.record_video_btn}</ThemedText>
              </Pressable>
              <Pressable onPress={chooseVideo} style={[styles.mediaBtn, { borderColor: colors.textSecondary }]}>
                <ThemedText type="small">{d.choose_video_btn}</ThemedText>
              </Pressable>
            </View>
          )}
          {media && (
            <View style={styles.mediaBox}>
              {/* Preview playback (2026-08-24, owner feedback: no way to
                  review a video before posting it). */}
              <VideoView player={videoPreviewPlayer} style={styles.videoPreview} contentFit="contain" />
              <View style={styles.sideRow}>
                <Pressable
                  onPress={() => (videoPreviewPlaying ? videoPreviewPlayer.pause() : videoPreviewPlayer.play())}
                >
                  <ThemedText type="linkPrimary">{videoPreviewPlaying ? d.pause_btn : d.play_btn}</ThemedText>
                </Pressable>
                <ThemedText type="small">{tf(d.media_ready, { duration: Math.round(media.durationSeconds ?? 0) })}</ThemedText>
                <Pressable onPress={clearMedia}>
                  <ThemedText type="linkPrimary">{d.change_media_btn}</ThemedText>
                </Pressable>
              </View>
            </View>
          )}
        </View>
      )}
      {format !== 'text' && (
        <ThemedText type="small" themeColor="textSecondary">
          {d.comp_media_hint}
        </ThemedText>
      )}
      {mediaError && (
        <ThemedText type="small" style={styles.error}>
          {mediaError}
        </ThemedText>
      )}

      {claim && (
        <View style={[styles.claimBox, { borderColor: colors.textSecondary }]}>
          <ThemedText type="small">{tf(d.claim_prompt, { claim })}</ThemedText>
          <View style={styles.claimActions}>
            <Pressable
              disabled={busy}
              onPress={() => {
                setNeedCite(true);
                setClaim(null);
              }}
            >
              <ThemedText type="linkPrimary">{d.add_source}</ThemedText>
            </Pressable>
            <Pressable disabled={busy} onPress={() => submit('marked_as_opinion')}>
              <ThemedText type="linkPrimary">{d.mark_as_opinion}</ThemedText>
            </Pressable>
            <Pressable disabled={busy} onPress={() => submit('dismissed')}>
              <ThemedText type="linkPrimary">{d.dismiss}</ThemedText>
            </Pressable>
          </View>
        </View>
      )}
      {!claim && (
        <Pressable
          disabled={busy || (format === 'text' ? body.trim().length < 10 : !media)}
          onPress={() => submit()}
          style={[
            styles.submitBtn,
            {
              backgroundColor:
                busy || (format === 'text' ? body.trim().length < 10 : !media) ? colors.background : colors.evidence,
            },
          ]}
        >
          <ThemedText type="smallBold">{busy && format !== 'text' ? d.comp_uploading : d.post_argument}</ThemedText>
        </Pressable>
      )}
      <ThemedText type="small" themeColor="textSecondary">
        {d.composer_attrib_note}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: Spacing.two, padding: Spacing.three, gap: Spacing.two },
  sideRow: { flexDirection: 'row', gap: Spacing.two, alignItems: 'center', flexWrap: 'wrap' },
  sideBtn: { flex: 1, borderWidth: 1, borderRadius: Spacing.two, padding: Spacing.two, alignItems: 'center' },
  input: { borderWidth: 1, borderRadius: Spacing.two, padding: Spacing.two, fontSize: 15 },
  textArea: { minHeight: 90, textAlignVertical: 'top' },
  mediaBox: { gap: Spacing.two },
  mediaBtn: { flex: 1, borderWidth: 1, borderRadius: Spacing.two, padding: Spacing.two, alignItems: 'center' },
  videoPreview: { width: '100%', height: 200, borderRadius: Spacing.two, backgroundColor: '#000' },
  claimBox: { borderWidth: 1, borderRadius: Spacing.two, padding: Spacing.two, gap: Spacing.two },
  claimActions: { flexDirection: 'row', gap: Spacing.three, flexWrap: 'wrap' },
  submitBtn: { borderRadius: Spacing.two, padding: Spacing.three, alignItems: 'center' },
  error: { color: '#C0392B' },
});
