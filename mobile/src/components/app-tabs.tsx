import { NativeTabs } from 'expo-router/unstable-native-tabs';

import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useLanguagePreference } from '@/hooks/language-preference';
import { t } from '@/lib/i18n';

/* Main menu. Four places, grouped by purpose (2026-12-01 redesign, was five;
   same grouping as the website):
     My ballot  - index: seats and the three steps; Matches opens from here
     Issues     - priorities
     Community  - debates, with Referenda & mandates and Accountability
                  opened from the switch at the top of that screen
     Me         - address, verification, notifications, settings
   Matches (/explore) and Mandates (/mandates) are ordinary pushed screens
   now, declared in app/_layout.tsx. A hidden tab cannot be navigated to at
   all in NativeTabs, so they had to leave the (tabs) folder. */
export default function AppTabs() {
  const scheme = useColorScheme();
  const colors = Colors[scheme];
  const { lang } = useLanguagePreference();
  const d = t(lang);

  return (
    <NativeTabs
      backgroundColor={colors.background}
      indicatorColor={colors.backgroundElement}
      labelStyle={{ selected: { color: colors.text } }}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>{d.nav_myballot}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          src={require('@/assets/images/tabIcons/home.png')}
          renderingMode="template"
        />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="priorities">
        <NativeTabs.Trigger.Label>{d.nav_issues}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="slider.horizontal.3" md="tune" />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="debates">
        <NativeTabs.Trigger.Label>{d.nav_community}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="bubble.left.and.bubble.right" md="forum" />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="me">
        <NativeTabs.Trigger.Label>{d.nav_me}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="person.crop.circle" md="person" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
