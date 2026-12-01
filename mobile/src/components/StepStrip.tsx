import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Colors, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import type { Dict } from '@/lib/i18n';

type State = 'done' | 'now' | 'later';

function Mark({ n, state, doneLabel }: { n: number; state: State; doneLabel: string }) {
  const scheme = useColorScheme();
  const colors = Colors[scheme === 'dark' ? 'dark' : 'light'];
  if (state === 'done') {
    return (
      <View style={[styles.mark, { borderWidth: 1.5, borderColor: colors.evidence, backgroundColor: colors.agreeSoft }]}>
        <ThemedText type="smallBold" style={{ color: colors.evidence }} accessibilityLabel={doneLabel}>
          ✓
        </ThemedText>
      </View>
    );
  }
  if (state === 'now') {
    return (
      <View style={[styles.mark, { backgroundColor: colors.evidence }]}>
        <ThemedText type="smallBold" style={{ color: colors.onStrong }}>
          {n}
        </ThemedText>
      </View>
    );
  }
  return (
    <View style={[styles.mark, { borderWidth: 2, borderColor: colors.backgroundSelected }]}>
      <ThemedText type="smallBold" themeColor="textSecondary">
        {n}
      </ThemedText>
    </View>
  );
}

function Button({ label, onPress, primary }: { label: string; onPress: () => void; primary: boolean }) {
  const scheme = useColorScheme();
  const colors = Colors[scheme === 'dark' ? 'dark' : 'light'];
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={[
        styles.btn,
        primary ? { backgroundColor: colors.evidence } : { borderWidth: 1, borderColor: colors.backgroundSelected },
      ]}
    >
      <ThemedText type="smallBold" style={{ color: primary ? colors.onStrong : colors.text }}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

/* The three steps of the main flow (address, priorities, matches) at the top
   of the home screen, so a new user can see the order and which step is next
   (2026-12-01 navigation redesign, same idea as the website's strip). */
export function StepStrip({
  d,
  residenceName,
  verifiedSince,
  hasPriorities,
}: {
  d: Dict;
  residenceName: string | null;
  /** Already formatted date, or null. */
  verifiedSince: string | null;
  hasPriorities: boolean;
}) {
  const router = useRouter();
  const scheme = useColorScheme();
  const colors = Colors[scheme === 'dark' ? 'dark' : 'light'];
  const hasAddress = residenceName !== null;
  const s1: State = hasAddress ? 'done' : 'now';
  const s2: State = hasPriorities ? 'done' : hasAddress ? 'now' : 'later';
  const s3: State = hasPriorities ? 'now' : 'later';

  return (
    <View style={[styles.card, { backgroundColor: colors.backgroundElement }]}>
      <View style={styles.step}>
        <Mark n={1} state={s1} doneLabel={d.step_done} />
        <View style={styles.body}>
          <ThemedText type="smallBold">{d.step_address}</ThemedText>
          {hasAddress ? (
            <Pressable
              onPress={() => router.push({ pathname: '/verify', params: { currentResidence: residenceName ?? '' } })}
              accessibilityRole="button"
              style={styles.linkRow}
            >
              <ThemedText type="small" themeColor="textSecondary">
                {d.verified_as} {residenceName}
                {verifiedSince ? ` (${d.verify_since} ${verifiedSince})` : ''} ·{' '}
                <ThemedText type="linkPrimary">{d.change_address}</ThemedText>
              </ThemedText>
            </Pressable>
          ) : (
            <>
              <ThemedText type="small" themeColor="textSecondary">
                {d.step_address_todo}
              </ThemedText>
              <Button label={d.verify_address_btn} onPress={() => router.push('/verify')} primary />
            </>
          )}
        </View>
      </View>

      <View style={styles.step}>
        <Mark n={2} state={s2} doneLabel={d.step_done} />
        <View style={styles.body}>
          <ThemedText type="smallBold" themeColor={s2 === 'later' ? 'textSecondary' : 'text'}>
            {d.step_prios}
          </ThemedText>
          {hasPriorities ? (
            <Pressable onPress={() => router.navigate('/priorities')} accessibilityRole="button" style={styles.linkRow}>
              <ThemedText type="small" themeColor="textSecondary">
                {d.step_prios_done} · <ThemedText type="linkPrimary">{d.step_edit}</ThemedText>
              </ThemedText>
            </Pressable>
          ) : (
            <>
              <ThemedText type="small" themeColor="textSecondary">
                {d.step_prios_todo}
              </ThemedText>
              <Button label={d.step_prios_go} onPress={() => router.navigate('/priorities')} primary={s2 === 'now'} />
            </>
          )}
        </View>
      </View>

      <View style={styles.step}>
        <Mark n={3} state={s3} doneLabel={d.step_done} />
        <View style={styles.body}>
          <ThemedText type="smallBold" themeColor={s3 === 'later' ? 'textSecondary' : 'text'}>
            {d.step_matches}
          </ThemedText>
          {hasPriorities ? (
            <Button label={d.step_matches_go} onPress={() => router.push('/explore')} primary />
          ) : (
            <ThemedText type="small" themeColor="textSecondary">
              {d.step_matches_locked}
            </ThemedText>
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: Spacing.three, padding: Spacing.three, gap: Spacing.three },
  step: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.three },
  body: { flex: 1, gap: Spacing.one },
  mark: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  linkRow: { minHeight: 32, justifyContent: 'center' },
  btn: {
    marginTop: Spacing.one,
    minHeight: 46,
    borderRadius: Spacing.three,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.three,
  },
});
