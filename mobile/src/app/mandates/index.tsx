import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AdvisoryDisclosure } from '@/components/AdvisoryDisclosure';
import { CommunitySwitch } from '@/components/CommunitySwitch';
import { ThemedText } from '@/components/themed-text';
import { Colors, Spacing } from '@/constants/theme';
import { ensureSession, get, hasSession } from '@/services/api';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useLanguagePreference } from '@/hooks/language-preference';
import { useRetryOnForeground } from '@/hooks/use-retry-on-foreground';
import { t, tf } from '@/lib/i18n';

interface Referendum {
  id: string;
  question_text: string;
  status: string;
  opens: string;
  closes: string;
  proposal_title: string;
  topic: string;
  ballots: number;
  voted: boolean;
  certified: boolean;
}

interface Mandate {
  id: string;
  mandate_summary: string;
  turnout_count: number;
  margin_pct: number;
  turnout_pct: number | null;
  threshold_pct: number;
  overlay_status: string;
  office: string | null;
  question_text: string;
  commits: number;
  declines: number;
  no_responses: number;
}

export default function MandatesScreen() {
  const router = useRouter();
  const scheme = useColorScheme();
  const colors = Colors[scheme === 'dark' ? 'dark' : 'light'];
  const { lang } = useLanguagePreference();
  const d = t(lang);
  const [referenda, setReferenda] = useState<Referendum[] | null>(null);
  const [mandates, setMandates] = useState<Mandate[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Ref-based generation guard rather than a plain closure `cancelled`
  // boolean: loadMandates is now also called directly by the "Try again"
  // button below, not just once per focus, so a stale in-flight call needs
  // to know it's been superseded even while the screen stays focused (a
  // closure boolean only ever flips on blur/unmount) -- same fix already
  // applied to the Matches screen for the same reason.
  const loadGeneration = useRef(0);
  const loadMandates = useCallback(() => {
    const gen = ++loadGeneration.current;
    setError(null);
    (async () => {
      try {
        if (!(await hasSession())) await ensureSession();
        const res = await get<{ referenda: Referendum[]; mandates: Mandate[] }>('/api/mandates');
        if (loadGeneration.current !== gen) return;
        setReferenda(res.referenda);
        setMandates(res.mandates);
      } catch (e) {
        if (loadGeneration.current !== gen) return;
        console.error('Mandates load failed:', e);
        setError(d.mandates_load_error);
      }
    })();
  }, [d.mandates_load_error]);

  useFocusEffect(useCallback(() => { loadMandates(); }, [loadMandates]));
  useRetryOnForeground(error === d.mandates_load_error, loadMandates);

  const open = referenda?.filter((r) => r.status === 'open') ?? [];
  const scheduled = referenda?.filter((r) => r.status === 'scheduled') ?? [];
  const awaiting = referenda?.filter((r) => r.status === 'closed' && !r.certified) ?? [];
  const published = mandates?.filter((m) => m.overlay_status !== 'below_threshold_unpublished') ?? [];
  const below = mandates?.filter((m) => m.overlay_status === 'below_threshold_unpublished') ?? [];

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]} edges={['bottom', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.content}>
        <CommunitySwitch active="mandates" />
        <ThemedText type="title" style={styles.title}>
          {d.mandates_title}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {d.mandates_sub}
        </ThemedText>
        <AdvisoryDisclosure />

        {!referenda && !error && <ActivityIndicator style={styles.spinner} />}
        {error && (
          <View style={styles.rowWrap}>
            <ThemedText type="small">{error}</ThemedText>
            <Pressable onPress={loadMandates}>
              <ThemedText type="small" style={{ color: colors.evidence }}>
                {d.try_again}
              </ThemedText>
            </Pressable>
          </View>
        )}

        {open.length > 0 && (
          <View style={styles.group}>
            <ThemedText type="smallBold">{d.open_referenda_h}</ThemedText>
            {open.map((r) => (
              <Pressable
                key={r.id}
                onPress={() => router.push({ pathname: '/referenda/[id]', params: { id: r.id } })}
                style={[styles.card, { backgroundColor: colors.backgroundElement }]}
              >
                <ThemedText type="small">{r.question_text}</ThemedText>
                <View style={styles.metaRow}>
                  <ThemedText type="small" themeColor="textSecondary">
                    {r.topic} · {tf(d.ballots_closes, { n: r.ballots, date: r.closes })}
                  </ThemedText>
                  <View style={[styles.chip, { borderColor: r.voted ? colors.evidence : colors.textSecondary }]}>
                    <ThemedText type="small">{r.voted ? d.voted_chip : d.cast_ballot_chip}</ThemedText>
                  </View>
                </View>
              </Pressable>
            ))}
          </View>
        )}

        {scheduled.length > 0 && (
          <View style={styles.group}>
            <ThemedText type="smallBold">{d.scheduled_h}</ThemedText>
            {scheduled.map((r) => (
              <Pressable
                key={r.id}
                onPress={() => router.push({ pathname: '/referenda/[id]', params: { id: r.id } })}
                style={[styles.card, { backgroundColor: colors.backgroundElement }]}
              >
                <ThemedText type="small">{r.question_text}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {r.topic} · {tf(d.opens_prefix, { date: r.opens })}
                </ThemedText>
              </Pressable>
            ))}
          </View>
        )}

        {awaiting.length > 0 && (
          <View style={styles.group}>
            <ThemedText type="smallBold">{d.awaiting_certification_h}</ThemedText>
            {awaiting.map((r) => (
              <Pressable
                key={r.id}
                onPress={() => router.push({ pathname: '/referenda/[id]', params: { id: r.id } })}
                style={[styles.card, { backgroundColor: colors.backgroundElement }]}
              >
                <ThemedText type="small">{r.question_text}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {r.topic} · {tf(d.ballots_word, { n: r.ballots })}
                </ThemedText>
              </Pressable>
            ))}
          </View>
        )}

        <View style={styles.group}>
          <ThemedText type="smallBold">{d.published_mandates_h}</ThemedText>
          {published.length === 0 && (
            <ThemedText type="small" themeColor="textSecondary">
              {d.none_yet}
            </ThemedText>
          )}
          {published.map((m) => (
            <Pressable
              key={m.id}
              onPress={() => router.push({ pathname: '/mandates/[id]', params: { id: m.id } })}
              style={[styles.card, { backgroundColor: colors.backgroundElement }]}
            >
              <ThemedText type="small">{m.mandate_summary}</ThemedText>
              <View style={styles.metaRow}>
                <ThemedText type="small" themeColor="textSecondary">
                  {m.office ?? ''} · {tf(d.voters_count, { n: m.turnout_count.toLocaleString() })}
                  {tf(d.margin_suffix, { n: m.margin_pct })}
                </ThemedText>
                <View style={[styles.chip, { borderColor: colors.evidence }]}>
                  <ThemedText type="small" style={{ color: colors.evidence }}>
                    ✓{m.commits} ✗{m.declines} —{m.no_responses}
                  </ThemedText>
                </View>
              </View>
            </Pressable>
          ))}
        </View>

        <Pressable onPress={() => router.push('/accountability/list')}>
          <ThemedText type="linkPrimary">{d.accountability_link}</ThemedText>
        </Pressable>

        {below.length > 0 && (
          <View style={styles.group}>
            <ThemedText type="smallBold">{d.below_threshold_h}</ThemedText>
            {below.map((m) => (
              <View key={m.id} style={[styles.card, { backgroundColor: colors.backgroundElement }]}>
                <ThemedText type="small">{m.question_text}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {tf(d.below_threshold_note, { turnout: m.turnout_pct ?? 0, threshold: m.threshold_pct })}
                </ThemedText>
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  content: { padding: Spacing.four, gap: Spacing.three },
  title: { marginBottom: Spacing.two },
  spinner: { marginTop: Spacing.five },
  rowWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, alignItems: 'center' },
  group: { gap: Spacing.two },
  card: { borderRadius: Spacing.two, padding: Spacing.three, gap: Spacing.one },
  metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two, flexWrap: 'wrap' },
  chip: { borderWidth: 1, borderRadius: Spacing.four, paddingVertical: Spacing.half, paddingHorizontal: Spacing.two },
});
