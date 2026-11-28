import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Colors, Spacing } from '@/constants/theme';
import { canonicalAccountabilitySupportPayload } from '@/lib/canonical';
import { postSigned } from '@/lib/signing';
import { ensureSession, errorCode, get, hasSession } from '@/services/api';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useLanguagePreference } from '@/hooks/language-preference';
import { serverMessage, t, tf } from '@/lib/i18n';

interface CampaignDetail {
  id: string;
  target_type: string;
  reform_title: string | null;
  description: string;
  disclosure_text: string;
  support_count: number;
  status: string;
  external_petition_status: string;
  date: string;
  mechanism_type: string;
  is_binding: boolean;
  legal_citation: string;
  signature_requirement_note: string | null;
  pathway_description: string;
  politician_name: string | null;
  politician_id: string | null;
  supported: boolean;
  // 'pending' = waiting for review, visible to its author only (audit C1).
  moderation_status?: string;
  citations: { publisher: string | null; title: string | null; url?: string | null }[];
}

export default function CampaignScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const scheme = useColorScheme();
  const colors = Colors[scheme === 'dark' ? 'dark' : 'light'];
  const { lang } = useLanguagePreference();
  const d = t(lang);
  const MECH_LABEL: Record<string, string> = {
    charter_amendment_petition: d.mech_charter,
    recall_petition: d.mech_recall,
    next_election_defeat: d.mech_defeat,
    no_removal_mechanism_exists: d.mech_none,
  };
  const EXT_STATUS_LABEL: Record<string, string> = {
    not_started: d.ext_status_not_started,
    gathering_signatures: d.ext_status_gathering,
    submitted: d.ext_status_submitted,
    certified: d.ext_status_certified,
    not_applicable: d.ext_status_na,
  };
  const [c, setC] = useState<CampaignDetail | null>(null);
  const [tier, setTier] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      if (!(await hasSession())) await ensureSession();
      const [res, who] = await Promise.all([
        get<CampaignDetail>(`/api/accountability/${encodeURIComponent(String(id))}`),
        get<{ tier: string }>('/api/whoami'),
      ]);
      setC(res);
      setTier(who.tier);
    } catch (e) {
      console.error('Campaign load failed:', e);
      setError(d.campaign_load_error);
    }
  }, [id, d.campaign_load_error]);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      (async () => {
        if (!cancelled) await load();
      })();
      return () => {
        cancelled = true;
      };
    }, [load]),
  );

  async function support() {
    if (!c) return;
    setBusy(true);
    try {
      const campaignId = c.id;
      setActionError(null);
      await postSigned(`/api/accountability/${encodeURIComponent(String(campaignId))}/support`, (userId) =>
        canonicalAccountabilitySupportPayload({ userId, campaignId }),
      );
      await load();
    } catch (e) {
      console.error('Support failed:', e);
      // Audit 2026-11-28 (mobile H2/M3): a refusal ("not eligible", a
      // rejected signature, a rate limit) used to be completely silent.
      const code = errorCode(e);
      if (code === 'verify') router.push('/verify');
      else setActionError(serverMessage(code, d));
    } finally {
      setBusy(false);
    }
  }

  const verified = tier !== null && tier !== 'unverified';

  if (!c && !error) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
        <ActivityIndicator style={styles.spinner} />
      </SafeAreaView>
    );
  }

  if (error || !c) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
        <ThemedText type="small" style={styles.centerPad}>
          {error}
        </ThemedText>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <ThemedText type="subtitle">{c.target_type === 'politician' ? c.politician_name : c.reform_title}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {MECH_LABEL[c.mechanism_type] ?? c.mechanism_type}
        </ThemedText>

        <View style={[styles.disclosure, { borderColor: colors.textSecondary }]}>
          {/* The stored disclosure is generated in English and shown verbatim
              (7.4). In Spanish the app adds its own translated statement of
              the same point above it, so the notice is never English-only. */}
          {lang === 'es' && <ThemedText type="smallBold">{d.campaign_disclosure_lead}</ThemedText>}
          <ThemedText type="small">{c.disclosure_text}</ThemedText>
        </View>

        {c.moderation_status === 'pending' && (
          <ThemedText type="smallBold" accessibilityRole="alert">
            {d.camp_pending_review}
          </ThemedText>
        )}
        <ThemedText type="small">{c.description}</ThemedText>
        {c.citations.length > 0 && (
          <View style={styles.pickerRow}>
            {c.citations.map((cite, i) => (
              <View key={i} style={[styles.chip, { borderColor: colors.evidence }]}>
                <ThemedText type="small" style={{ color: colors.evidence }}>
                  ▣ {cite.publisher} · {cite.title}
                </ThemedText>
              </View>
            ))}
          </View>
        )}

        <View style={[styles.card, { backgroundColor: colors.backgroundElement }]}>
          <View style={styles.rowBetween}>
            <View style={[styles.chip, { borderColor: c.is_binding ? colors.evidence : colors.textSecondary }]}>
              <ThemedText type="small">{c.is_binding ? d.binding_chip : d.organizing_chip}</ThemedText>
            </View>
            <ThemedText type="small" themeColor="textSecondary">
              ▣ {c.legal_citation}
            </ThemedText>
          </View>
          <ThemedText type="small">{c.pathway_description}</ThemedText>
          {c.signature_requirement_note && (
            <ThemedText type="small" themeColor="textSecondary">
              {tf(d.signature_requirement_note, { note: c.signature_requirement_note })}
            </ThemedText>
          )}
        </View>

        <View style={[styles.card, { backgroundColor: colors.backgroundElement }]}>
          <ThemedText type="small" themeColor="textSecondary">
            {tf(d.supporters_count, { n: c.support_count, date: c.date })}
          </ThemedText>
          {c.mechanism_type === 'charter_amendment_petition' && (
            <ThemedText type="small" themeColor="textSecondary">
              {tf(d.petition_status_note, { status: EXT_STATUS_LABEL[c.external_petition_status] ?? c.external_petition_status })}
            </ThemedText>
          )}
          {c.supported ? (
            <ThemedText type="small">{d.already_supported}</ThemedText>
          ) : verified && c.status === 'gathering_support' && c.moderation_status !== 'pending' ? (
            <Pressable disabled={busy} onPress={support} style={[styles.actionBtn, { backgroundColor: colors.evidence }]}>
              <ThemedText type="smallBold">{d.support_campaign_btn}</ThemedText>
            </Pressable>
          ) : !verified ? (
            <Pressable onPress={() => router.push('/verify')} style={[styles.actionBtn, { backgroundColor: colors.evidence }]}>
              <ThemedText type="smallBold">{d.verify_to_support}</ThemedText>
            </Pressable>
          ) : null}
          {actionError && (
            <ThemedText type="small" accessibilityRole="alert">
              {actionError}
            </ThemedText>
          )}
          <ThemedText type="small" themeColor="textSecondary">
            {d.support_attrib_note}
          </ThemedText>
        </View>

        {c.politician_id && (
          <Pressable onPress={() => router.push({ pathname: '/candidates/[id]', params: { id: c.politician_id! } })}>
            <ThemedText type="linkPrimary">→ {c.politician_name}</ThemedText>
          </Pressable>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  content: { padding: Spacing.four, gap: Spacing.three },
  spinner: { marginTop: Spacing.five },
  centerPad: { padding: Spacing.four },
  disclosure: { borderWidth: 1, borderRadius: Spacing.two, padding: Spacing.two },
  card: { borderRadius: Spacing.two, padding: Spacing.three, gap: Spacing.two },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two, flexWrap: 'wrap' },
  chip: { borderWidth: 1, borderRadius: Spacing.four, paddingVertical: Spacing.half, paddingHorizontal: Spacing.two },
  actionBtn: { borderRadius: Spacing.two, padding: Spacing.three, alignItems: 'center' },
  pickerRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});
