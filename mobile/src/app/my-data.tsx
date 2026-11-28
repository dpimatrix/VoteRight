import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ExternalLink } from '@/components/external-link';
import { ThemedText } from '@/components/themed-text';
import { WEB_URL } from '@/constants/Config';
import { Colors, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useLanguagePreference } from '@/hooks/language-preference';
import { serverMessage, t, tf } from '@/lib/i18n';
import { unregisterPushToken } from '@/lib/pushNotifications';
import { errorCode, get, post, resetIdentity } from '@/services/api';

/* Privacy & my data (audit 2026-11-28, mobile H3 and H1).

   Before this screen existed the app had no way to ask for deletion, and its
   only privacy entry point opened the website in an in-app browser sheet.
   That sheet has its own cookies, so a deletion request made there was filed
   against a brand-new, EMPTY web identity: the request page said "Request
   received" while everything this app had stored stayed exactly where it
   was. Apple (guideline 5.1.1(v)) and Google Play both also require that an
   app which creates an identity lets the person start deleting it from
   inside the app.

   Requests made here are sent with this install's own session header, so
   they land on the identity that actually holds the data. Deletion is
   carried out by staff within the statutory period (MODPA: 45 days), not
   instantly -- the same process as the web form -- and this screen shows
   the request's status.

   "Sign out of this device" is separate and immediate: it ends this
   device's session on the server and removes the session id, signing key
   and push registration from the phone. It deletes nothing on the server. */

interface PrivacyRequest {
  id: string;
  request_type: string;
  status: string;
  received: string;
  due: string;
  resolved: string | null;
  resolution_note: string | null;
}

