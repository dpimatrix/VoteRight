import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Colors, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useLanguagePreference } from '@/hooks/language-preference';
import { t } from '@/lib/i18n';

type Section = 'debates' | 'mandates' | 'accountability';

/* The three Community sections, shown at the top of each one's list screen
   (2026-12-01 navigation redesign, same grouping as the website's tabs).
   Debates is the Community tab itself; the other two open on top of it, so
   the phone's back gesture always returns to Debates. Moving between the two
   pushed screens replaces one with the other instead of stacking them. */
export function CommunitySwitch({ active }: { active: Section }) {
  const router = useRouter();
  const scheme = useColorScheme();
  const colors = Colors[scheme === 'dark' ? 'dark' : 'light'];
  const { lang } = useLanguagePreference();
  const d = t(lang);

  function go(to: Section) {
    if (to === active) return;
    if (to === 'debates') {
      if (router.canGoBack()) router.back();
      else router.replace('/debates');
      return;
    }
    const path = to === 'mandates' ? '/mandates' : '/accountability/list';
    if (active === 'debates') router.push(path);
    else router.replace(path);
  }

  const items: { key: Section; label: string }[] = [
    { key: 'debates', label: d.com_tab_debates },
    { key: 'mandates', label: d.com_tab_mandates },
    { key: 'accountability', label: d.com_tab_acct },
  ];

  return (
    <View style={styles.row} accessibilityRole="tablist">
      {items.map((it) => {
        const on = it.key === active;
        return (
          <Pressable
            key={it.key}
            onPress={() => go(it.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            style={[
              styles.chip,
              { borderColor: on ? colors.evidence : colors.backgroundSelected },
              on && { backgroundColor: colors.agreeSoft },
            ]}
          >
            <ThemedText type="smallBold" style={{ color: on ? colors.evidence : colors.textSecondary }}>
              {it.label}
            </ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  chip: {
    borderWidth: 1.5,
    borderRadius: Spacing.four,
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: Spacing.three,
  },
});
