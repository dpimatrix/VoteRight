import '@/lib/crypto-polyfill';

import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { ThemePreferenceProvider } from '@/hooks/theme-preference';
import { LanguagePreferenceProvider, useLanguagePreference } from '@/hooks/language-preference';
import { t } from '@/lib/i18n';
import { registerForPushNotifications, subscribeToPushTokenRotation } from '@/lib/pushNotifications';
import { revalidateSession } from '@/services/api';

SplashScreen.preventAutoHideAsync();

function RootLayoutNav() {
  const colorScheme = useColorScheme();
  const { lang } = useLanguagePreference();
  const d = t(lang);

  // Once per app boot, best-effort (see pushNotifications.ts's own header
  // comment for why every failure path there is a silent return, never a
  // thrown error that could affect startup). The rotation subscription
  // (2026-08-29) reacts to Expo's own documented token-rotation behavior --
  // without it, a long-running app instance would keep this device's
  // server-side record pointed at a stale token indefinitely. Cleanup on
  // unmount for correctness even though the root layout never actually
  // unmounts in practice.
  useEffect(() => {
    // First confirm the stored session with the server (audit 2026-11-28):
    // an identity that was deleted or signed out elsewhere is replaced now,
    // before the push token is registered against it. Never throws.
    void revalidateSession().finally(() => void registerForPushNotifications());
    return subscribeToPushTokenRotation();
  }, []);

  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      <AnimatedSplashOverlay />
      {/* headerBackButtonDisplayMode "minimal": iOS defaults to "default",
          which labels the back button with the PREVIOUS screen's title --
          and the (tabs) group has no title, so every pushed screen showed
          a literal "< (tabs)" (found by the owner on a real iPhone
          2026-09-21). Android already defaults to "minimal", so this just
          makes iOS match. JS-only option, no native rebuild needed. */}
      <Stack screenOptions={{ headerShown: false, headerBackButtonDisplayMode: 'minimal' }}>
        <Stack.Screen name="(tabs)" />
        {/* Matches and Mandates left the tab bar in the 2026-12-01 navigation
            redesign (four tabs); their addresses, /explore and /mandates, are unchanged. */}
        <Stack.Screen name="explore" options={{ headerShown: true, title: d.matches_title }} />
        <Stack.Screen name="mandates/index" options={{ headerShown: true, title: d.com_tab_mandates }} />
        <Stack.Screen name="candidates/[id]" options={{ headerShown: true, title: d.title_candidate }} />
        <Stack.Screen name="debates/[id]" options={{ headerShown: true, title: d.title_debate }} />
        <Stack.Screen name="debates/new" options={{ headerShown: true, title: d.title_propose }} />
        <Stack.Screen name="verify" options={{ headerShown: true, title: d.title_verify }} />
        <Stack.Screen name="verify-payment" options={{ headerShown: true, title: d.title_verify_payment }} />
        <Stack.Screen name="referenda/[id]" options={{ headerShown: true, title: d.title_referendum }} />
        <Stack.Screen name="mandates/[id]" options={{ headerShown: true, title: d.title_mandate }} />
        <Stack.Screen name="accountability/list" options={{ headerShown: true, title: d.title_accountability }} />
        <Stack.Screen name="accountability/[id]" options={{ headerShown: true, title: d.title_campaign }} />
        <Stack.Screen name="settings" options={{ headerShown: true, title: d.title_settings }} />
        <Stack.Screen name="my-data" options={{ headerShown: true, title: d.title_my_data }} />
        <Stack.Screen name="compare" options={{ headerShown: true, title: d.title_compare }} />
        <Stack.Screen name="notifications" options={{ headerShown: true, title: d.title_notifications }} />
      </Stack>
    </ThemeProvider>
  );
}

export default function RootLayout() {
  return (
    <LanguagePreferenceProvider>
      <ThemePreferenceProvider>
        <RootLayoutNav />
      </ThemePreferenceProvider>
    </LanguagePreferenceProvider>
  );
}