export default function MyDataScreen() {
  const router = useRouter();
  const scheme = useColorScheme();
  const colors = Colors[scheme];
  const { lang } = useLanguagePreference();
  const d = t(lang);

  const [requests, setRequests] = useState<PrivacyRequest[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [contact, setContact] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const res = await get<{ requests: PrivacyRequest[] }>('/api/privacy');
      setRequests(res.requests);
    } catch (e) {
      console.error('Privacy requests load failed:', e);
      setRequests([]);
      setLoadError(serverMessage(errorCode(e), d));
    }
  }, [d]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const TYPE_LABEL: Record<string, string> = {
    access: d.mydata_type_access,
    portability: d.mydata_type_access,
    deletion: d.mydata_type_deletion,
    correction: d.mydata_type_correction,
    appeal: d.mydata_type_appeal,
  };
  const STATUS_LABEL: Record<string, string> = {
    received: d.mydata_status_received,
    in_progress: d.mydata_status_in_progress,
    completed: d.mydata_status_completed,
    denied: d.mydata_status_denied,
  };

  async function submit(type: 'access' | 'deletion') {
    setBusy(true);
    setMessage(null);
    try {
      await post('/api/privacy', { type, contact: contact.trim() || undefined });
      setMessage(type === 'deletion' ? d.mydata_deletion_sent : d.mydata_access_sent);
      await load();
    } catch (e) {
      console.error('Privacy request failed:', e);
      setMessage(serverMessage(errorCode(e), d));
    } finally {
      setBusy(false);
    }
  }

  function confirmDeletion() {
    Alert.alert(d.mydata_delete_confirm_h, d.mydata_delete_confirm_body, [
      { text: d.mydata_cancel, style: 'cancel' },
      { text: d.mydata_delete_btn, style: 'destructive', onPress: () => void submit('deletion') },
    ]);
  }

  function confirmSignOut() {
    Alert.alert(d.mydata_signout_confirm_h, d.mydata_signout_confirm_body, [
      { text: d.mydata_cancel, style: 'cancel' },
      {
        text: d.mydata_signout_btn,
        style: 'destructive',
        onPress: async () => {
          setBusy(true);
          try {
            // While the old identity can still authenticate: stop its pushes
            // reaching this phone. Then end the session and clear the device.
            await unregisterPushToken();
            await resetIdentity();
            router.replace('/' as Href);
          } finally {
            setBusy(false);
          }
        },
      },
    ]);
  }

  const openDeletion = requests?.some((r) => r.request_type === 'deletion' && (r.status === 'received' || r.status === 'in_progress'));

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]} edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <ThemedText type="small" themeColor="textSecondary">
          {d.mydata_intro}
        </ThemedText>

        <ThemedText type="smallBold">{d.mydata_requests_h}</ThemedText>
        {requests === null ? (
          <ActivityIndicator />
        ) : requests.length === 0 ? (
          <ThemedText type="small" themeColor="textSecondary">
            {loadError ?? d.mydata_requests_none}
          </ThemedText>
        ) : (
          requests.map((r) => (
            <View key={r.id} style={[styles.card, { backgroundColor: colors.backgroundElement }]}>
              <ThemedText type="smallBold">
                {TYPE_LABEL[r.request_type] ?? r.request_type} · {STATUS_LABEL[r.status] ?? r.status}
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {r.resolved
                  ? tf(d.mydata_request_resolved, { received: r.received, resolved: r.resolved })
                  : tf(d.mydata_request_due, { received: r.received, due: r.due })}
              </ThemedText>
              {r.resolution_note && <ThemedText type="small">{r.resolution_note}</ThemedText>}
            </View>
          ))
        )}

        <ThemedText type="smallBold">{d.mydata_actions_h}</ThemedText>
        <TextInput
          value={contact}
          onChangeText={setContact}
          placeholder={d.mydata_contact_ph}
          placeholderTextColor={colors.textSecondary}
          autoCapitalize="none"
          keyboardType="email-address"
          maxLength={200}
          style={[styles.input, { borderColor: colors.textSecondary, color: colors.text }]}
        />
        <ThemedText type="small" themeColor="textSecondary">
          {d.mydata_contact_note}
        </ThemedText>

        <Pressable disabled={busy} onPress={() => void submit('access')} style={[styles.btn, { backgroundColor: colors.backgroundElement }]}>
          <ThemedText type="smallBold">{d.mydata_access_btn}</ThemedText>
        </Pressable>
        <Pressable
          disabled={busy || openDeletion}
          onPress={confirmDeletion}
          style={[styles.btn, { backgroundColor: colors.backgroundElement, opacity: openDeletion ? 0.5 : 1 }]}
        >
          <ThemedText type="smallBold">{openDeletion ? d.mydata_delete_pending : d.mydata_delete_btn}</ThemedText>
        </Pressable>
        <ThemedText type="small" themeColor="textSecondary">
          {d.mydata_delete_note}
        </ThemedText>
        {message && (
          <ThemedText type="small" accessibilityRole="alert">
            {message}
          </ThemedText>
        )}

        <ThemedText type="smallBold">{d.mydata_device_h}</ThemedText>
        <Pressable disabled={busy} onPress={confirmSignOut} style={[styles.btn, { backgroundColor: colors.backgroundElement }]}>
          <ThemedText type="smallBold">{d.mydata_signout_btn}</ThemedText>
        </Pressable>
        <ThemedText type="small" themeColor="textSecondary">
          {d.mydata_signout_note}
        </ThemedText>

        <ExternalLink href={`${WEB_URL}/privacy?lang=${lang}` as Href & string} style={[styles.btn, { backgroundColor: colors.backgroundElement }]}>
          <ThemedText type="small">{d.privacy_link}</ThemedText>
        </ExternalLink>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  content: { padding: Spacing.four, gap: Spacing.three },
  card: { borderRadius: Spacing.two, padding: Spacing.three, gap: Spacing.half },
  btn: { borderRadius: Spacing.two, padding: Spacing.three, alignItems: 'center' },
  input: { borderWidth: 1, borderRadius: Spacing.two, padding: Spacing.three },
});
