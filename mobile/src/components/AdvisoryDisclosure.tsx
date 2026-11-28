import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Colors, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useLanguagePreference } from '@/hooks/language-preference';
import { t } from '@/lib/i18n';

/* The "advisory, no legal force" box (audit 2026-11-28, mobile H5).

   ARCHITECTURE.md 2.4: every referendum-related surface must carry a
   prominent, non-removable disclosure. The website shows a tagged box on the
   mandates list, each mandate, each referendum and each debate. The app had
   it on the referendum screen only -- and the mandate detail screen (the one
   that shows "N voters, +X% margin" and which candidates committed) is
   reachable directly by deep link, with no disclosure at all.

   One component so the wording and look cannot drift between screens.
   `text` is the disclosure stored with the record on the server, which is
   English; in Spanish the app's own translated statement is shown instead,
   exactly as the website does. */
export function AdvisoryDisclosure({ text, variant = 'referendum' }: { text?: string | null; variant?: 'referendum' | 'debate' }) {
  const scheme = useColorScheme();
  const colors = Colors[scheme === 'dark' ? 'dark' : 'light'];
  const { lang } = useLanguagePreference();
  const d = t(lang);
  const fallback = variant === 'debate' ? d.advisory_debate : d.advisory_referendum;
  const body = lang === 'es' ? fallback : (text?.trim() || fallback);
  return (
    <View style={[styles.box, { borderColor: colors.textSecondary }]} accessibilityRole="text">
      <ThemedText type="smallBold">{d.advisory_tag}</ThemedText>
      <ThemedText type="small">{body}</ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: Spacing.two, padding: Spacing.two, gap: Spacing.half },
});
