import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { StepStrip } from '@/components/StepStrip';
import { ThemedText } from '@/components/themed-text';
import { Colors, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useLanguagePreference } from '@/hooks/language-preference';
import { t, tf } from '@/lib/i18n';
import { ensureSession, get, hasSession } from '@/services/api';

const VISIT_KEY = 'voteright_visit_jurisdiction';

// The current cycle year is sent by the server with the ballot (cycleYear),
// which derives it from the calendar (audit 2026-11-28, M13). It used to be a
// constant typed in here, 2026, that someone had to remember to change. The
// fallback below is only for a response from an older server.
function fallbackCycleYear(now = new Date()): number {
  const y = now.getUTCFullYear();
  return y % 2 === 0 ? y : y + 1;
}
// Mirrors app/src/lib/jurisdictions.ts's nextElectionYear, including the rule
// that a term which began in November or December began in its own election
// year (web-only module, can't be imported here).
function nextElectionYear(termStartYear: number | null, termLengthYears: number, termStartMonth: number | null = null): number | null {
  if (termStartYear === null) return null;
  return termStartMonth !== null && termStartMonth >= 11 ? termStartYear + termLengthYears : termStartYear + termLengthYears - 1;
}

interface StackedOffice {
  id: string;
  title: string;
  level: string;
  seat_count: number;
  race_id: string | null;
  jurisdiction_id: string;
  jurisdiction_name: string;
  term_length_years: number;
  term_start_year: number | null;
  term_start_month?: number | null;
  // See jurisdictions.ts's StackedOffice (migration 081) -- whether
  // term_start is verified as the CURRENT term's start, not just inferred
  // from source. Defaults false (untrusted); only President/VP are
  // currently marked precise. Gate on this before trusting a computed
  // next-election year, same as web.
  term_start_precise: boolean;
}

interface Jurisdiction {
  ocdId: string;
  name: string;
}

interface BallotResponse {
  jurisdictionId: string | null;
  residenceId: string | null;
  residenceName: string | null;
  residenceLevel: string | null;
  residenceVerifiedAt: string | null;
  jurisdictions: { id: string; name: string }[];
  offices: StackedOffice[];
  hasUnnarrowedDistrictSeats: boolean;
  cycleYear?: number;
  cycleElectionPassed?: boolean;
  visiting: Jurisdiction | null;
  browsable: {
    ocd_id: string;
    name: string;
    level: string;
    group_name: string;
    sort_key: string;
    isCurrent: boolean;
  }[];
}

