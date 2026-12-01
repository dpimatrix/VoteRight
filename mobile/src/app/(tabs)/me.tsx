import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Colors, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useLanguagePreference } from '@/hooks/language-preference';
import { t } from '@/lib/i18n';
import { ensureSession, get, hasSession } from '@/services/api';

function Row({ label, detail, onPress }: { label: string; detail?: string; onPress: () => void }) {
  const scheme = useColorScheme();
  const colors = Colors[scheme === 'dark' ? 'dark' : 'light'];
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={[styles.row, { backgroundColor: colors.backgroundElement }]}
    >
      <View style={styles.rowText}>
        <ThemedText type="smallBold">{label}</ThemedText>
        {detail ? (
          <ThemedText type="small" themeColor="textSecondary">
            {detail}
          </ThemedText>
        ) : null}
      </View>
      <ThemedText type="smallBold" themeColor="textSecondary">
        ›
      </ThemedText>
    </Pressable>
  );
}

/* "Me" tab (2026-12-01 navigation redesign): one place for everything about
   the user rather than the ballot. It only opens screens that already
   existed (verify, verify-payment, notifications, settings); the gear button
   that used to sit on the home screen is replaced by this tab. */
export default function MeScreen() {
  const router = useRouter();
  const scheme = useColorScheme();
  const colors = Colors[scheme === 'dark' ? 'dark' : 'light'];
  const { lang } = useLanguagePreference();
  const d = t(lang);
  const [residenceName, setResidenceName] = useState<string | null>(null);
  const [verifiedAt, setVerifiedAt] = useState<string | null>(null);
  const [tier, setTier] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      (async () => {
        try {
          if (!(await hasSession())) await ensureSession();
          // No "visit" parameter here on purpose: this is the user's own
          // verified address, never the area they may be browsing.
          const [ballot, who] = await Promise.all([
            get<{ residenceName: string | null; residenceVerifiedAt: string | null }>('/api/ballot'),
            get<{ tier: string }>('/api/whoami'),
          ]);
          if (cancelled) return;
          setResidenceName(ballot.residenceName ?? null);
          setVerifiedAt(ballot.residenceVerifiedAt ?? null);
          setTier(who.tier);
        } catch (e) {
          // The rows below still work without this; only the status line is missing.
          console.error('Me load failed:', e);
        }
      })();
      return () => {
        cancelled = true;
      };
    }, []),
  );

  const since = verifiedAt ? new Date(verifiedAt).toLocaleDateString(lang === 'es' ? 'es' : 'en-US') : null;

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <ThemedText type="title" style={styles.title}>
          {d.me_title}
        </ThemedText>

        <ThemedText type="smallBold">{d.me_address_h}</ThemedText>
        <View style={styles.group}>
          {residenceName ? (
            <Row
              label={d.me_verified}
              detail={`${residenceName}${since ? ` · ${d.verify_since} ${since}` : ''} · ${d.change_address}`}
              onPress={() => router.push({ pathname: '/verify', params: { currentResidence: residenceName } })}
            />
          ) : (
            <Row label={d.verify_address_btn} detail={d.step_address_todo} onPress={() => router.push('/verify')} />
          )}
          {tier === 'address_verified' && (
            <Row label={d.title_verify_payment} onPress={() => router.push('/verify-payment')} />
          )}
        </View>

        <ThemedText type="smallBold">{d.me_account_h}</ThemedText>
        <View style={styles.group}>
          <Row label={d.title_notifications} onPress={() => router.push('/notifications' as Href)} />
          <Row label={d.title_settings} detail={d.me_settings_detail} onPress={() => router.push('/settings')} />
          <Row label={d.title_my_data} onPress={() => router.push('/my-data' as Href)} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  content: { padding: Spacing.four, gap: Spacing.three },
  title: { marginBottom: Spacing.two },
  group: { gap: Spacing.two },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    minHeight: 52,
    borderRadius: Spacing.two,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
  },
  rowText: { flex: 1, gap: Spacing.half },
});
