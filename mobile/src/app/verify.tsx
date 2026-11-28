import { useRouter, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AddressAutocomplete } from '@/components/AddressAutocomplete';
import { ExternalLink } from '@/components/external-link';
import { KeyboardAwareScreen } from '@/components/KeyboardAwareScreen';
import { ThemedText } from '@/components/themed-text';
import { Colors, Spacing } from '@/constants/theme';
import { WEB_URL } from '@/constants/Config';
import { errorCode, get, post } from '@/services/api';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useLanguagePreference } from '@/hooks/language-preference';
import { t, tf } from '@/lib/i18n';

export default function VerifyScreen() {
  const router = useRouter();
  const scheme = useColorScheme();
  const colors = Colors[scheme === 'dark' ? 'dark' : 'light'];
  const { lang } = useLanguagePreference();
  const d = t(lang);
  // Audit 2026-11-28 (mobile L1): the "Currently verified as ..." line used to
  // print a URL parameter as is, so a crafted link
  // (voteright://verify?currentResidence=anything) could put any text there.
  // The name now comes from the server for this identity; the parameter is
  // ignored.
  const [currentResidence, setCurrentResidence] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    get<{ residenceName: string | null }>('/api/ballot')
      .then((res) => {
        if (!cancelled) setCurrentResidence(res.residenceName ?? null);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);
  const [address, setAddress] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Set on a successful verify, holding the address just typed -- never
  // sent anywhere beyond the one /api/verify call already made, never
  // stored (the resolver only ever persists the resolved jurisdiction,
  // see jurisdictions.ts's own "raw address is still never stored" note).
  // Shown once here, this screen only, then gone -- the Ballot tab's
  // persistent label only ever shows the jurisdiction + verified date,
  // by design (owner's own call, 2026-08-24, over storing it durably).
  const [justVerified, setJustVerified] = useState<string | null>(null);
  // Set alongside justVerified when the resolved county has no local ballot
  // detail seeded yet (2026-09-08) -- see debates.ts verifyAddress's own
  // comment. Just a UI flag, never persisted; the actual demand-signal
  // write already happened server-side by the time this response lands.
  const [countyNotSeeded, setCountyNotSeeded] = useState(false);
  // Real threshold from the server response (2026-09-08 fix, see web's
  // api/verify/route.ts for the same fix) -- was hardcoded "12" in the
  // i18n string itself before this.
  const [demandThreshold, setDemandThreshold] = useState<number | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const res = await post<{
        outcome: 'ok' | 'ok_county_not_seeded' | 'bad_format' | 'no_match' | 'outside' | 'resolver_unavailable' | 'address_limit';
        demandThreshold?: number;
      }>('/api/verify', { address });
      if (res.outcome === 'ok' || res.outcome === 'ok_county_not_seeded') {
        setCountyNotSeeded(res.outcome === 'ok_county_not_seeded');
        setDemandThreshold(res.demandThreshold ?? null);
        setJustVerified(address);
      } else if (res.outcome === 'address_limit') {
        setError(d.verify_err_address_limit);
      } else if (res.outcome === 'outside') {
        setError(d.outside_error);
      } else if (res.outcome === 'resolver_unavailable') {
        setError(d.resolver_unavailable_error);
      } else if (res.outcome === 'bad_format') {
        setError(d.bad_format_error);
      } else {
        // no_match (2026-09-08 split, found live testing a real address the
        // Census geocoder couldn't confirm) -- distinct from bad_format:
        // the string IS address-shaped, Census just couldn't match it.
        setError(d.no_match_error);
      }
    } catch (e) {
      console.error('Verify failed:', e);
      setError(errorCode(e) === 'rate_limited' ? d.verify_rate_limited : d.generic_error);
    } finally {
      setBusy(false);
    }
  }

  if (justVerified) {
    return (
      <KeyboardAwareScreen backgroundColor={colors.background} contentContainerStyle={styles.content}>
        <ThemedText type="title" style={styles.title}>
          {d.verify_success_h}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {justVerified}
        </ThemedText>
        {countyNotSeeded && (
          <ThemedText type="small" themeColor="textSecondary">
            {tf(d.verify_county_not_seeded, { n: demandThreshold ?? '' })}
          </ThemedText>
        )}
        <Pressable onPress={() => router.back()} style={[styles.submitBtn, { backgroundColor: colors.evidence }]}>
          <ThemedText type="smallBold">{d.continue_btn}</ThemedText>
        </Pressable>
      </KeyboardAwareScreen>
    );
  }

  return (
    <KeyboardAwareScreen backgroundColor={colors.background} contentContainerStyle={styles.content}>
      <ThemedText type="title" style={styles.title}>
        {d.verify_title}
      </ThemedText>
      {currentResidence ? (
        <>
          <ThemedText type="small" themeColor="textSecondary">
            {tf(d.currently_verified_as, { name: currentResidence })}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {d.reverify_note}
          </ThemedText>
        </>
      ) : (
        <ThemedText type="small" themeColor="textSecondary">
          {d.unverified_note}
        </ThemedText>
      )}
      <View style={styles.inputWrap}>
        {/* Predictive autocomplete (2026-08-24, closing a real web/mobile
            parity gap -- web already had this). Falls back to a plain
            TextInput with zero third-party calls if GOOGLE_PLACES_API_KEY
            isn't configured -- verification is unaffected either way, see
            the component's own header for the full design. The
            iOS-QuickType belt-and-suspenders textContentType prop (found
            live 2026-08-22) is preserved inside that fallback path. */}
        <AddressAutocomplete
          value={address}
          onChangeText={setAddress}
          placeholder={d.address_placeholder}
          colors={colors}
          inputStyle={styles.input}
        />
        {/* Owner-requested (2026-08-23): the native placeholder disappears the
            moment typing starts, losing the format example right when it's
            most useful -- kept as a persistent hint anchored inside the
            bottom of the field instead, shown once there's real text so it
            never overlaps the native placeholder itself. pointerEvents:
            'none' (via style, not the deprecated prop) so taps here still
            focus the input underneath. */}
        {address.length > 0 && (
          <ThemedText type="small" themeColor="textSecondary" style={styles.inlineHint}>
            {d.address_placeholder}
          </ThemedText>
        )}
      </View>
      {error && (
        <ThemedText type="small" style={styles.error}>
          {error}
        </ThemedText>
      )}
      <Pressable
        disabled={busy || address.trim().length < 12}
        onPress={submit}
        style={[
          styles.submitBtn,
          { backgroundColor: busy || address.trim().length < 12 ? colors.backgroundElement : colors.evidence },
        ]}
      >
        <ThemedText type="smallBold">{d.verify_btn}</ThemedText>
      </Pressable>
      {/* Matches web's /verify, which links to /privacy right under this
          same form -- mobile had no reference to the privacy policy
          anywhere until now (2026-08-24). Also on /settings for a durable
          home outside this one moment. */}
      <ExternalLink href={`${WEB_URL}/privacy?lang=${lang}` as Href & string}>
        <ThemedText type="small" themeColor="textSecondary">
          {d.privacy_link}
        </ThemedText>
      </ExternalLink>
    </KeyboardAwareScreen>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.four, gap: Spacing.three },
  title: { marginBottom: Spacing.two },
  inputWrap: { position: 'relative' },
  input: {
    borderWidth: 1,
    borderRadius: Spacing.two,
    paddingTop: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingBottom: 34, // extra room below the typed text for inlineHint
    fontSize: 16,
  },
  inlineHint: {
    position: 'absolute',
    left: Spacing.three,
    right: Spacing.three,
    bottom: 10,
    fontSize: 12,
    pointerEvents: 'none',
  },
  error: { color: '#C0392B' },
  submitBtn: { borderRadius: Spacing.two, padding: Spacing.three, alignItems: 'center' },
});
