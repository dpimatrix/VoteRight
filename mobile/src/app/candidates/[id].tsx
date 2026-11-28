import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ExternalLink } from '@/components/external-link';
import { PolAvatar } from '@/components/pol-avatar';
import { ThemedText } from '@/components/themed-text';
import { Colors, Spacing } from '@/constants/theme';
import { ensureSession, get, hasSession } from '@/services/api';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useLanguagePreference } from '@/hooks/language-preference';
import { t, tf } from '@/lib/i18n';

interface EvidenceItem {
  value: number;
  sourceType: string;
  date: string | null;
  statement: string;
  publisher: string | null;
  title: string | null;
  archived: boolean;
}

interface TopicRow {
  topicId: string;
  axisId: string;
  name: string;
  question: string;
  negativePole: string;
  positivePole: string;
  priority: { direction: 1 | -1; weight: number; statement: string } | null;
  agreement: number | null;
  conflict: boolean;
  evidence: EvidenceItem[];
}

interface Vote {
  bill_external_id: string;
  bill_title: string;
  vote: string;
  date: string;
  source_url: string;
}

interface PromiseEvent {
  status: string;
  note: string;
  date: string;
  publisher: string | null;
  archived: boolean;
}

interface PromiseRow {
  id: string;
  statement: string;
  current_status: string;
  topic: string;
  events: PromiseEvent[];
}

interface FlagRow {
  id: string;
  description: string;
  status: string;
  citations: { publisher: string; title: string; date: string | null }[];
  events: { status: string; note: string; date: string }[];
}

interface CommitmentRow {
  id: string;
  stance: string;
  statement: string | null;
  date: string;
  mandate_id: string;
  mandate_summary: string;
  turnout_count: number;
  margin_pct: number;
  office: string | null;
  publisher: string | null;
  cit_title: string | null;
  became_promise: boolean;
}

interface PathwayRow {
  id: string;
  mechanism_type: string;
  is_binding: boolean;
  legal_citation: string;
  signature_requirement_note: string | null;
  description: string;
}

interface CampaignRow {
  id: string;
  description: string;
  support_count: number;
  status: string;
  mechanism_type: string;
}

interface CandidateResponse {
  profile: {
    id: string;
    fullName: string;
    party: string | null;
    bio: string | null;
    photoUrl: string | null;
    currentOffice: string | null;
    expenditures: {
      committee: string;
      direction: string;
      amount_usd: string;
      expenditure_date: string;
      purpose: string | null;
      publisher: string;
    }[];
    endorsements: { organization: string; endorsed_at: string; publisher: string }[];
  };
  sample: boolean;
  topics: TopicRow[];
  votes: Vote[];
  votesDataThrough: string | null;
  promises: PromiseRow[];
  flags: FlagRow[];
  commitments: CommitmentRow[];
  pathways: PathwayRow[];
  holdsOffice: boolean;
  campaigns: CampaignRow[];
}