export default function BallotScreen() {
  const scheme = useColorScheme();
  const colors = Colors[scheme === 'dark' ? 'dark' : 'light'];
  const { lang } = useLanguagePreference();
  const d = t(lang);
  const [data, setData] = useState<BallotResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showPicker, setShowPicker] = useState(false);
  // Three or more priorities is the bar the server uses before it shows matches.
  const [hasPriorities, setHasPriorities] = useState(false);
  // Which seat groups are unfolded (2026-12-01: a long ballot starts folded).
  const [open, setOpen] = useState<Record<string, boolean>>({});

  const load = useCallback(async () => {
    setError(null);
    try {
      if (!(await hasSession())) await ensureSession();
      const visitId = await AsyncStorage.getItem(VISIT_KEY);
      const res = await get<BallotResponse>(`/api/ballot${visitId ? `?visit=${encodeURIComponent(visitId)}` : ''}`);
      setData(res);
      // For step 2 of the strip only; a failure here must not hide the ballot.
      try {
        const p = await get<{ priorities: unknown[] }>('/api/priorities');
        setHasPriorities((p.priorities?.length ?? 0) >= 3);
      } catch {
        setHasPriorities(false);
      }
    } catch (e) {
      console.error('Ballot load failed:', e);
      setError(d.ballot_load_error);
    }
  }, [d.ballot_load_error]);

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

  async function visit(ocdId: string | null) {
    if (ocdId) await AsyncStorage.setItem(VISIT_KEY, ocdId);
    else await AsyncStorage.removeItem(VISIT_KEY);
    setShowPicker(false);
    setData(null);
    await load();
  }

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <ThemedText type="title" style={styles.title}>
          {d.ballot_title}
        </ThemedText>
        {!data && !error && <ActivityIndicator style={styles.spinner} />}
        {error && <ThemedText type="small">{error}</ThemedText>}

        {/* Replaces the old "Verified as ..." line and the "verify your address"
            box: step 1 of the strip shows the same thing in both cases. */}
        {data && (
          <StepStrip
            d={d}
            residenceName={data.residenceId ? data.residenceName : null}
            verifiedSince={
              data.residenceVerifiedAt
                ? new Date(data.residenceVerifiedAt).toLocaleDateString(lang === 'es' ? 'es' : 'en-US')
                : null
            }
            hasPriorities={hasPriorities}
          />
        )}

        {data?.visiting && (
          <View style={[styles.visitBanner, { borderColor: colors.evidence }]}>
            <ThemedText type="small">{tf(d.visitor_note, { name: data.visiting.name })}</ThemedText>
            <Pressable onPress={() => visit(null)}>
              <ThemedText type="linkPrimary">{d.return_to_ballot}</ThemedText>
            </Pressable>
          </View>
        )}

        {data?.jurisdictions.map((j) => {
          const rows = data.offices.filter((o) => o.jurisdiction_id === j.id);
          const isOpen = open[j.id] ?? data.jurisdictions.length === 1;
          return (
            <View key={j.id} style={styles.section}>
              <Pressable
                onPress={() => setOpen((cur) => ({ ...cur, [j.id]: !isOpen }))}
                accessibilityRole="button"
                accessibilityState={{ expanded: isOpen }}
                style={[styles.groupRow, { backgroundColor: colors.backgroundSelected }]}
              >
                <ThemedText type="smallBold" style={styles.groupName}>
                  {j.name}
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {rows.length === 1 ? d.seat_one : tf(d.seat_many, { n: rows.length })}
                </ThemedText>
                <SymbolView
                  name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }}
                  size={14}
                  weight="bold"
                  tintColor={colors.textSecondary}
                  style={{ transform: [{ rotate: isOpen ? '-90deg' : '90deg' }] }}
                />
              </Pressable>
              {isOpen && rows.map((o) => {
                // Same real bug fix as web (2026-08-14, widened same day --
                // see jurisdictions.ts's StackedOffice for the full story):
                // an untracked non-municipal seat used to always read as
                // "Not yet tracked" even for seats with multi-year terms
                // not up this cycle. term_length > 2 skips House (always up
                // next cycle regardless of data); term_start_precise gates
                // everything else, defaulting to untrusted -- only
                // President/VP are currently marked precise.
                const nextYear = nextElectionYear(
                  o.term_start_year,
                  o.term_length_years,
                  o.term_start_precise ? (o.term_start_month ?? null) : null,
                );
                const offCycle =
                  o.level !== 'municipal' &&
                  !o.race_id &&
                  o.term_length_years > 2 &&
                  o.term_start_precise &&
                  nextYear !== null &&
                  nextYear !== (data.cycleYear ?? fallbackCycleYear());
                const chipLabel = offCycle ? d.seat_off_cycle : o.race_id ? d.seat_tracked : d.seat_not_tracked;
                const chipColor = o.race_id ? colors.evidence : colors.textSecondary;
                return (
                  <View
                    key={o.id}
                    style={[styles.seatRow, { backgroundColor: colors.backgroundElement }]}
                  >
                    <ThemedText style={styles.seatTitle}>{o.title}</ThemedText>
                    <View style={[styles.chip, { borderColor: chipColor }]}>
                      <ThemedText type="small" style={{ color: chipColor }}>
                        {chipLabel}
                      </ThemedText>
                    </View>
                  </View>
                );
              })}
            </View>
          );
        })}

        {data && <ThemedText type="small" themeColor="textSecondary">{d.ballot_unscored_note}</ThemedText>}
        {data && !data.visiting && data.residenceLevel === 'state' && (
          <ThemedText type="small" themeColor="textSecondary">
            {d.ballot_state_only_note}
          </ThemedText>
        )}
        {data && data.hasUnnarrowedDistrictSeats && (
          <ThemedText type="small" themeColor="textSecondary">
            {d.ballot_districts_note}
          </ThemedText>
        )}
        {data && <ThemedText type="small" themeColor="textSecondary">{d.ballot_addr_note}</ThemedText>}

        {data && (
          <View style={styles.legend}>
            <ThemedText type="smallBold">{d.ballot_legend_h}</ThemedText>
            {(
              [
                { label: d.seat_tracked, color: colors.evidence, text: d.ballot_legend_tracked },
                { label: d.seat_not_tracked, color: colors.textSecondary, text: d.ballot_legend_pending },
                { label: d.seat_off_cycle, color: colors.textSecondary, text: d.ballot_legend_off_cycle },
              ] as const
            ).map((row) => (
              <View key={row.label} style={styles.legendRow}>
                <View style={[styles.chip, styles.legendChip, { borderColor: row.color }]}>
                  <ThemedText type="small" style={{ color: row.color }}>
                    {row.label}
                  </ThemedText>
                </View>
                <ThemedText type="small" themeColor="textSecondary" style={styles.legendText}>
                  {row.text}
                </ThemedText>
              </View>
            ))}
          </View>
        )}

        {data && (
          <View style={[styles.card, { backgroundColor: colors.backgroundElement }]}>
            <Pressable onPress={() => setShowPicker((s) => !s)}>
              <ThemedText type="smallBold">{d.browse_jurisdiction_h}</ThemedText>
            </Pressable>
            {showPicker && (
              <View style={{ gap: Spacing.two }}>
                <ThemedText type="small" style={{ opacity: 0.7 }}>{d.united_states}</ThemedText>
                {Object.entries(
                  data.browsable.reduce<Record<string, typeof data.browsable>>((groups, j) => {
                    (groups[j.group_name] ??= []).push(j);
                    return groups;
                  }, {}),
                ).map(([groupName, items]) => (
                  <View key={groupName} style={{ gap: Spacing.two }}>
                    <ThemedText type="small" style={{ opacity: 0.55, marginLeft: Spacing.two }}>
                      {groupName}
                    </ThemedText>
                    <View style={styles.pickerRow}>
                      {items.map((j) => (
                        <Pressable
                          key={j.ocd_id}
                          disabled={j.isCurrent}
                          onPress={() => visit(j.ocd_id)}
                          style={[
                            styles.pickerChip,
                            { borderColor: colors.textSecondary },
                            j.level === "municipal" && { marginLeft: Spacing.three },
                            j.isCurrent && { opacity: 0.4 },
                          ]}
                        >
                          <ThemedText type="small">
                            {j.level === "municipal" ? `↳ ${j.name}` : j.name}
                            {j.isCurrent ? d.current_suffix : ""}
                          </ThemedText>
                        </Pressable>
                      ))}
                    </View>
                  </View>
                ))}
              </View>
            )}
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
  visitBanner: { borderWidth: 1, borderRadius: Spacing.two, padding: Spacing.three, gap: Spacing.two },
  section: { gap: Spacing.two },
  groupRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    minHeight: 48,
    borderRadius: Spacing.two,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
  },
  groupName: { flex: 1 },
  seatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: Spacing.two,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
  },
  seatTitle: { flex: 1, marginRight: Spacing.two },
  chip: {
    borderWidth: 1,
    borderRadius: Spacing.four,
    paddingVertical: Spacing.half,
    paddingHorizontal: Spacing.two,
  },
  card: { borderRadius: Spacing.two, padding: Spacing.three, gap: Spacing.two },
  pickerRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  pickerChip: { borderWidth: 1, borderRadius: Spacing.four, paddingVertical: Spacing.two, paddingHorizontal: Spacing.three },
  legend: { gap: Spacing.two },
  legendRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two },
  legendChip: { marginTop: Spacing.half },
  legendText: { flex: 1 },
});
