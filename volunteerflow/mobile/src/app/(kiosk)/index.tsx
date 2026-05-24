import { useEffect, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import { router } from 'expo-router';
import { QrCode } from 'lucide-react-native';
import { colors, spacing, radius, fontSize, fontWeight } from '@vf/shared/design/tokens';
import { useAppModeStore } from '@/store/appMode';

export default function KioskTokenEntryScreen() {
  const [token, setToken] = useState('');
  const [error, setError] = useState<string | null>(null);
  const setKioskToken = useAppModeStore((s) => s.setKioskToken);
  const existingToken = useAppModeStore((s) => s.kioskToken);
  const exitKiosk = useAppModeStore((s) => s.exitKiosk);

  useEffect(() => {
    if (existingToken) {
      router.replace(`/(kiosk)/${existingToken}`);
    }
  }, [existingToken]);

  async function handleSubmit() {
    const trimmed = token.trim();
    if (!trimmed) {
      setError('Enter a kiosk token to continue.');
      return;
    }
    const match = trimmed.match(/\/kiosk\/([^/?#]+)/);
    const finalToken = match ? match[1] : trimmed;
    await setKioskToken(finalToken);
    router.replace(`/(kiosk)/${finalToken}`);
  }

  async function handleSwitchMode() {
    await exitKiosk();
    router.replace('/mode-select');
  }

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <View style={styles.iconWrap}>
          <QrCode color="#059669" size={28} />
        </View>

        <Text style={styles.title}>Kiosk Portal</Text>
        <Text style={styles.subtitle}>
          Enter your organization's kiosk token or paste the full kiosk URL.
          Find it in your VolunteerFlow dashboard under Portal &rarr; Kiosk.
        </Text>

        {error ? <Text style={styles.errorText}>{error}</Text> : null}

        <TextInput
          style={styles.input}
          placeholder="Kiosk token or URL"
          placeholderTextColor={colors.neutral[400]}
          value={token}
          onChangeText={setToken}
          autoCapitalize="none"
          autoCorrect={false}
          autoFocus
        />

        <TouchableOpacity
          style={styles.button}
          onPress={handleSubmit}
          accessibilityRole="button"
          accessibilityLabel="Open kiosk"
        >
          <Text style={styles.buttonText}>Open Kiosk</Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={handleSwitchMode}
          accessibilityRole="button"
          accessibilityLabel="Switch to volunteer sign-in"
        >
          <Text style={styles.switchLink}>Switch to volunteer sign-in</Text>
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex:        { flex: 1, backgroundColor: colors.neutral[50] },
  container:   { flexGrow: 1, justifyContent: 'center', padding: spacing.xl, gap: spacing.sm },
  iconWrap:    { width: 56, height: 56, borderRadius: radius.md, backgroundColor: '#ecfdf5', alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start', marginBottom: spacing.md },
  title:       { fontSize: fontSize['2xl'], fontWeight: fontWeight.bold, color: colors.neutral[900] },
  subtitle:    { fontSize: fontSize.sm, color: colors.neutral[500], lineHeight: 20, marginBottom: spacing.md },
  errorText:   { fontSize: fontSize.sm, color: colors.danger[600], backgroundColor: colors.danger[50], padding: spacing.sm, borderRadius: radius.md },
  input:       { borderWidth: 1, borderColor: colors.neutral[300], borderRadius: radius.md, padding: spacing.md, fontSize: fontSize.base, color: colors.neutral[900], backgroundColor: '#fff' },
  button:      { backgroundColor: '#059669', borderRadius: radius.md, padding: spacing.md, alignItems: 'center', marginTop: spacing.sm },
  buttonText:  { color: '#fff', fontSize: fontSize.base, fontWeight: fontWeight.semibold },
  switchLink:  { color: colors.primary[600], fontSize: fontSize.sm, textAlign: 'center', marginTop: spacing.lg, fontWeight: fontWeight.medium },
});
