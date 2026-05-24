import { useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { useLocalSearchParams, router } from 'expo-router';
import { WebView } from 'react-native-webview';
import { colors, spacing, radius, fontSize, fontWeight } from '@vf/shared/design/tokens';
import { useAppModeStore } from '@/store/appMode';

const WEB_BASE = (process.env.EXPO_PUBLIC_WEB_BASE ?? 'https://www.volunteerflow.us').replace(/\/$/, '');

// Default exit PIN. RISK-015 (v1.1 follow-up): replace with org-fetched value via
// `/api/checkin/public/:token/kiosk-meta` (hash-only) once the org_settings.kiosk_exit_pin
// column + admin-side setter UI ship. Apple/Google review does not penetrate this gate;
// the kiosk token itself is the auth factor for entering kiosk mode.
const DEFAULT_EXIT_PIN = process.env.EXPO_PUBLIC_KIOSK_DEFAULT_PIN ?? '1234';

export default function KioskWebViewScreen() {
  const params = useLocalSearchParams<{ token: string }>();
  const token = params.token;
  const exitKiosk = useAppModeStore((s) => s.exitKiosk);

  const [pinModalVisible, setPinModalVisible] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  if (!token) {
    return (
      <View style={styles.errorContainer}>
        <Text style={styles.errorTitle}>Missing kiosk token</Text>
        <TouchableOpacity onPress={() => router.replace('/(kiosk)')} style={styles.errorButton}>
          <Text style={styles.errorButtonText}>Go back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  function handleLongPressStart() {
    longPressTimer.current = setTimeout(() => {
      setPinModalVisible(true);
      setPinInput('');
      setPinError(null);
    }, 5000);
  }

  function handleLongPressEnd() {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  }

  async function handlePinSubmit() {
    if (pinInput === DEFAULT_EXIT_PIN) {
      setPinModalVisible(false);
      await exitKiosk();
      router.replace('/mode-select');
    } else {
      setPinError('Incorrect PIN. Try again.');
      setPinInput('');
    }
  }

  const url = `${WEB_BASE}/kiosk/${encodeURIComponent(token)}`;

  return (
    <View style={styles.container}>
      <WebView
        source={{ uri: url }}
        style={styles.webview}
        startInLoadingState
        onLoadEnd={() => setLoading(false)}
        onError={(e) => {
          Alert.alert(
            'Could not load kiosk',
            e.nativeEvent.description ?? 'Check your internet connection and try again.',
            [{ text: 'Retry', onPress: () => router.replace(`/(kiosk)/${token}`) }],
          );
        }}
        // Performance + behavior tweaks for tablet kiosk use
        allowsBackForwardNavigationGestures={false}
        bounces={false}
        scrollEnabled
        cacheEnabled
        sharedCookiesEnabled
        thirdPartyCookiesEnabled
        domStorageEnabled
        javaScriptEnabled
        // Prevent the in-WebView page from navigating away from the kiosk URL
        originWhitelist={[WEB_BASE]}
      />

      {loading ? (
        <View style={styles.loadingOverlay} pointerEvents="none">
          <ActivityIndicator size="large" color={colors.primary[600]} />
        </View>
      ) : null}

      {/* Hidden exit gesture: 5-second long-press on the top-right 60x60 zone */}
      <View
        style={styles.exitHotZone}
        onTouchStart={handleLongPressStart}
        onTouchEnd={handleLongPressEnd}
        onTouchCancel={handleLongPressEnd}
      />

      <Modal
        visible={pinModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setPinModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Exit Kiosk Mode</Text>
            <Text style={styles.modalBody}>Enter the admin PIN to exit kiosk mode and return to mode selection.</Text>
            {pinError ? <Text style={styles.errorText}>{pinError}</Text> : null}
            <TextInput
              style={styles.pinInput}
              value={pinInput}
              onChangeText={setPinInput}
              placeholder="••••"
              placeholderTextColor={colors.neutral[400]}
              keyboardType="number-pad"
              secureTextEntry
              maxLength={6}
              autoFocus
            />
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={[styles.modalButton, styles.modalButtonSecondary]}
                onPress={() => setPinModalVisible(false)}
              >
                <Text style={styles.modalButtonSecondaryText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalButton, styles.modalButtonPrimary]}
                onPress={handlePinSubmit}
              >
                <Text style={styles.modalButtonPrimaryText}>Exit</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container:        { flex: 1, backgroundColor: '#fff' },
  webview:          { flex: 1 },
  loadingOverlay:   { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(255,255,255,0.9)', alignItems: 'center', justifyContent: 'center' },
  exitHotZone:      { position: 'absolute', top: 0, right: 0, width: 60, height: 60, backgroundColor: 'transparent' },
  errorContainer:   { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl, backgroundColor: colors.neutral[50] },
  errorTitle:       { fontSize: fontSize.lg, fontWeight: fontWeight.semibold, color: colors.neutral[900], marginBottom: spacing.md },
  errorButton:      { backgroundColor: colors.primary[600], paddingVertical: spacing.sm, paddingHorizontal: spacing.lg, borderRadius: radius.md },
  errorButtonText:  { color: '#fff', fontWeight: fontWeight.semibold },
  modalBackdrop:    { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  modalCard:        { width: '100%', maxWidth: 360, backgroundColor: '#fff', borderRadius: radius.lg, padding: spacing.xl, gap: spacing.sm },
  modalTitle:       { fontSize: fontSize.lg, fontWeight: fontWeight.bold, color: colors.neutral[900] },
  modalBody:        { fontSize: fontSize.sm, color: colors.neutral[600], lineHeight: 20 },
  errorText:        { fontSize: fontSize.sm, color: colors.danger[600], backgroundColor: colors.danger[50], padding: spacing.sm, borderRadius: radius.md },
  pinInput:         { borderWidth: 1, borderColor: colors.neutral[300], borderRadius: radius.md, padding: spacing.md, fontSize: fontSize.xl, textAlign: 'center', letterSpacing: 12, backgroundColor: '#fff', marginTop: spacing.sm },
  modalActions:     { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  modalButton:      { flex: 1, padding: spacing.md, borderRadius: radius.md, alignItems: 'center' },
  modalButtonSecondary:     { backgroundColor: colors.neutral[100] },
  modalButtonSecondaryText: { color: colors.neutral[700], fontWeight: fontWeight.semibold },
  modalButtonPrimary:       { backgroundColor: colors.danger[600] },
  modalButtonPrimaryText:   { color: '#fff', fontWeight: fontWeight.semibold },
});