export default function CandidateScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const scheme = useColorScheme();
  const colors = Colors[scheme === 'dark' ? 'dark' : 'light'];
  const { lang } = useLanguagePreference();
  const d = t(lang);
  const AGREEMENT_LABEL: Record<string, string> = {
    '2': d.agree_strongly,
    '1': d.agree_yes,
    '0': d.agree_neutral,
    '-1': d.agree_no,
    '-2': d.agree_strongly_no,
  };
  const STANCE_LABEL: Record<string, string> = {
    commit: d.stance_committed,
    decline: d.stance_declined,
    no_response: d.stance_no_response,
  };
  /* Audit 2026-11-28 (mobile H4, M9). This screen showed the raw database
     enum for every label and dropped the sources and notes that make the page
     defensible: an integrity finding appeared as a bare sentence with no
     "Upheld" status, no review history and no statement of the process; a
     promise marked broken showed no source for that change; "No response"
     had no explanation; an accountability mechanism did not say whether it
     is binding. ARCHITECTURE 2.3 and 2.1 require all of these, and the web
     page already shows them. The API already returned every field. */
  const SRC_LABEL: Record<string, string> = {
    voting_record_inferred: d.cand_src_vote,
    questionnaire: d.cand_src_questionnaire,
    campaign_site: d.cand_src_site,
    debate_transcript: d.cand_src_debate,
    interview: d.cand_src_interview,
  };
  const VOTE_LABEL: Record<string, string> = {
    yea: d.cand_vote_yea,
    nay: d.cand_vote_nay,
    abstain: d.cand_vote_abstain,
    absent: d.cand_vote_absent,
  };
  const PROMISE_STATUS: Record<string, string> = {
    pending: d.cand_ps_pending,
    in_progress: d.cand_ps_in_progress,
    kept: d.cand_ps_kept,
    broken: d.cand_ps_broken,
    compromised: d.cand_ps_compromised,
    stalled: d.cand_ps_stalled,
  };
  const MECH_LABEL: Record<string, string> = {
    charter_amendment_petition: d.mech_charter,
    recall_petition: d.mech_recall,
    municipal_recall: d.cand_mech_municipal_recall,
    next_election_defeat: d.mech_defeat,
    primary_challenge_support: d.cand_mech_primary,
    supermajority_council_removal: d.cand_mech_council,
    impeachment: d.cand_mech_impeach,
    criminal_referral: d.cand_mech_criminal,
    no_removal_mechanism_exists: d.mech_none,
  };
  const [data, setData] = useState<CandidateResponse | null>(null);
  // Whether the load failed; the message itself is chosen at render time, so
  // the effect below does not depend on the language dictionary.
  const [error, setError] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      (async () => {
        try {
          if (!(await hasSession())) await ensureSession();
          const res = await get<CandidateResponse>(`/api/candidates/${encodeURIComponent(String(id))}`);
          if (!cancelled) setData(res);
        } catch (e) {
          console.error('Candidate load failed:', e);
          if (!cancelled) setError(true);
        }
      })();
      return () => {
        cancelled = true;
      };
    }, [id]),
  );

  if (!data && !error) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
        <ActivityIndicator style={styles.spinner} />
      </SafeAreaView>
    );
  }

  if (error || !data) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
        <ThemedText type="small" style={styles.centerPad}>
          {d.candidate_load_error}
        </ThemedText>
      </SafeAreaView>
    );
  }

  const { profile } = data;

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.headerRow}>
          <PolAvatar name={profile.fullName} photoUrl={profile.photoUrl} size={56} />
          <View style={styles.headerText}>
            <ThemedText type="subtitle">{profile.fullName}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              ({profile.party ?? d.nonpartisan}){profile.currentOffice ? ` · ${profile.currentOffice}` : ''}
            </ThemedText>
          </View>
        </View>
        <ThemedText type="small" themeColor="textSecondary">
          {data.sample ? d.sample_data : d.real_data}
        </ThemedText>

        {data.topics
          .filter((tp) => tp.priority || tp.evidence.length > 0)
          .map((tp) => (
            <View key={tp.axisId} style={[styles.card, { backgroundColor: colors.backgroundElement }]}>
              <View style={styles.rowBetween}>
                <ThemedText type="smallBold" style={styles.flexOne}>
                  {tp.name}
                </ThemedText>
                {tp.priority && tp.agreement !== null && (
                  <View style={[styles.chip, { borderColor: colors.evidence }]}>
                    <ThemedText type="small" style={{ color: colors.evidence }}>
                      {AGREEMENT_LABEL[String(tp.agreement)]}
                    </ThemedText>
                  </View>
                )}
              </View>
              {tp.priority && (
                <ThemedText type="small" themeColor="textSecondary">
                  {tf(d.you_said, { statement: tp.priority.statement })}
                </ThemedText>
              )}
              {tp.evidence.length === 0 ? (
                <ThemedText type="small" themeColor="textSecondary">
                  {d.no_position}
                </ThemedText>
              ) : (
                tp.evidence.map((e, i) => (
                  <View key={i} style={styles.evidenceRow}>
                    <ThemedText type="small">{e.statement}</ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      {SRC_LABEL[e.sourceType] ?? e.sourceType} · {e.title ?? e.publisher} · {e.date}
                      {e.archived ? d.archived_suffix : ''}
                    </ThemedText>
                  </View>
                ))
              )}
              {tp.conflict && (
                <ThemedText type="small" themeColor="textSecondary">
                  {d.conflict_note}
                </ThemedText>
              )}
            </View>
          ))}

        <View style={[styles.card, { backgroundColor: colors.backgroundElement }]}>
          <ThemedText type="smallBold">{d.voting_record_h}</ThemedText>
          {data.votes.length === 0 ? (
            <ThemedText type="small" themeColor="textSecondary">
              {d.no_votes_yet}
            </ThemedText>
          ) : (
            data.votes.map((v) => (
              <View key={v.bill_external_id} style={styles.evidenceRow}>
                <View style={styles.rowBetween}>
                  <ThemedText type="small" style={styles.flexOne}>
                    {v.bill_external_id} · {v.bill_title}
                  </ThemedText>
                  <View
                    style={[
                      styles.chip,
                      { borderColor: v.vote === 'yea' ? colors.evidence : colors.textSecondary },
                    ]}
                  >
                    <ThemedText type="small">{VOTE_LABEL[v.vote] ?? v.vote}</ThemedText>
                  </View>
                </View>
                <View style={styles.rowBetween}>
                  <ThemedText type="small" themeColor="textSecondary">
                    {v.date}
                  </ThemedText>
                  {/^https:\/\//.test(v.source_url) && (
                    <ExternalLink href={v.source_url as Href & string}>
                      <ThemedText type="small" style={{ color: colors.evidence }}>
                        {d.cand_vote_source}
                      </ThemedText>
                    </ExternalLink>
                  )}
                </View>
              </View>
            ))
          )}
          {data.votesDataThrough && (
            <ThemedText type="small" themeColor="textSecondary">
              {tf(d.votes_through, { date: data.votesDataThrough })}
            </ThemedText>
          )}
        </View>

        <View style={[styles.card, { backgroundColor: colors.backgroundElement }]}>
          <ThemedText type="smallBold">{d.promises_h}</ThemedText>
          {data.promises.length === 0 ? (
            <ThemedText type="small" themeColor="textSecondary">
              {d.no_promises_yet}
            </ThemedText>
          ) : (
            data.promises.map((p) => (
              <View key={p.id} style={styles.evidenceRow}>
                <View style={styles.rowBetween}>
                  <ThemedText type="small" style={styles.flexOne}>
                    {p.statement}
                  </ThemedText>
                  <View style={[styles.chip, { borderColor: colors.textSecondary }]}>
                    <ThemedText type="small">{PROMISE_STATUS[p.current_status] ?? p.current_status}</ThemedText>
                  </View>
                </View>
                {p.events.map((e, i) => (
                  <View key={i}>
                    <ThemedText type="small" themeColor="textSecondary">
                      {e.date} · {PROMISE_STATUS[e.status] ?? e.status} · {e.note}
                    </ThemedText>
                    {e.publisher && (
                      <ThemedText type="small" style={{ color: colors.evidence }}>
                        {tf(d.cand_source_prefix, { publisher: e.publisher })}
                        {e.archived ? d.archived_suffix : ''}
                      </ThemedText>
                    )}
                  </View>
                ))}
              </View>
            ))
          )}
          {data.promises.length > 0 && (
            <ThemedText type="small" themeColor="textSecondary">
              {d.cand_hist_note}
            </ThemedText>
          )}
        </View>

        <View style={[styles.card, { backgroundColor: colors.backgroundElement }]}>
          <ThemedText type="smallBold">{d.integrity_findings_h}</ThemedText>
          {data.flags.length === 0 ? (
            <ThemedText type="small" themeColor="textSecondary">
              {d.no_findings}
            </ThemedText>
          ) : (
            data.flags.map((f) => (
              <View key={f.id} style={styles.evidenceRow}>
                <View style={styles.rowBetween}>
                  <ThemedText type="small" style={styles.flexOne}>
                    {f.description}
                  </ThemedText>
                  <View style={[styles.chip, { borderColor: colors.textSecondary }]}>
                    <ThemedText type="small">{d.cand_flag_upheld}</ThemedText>
                  </View>
                </View>
                {f.citations.map((c, i) => (
                  <ThemedText key={i} type="small" style={{ color: colors.evidence }}>
                    {c.publisher} · {c.title}
                    {c.date ? ` · ${c.date}` : ''}
                  </ThemedText>
                ))}
                {f.events.length > 0 && (
                  <ThemedText type="small" themeColor="textSecondary">
                    {d.cand_flag_history_h}
                  </ThemedText>
                )}
                {f.events.map((e, i) => (
                  <ThemedText key={i} type="small" themeColor="textSecondary">
                    {e.date} · {e.note}
                  </ThemedText>
                ))}
              </View>
            ))
          )}
          <ThemedText type="small" themeColor="textSecondary">
            {d.cand_flag_note}
          </ThemedText>
        </View>

        <View style={[styles.card, { backgroundColor: colors.backgroundElement }]}>
          <ThemedText type="smallBold">{d.candidate_mandates_h}</ThemedText>
          {data.commitments.length === 0 ? (
            <ThemedText type="small" themeColor="textSecondary">
              {d.no_commitments_yet}
            </ThemedText>
          ) : (
            data.commitments.map((c) => (
              <View key={c.id} style={styles.evidenceRow}>
                <View style={styles.rowBetween}>
                  <ThemedText type="small" style={styles.flexOne}>
                    {c.mandate_summary}
                  </ThemedText>
                  <View style={[styles.chip, { borderColor: colors.textSecondary }]}>
                    <ThemedText type="small">{STANCE_LABEL[c.stance] ?? c.stance}</ThemedText>
                  </View>
                </View>
                <ThemedText type="small" themeColor="textSecondary">
                  {c.office ?? ''} · {tf(d.voters_count, { n: c.turnout_count.toLocaleString() })}
                  {tf(d.margin_suffix, { n: c.margin_pct })}
                </ThemedText>
                {c.statement && <ThemedText type="small">“{c.statement}”</ThemedText>}
                {c.publisher && (
                  <ThemedText type="small" style={{ color: colors.evidence }}>
                    {tf(d.cand_source_prefix, { publisher: c.publisher })}
                    {c.cit_title ? ` · ${c.cit_title}` : ''}
                  </ThemedText>
                )}
                {c.became_promise && (
                  <ThemedText type="small" themeColor="textSecondary">
                    {d.became_promise_note}
                  </ThemedText>
                )}
              </View>
            ))
          )}
          {data.commitments.length > 0 && (
            <ThemedText type="small" themeColor="textSecondary">
              {d.cand_stance_none_note}
            </ThemedText>
          )}
        </View>

        <View style={[styles.card, { backgroundColor: colors.backgroundElement }]}>
          <ThemedText type="smallBold">{d.independent_spending_h}</ThemedText>
          {profile.expenditures.length === 0 ? (
            <ThemedText type="small" themeColor="textSecondary">
              {d.no_expenditures}
            </ThemedText>
          ) : (
            profile.expenditures.map((e, i) => (
              <ThemedText key={i} type="small" themeColor="textSecondary">
                {e.committee} — ${Number(e.amount_usd).toLocaleString()}{' '}
                {e.direction === 'supporting' ? d.cand_spend_supporting : e.direction === 'opposing' ? d.cand_spend_opposing : e.direction}
                {e.purpose ? ` · ${e.purpose}` : ''} · {e.publisher} · {String(e.expenditure_date).slice(0, 10)}
              </ThemedText>
            ))
          )}
        </View>

        <View style={[styles.card, { backgroundColor: colors.backgroundElement }]}>
          <ThemedText type="smallBold">{d.candidate_accountability_h}</ThemedText>
          {!data.holdsOffice && (
            <ThemedText type="small" themeColor="textSecondary">
              {d.not_officeholder}
            </ThemedText>
          )}
          {/* "We have not researched this office" is a different statement from
              "no removal mechanism exists" -- an empty card used to read as the
              second (2.1: say truthfully what exists, per office). */}
          {data.holdsOffice && data.pathways.length === 0 && (
            <ThemedText type="small" themeColor="textSecondary">
              {d.cand_acct_no_data}
            </ThemedText>
          )}
          {data.holdsOffice &&
            data.pathways.length > 0 &&
            !data.pathways.some(
              (p) => p.is_binding && p.mechanism_type !== 'charter_amendment_petition' && p.mechanism_type !== 'next_election_defeat',
            ) && (
              <ThemedText type="small" themeColor="textSecondary">
                {d.cand_acct_none}
              </ThemedText>
            )}
          {data.pathways.map((p) => (
            <View key={p.id} style={styles.evidenceRow}>
              <View style={styles.rowBetween}>
                <ThemedText type="small" style={styles.flexOne}>
                  {MECH_LABEL[p.mechanism_type] ?? p.mechanism_type}
                </ThemedText>
                <View style={[styles.chip, { borderColor: p.is_binding ? colors.evidence : colors.textSecondary }]}>
                  <ThemedText type="small">{p.is_binding ? d.binding_chip : d.organizing_chip}</ThemedText>
                </View>
              </View>
              <ThemedText type="small" themeColor="textSecondary">
                {p.description}
              </ThemedText>
              <ThemedText type="small" style={{ color: colors.evidence }}>
                {p.legal_citation}
              </ThemedText>
              {p.signature_requirement_note && (
                <ThemedText type="small" themeColor="textSecondary">
                  {tf(d.cand_acct_sig_req, { note: p.signature_requirement_note })}
                </ThemedText>
              )}
            </View>
          ))}
          {/* A resident's campaign is listed by its mechanism and support, and
              opens the reviewed campaign page -- the author's own sentence about
              this person is never printed on the profile (audit C1). */}
          {data.campaigns.map((c) => (
            <Pressable key={c.id} onPress={() => router.push({ pathname: '/accountability/[id]', params: { id: c.id } })}>
              <ThemedText type="linkPrimary">
                {tf(d.cand_campaign_line, { mech: MECH_LABEL[c.mechanism_type] ?? c.mechanism_type, n: c.support_count })}
              </ThemedText>
            </Pressable>
          ))}
        </View>

        <View style={[styles.card, { backgroundColor: colors.backgroundElement }]}>
          <ThemedText type="smallBold">{d.endorsements_h}</ThemedText>
          {profile.endorsements.length === 0 ? (
            <ThemedText type="small" themeColor="textSecondary">
              {d.no_endorsements}
            </ThemedText>
          ) : (
            profile.endorsements.map((e, i) => (
              <ThemedText key={i} type="small" themeColor="textSecondary">
                {e.organization} · {String(e.endorsed_at).slice(0, 10)} · {e.publisher}
              </ThemedText>
            ))
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  content: { padding: Spacing.four, gap: Spacing.three },
  spinner: { marginTop: Spacing.five },
  centerPad: { padding: Spacing.four },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  headerText: { flex: 1, gap: Spacing.half },
  card: { borderRadius: Spacing.two, padding: Spacing.three, gap: Spacing.two },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  flexOne: { flex: 1 },
  evidenceRow: { gap: Spacing.half },
  chip: { borderWidth: 1, borderRadius: Spacing.four, paddingVertical: Spacing.half, paddingHorizontal: Spacing.two },
});
