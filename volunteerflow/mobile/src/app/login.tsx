import { useState } from 'react';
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
import { createAuthApi } from '@vf/shared/api/auth';
import { validateEmail, validateRequired } from '@vf/shared/utils/validate';
import { colors, spacing, radius, fontSize, fontWeight } from '@vf/shared/design/tokens';
import { mobileFetcher } from '@/lib/fetcher';
import { useAuthStore } from '@/store/auth';
import { useAppModeStore } from '@/store/appMode';

const authApi = createAuthApi(mobileFetcher);

export default function LoginScreen() {
  const [email, setEmail]       = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState<string | null>(null);
  const setAuth = useAuthStore((s) => s.setAuth);
  const exitMode = useAppModeStore((s) => s.exitKiosk);

  async function handleLogin() {
    const emailErr = validateEmail(email);
    const passErr  = validateRequired(password, 'Password');
    if (emailErr || passErr) {
      setError(emailErr ?? passErr);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const result = await authApi.portalLogin(email, password);
      await setAuth(result.token, result.user);
      router.replace('/(volunteer)/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid email or password.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <View style={styles.card}>
          <Text style={styles.title}>VolunteerFlow</Text>
          <Text style={styles.subtitle}>Sign in to your account</Text>

          {error ? <Text style={styles.errorText}>{error}</Text> : null}

          <TextInput
            style={styles.input}
            placeholder="Email address"
            placeholderTextColor={colors.neutral[400]}
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            keyboardType="email-address"
            autoComplete="email"
            textContentType="emailAddress"
          />
          <TextInput
            style={styles.input}
            placeholder="Password"
            placeholderTextColor={colors.neutral[400]}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="password"
            textContentType="password"
          />

          <TouchableOpacity
            style={[styles.button, loading && styles.buttonDisabled]}
            onPress={handleLogin}
            disabled={loading}
            accessibilityRole="button"
            accessibilityLabel="Sign in"
          >
            <Text style={styles.buttonText}>{loading ? 'Signing in\u2026' : 'Sign In'}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={async () => {
              await exitMode();
              router.replace('/mode-select');
            }}
            accessibilityRole="button"
            accessibilityLabel="Set up this device as a kiosk instead"
          >
            <Text style={styles.kioskLink}>Set up as a kiosk instead</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex:           { flex: 1, backgroundColor: colors.neutral[50] },
  container:      { flexGrow: 1, justifyContent: 'center', padding: spacing.xl },
  card:           { gap: spacing.md },
  title:          { fontSize: fontSize['3xl'], fontWeight: fontWeight.bold, color: colors.neutral[900], textAlign: 'center' },
  subtitle:       { fontSize: fontSize.base, color: colors.neutral[500], textAlign: 'center', marginBottom: spacing.sm },
  errorText:      { fontSize: fontSize.sm, color: colors.danger[600], backgroundColor: colors.danger[50], padding: spacing.sm, borderRadius: radius.md },
  input:          { borderWidth: 1, borderColor: colors.neutral[300], borderRadius: radius.md, padding: spacing.md, fontSize: fontSize.base, color: colors.neutral[900], backgroundColor: '#fff' },
  button:         { backgroundColor: colors.primary[600], borderRadius: radius.md, padding: spacing.md, alignItems: 'center', marginTop: spacing.sm },
  buttonDisabled: { opacity: 0.6 },
  buttonText:     { color: '#fff', fontSize: fontSize.base, fontWeight: fontWeight.semibold },
  kioskLink:      { color: colors.primary[600], fontSize: fontSize.sm, textAlign: 'center', marginTop: spacing.lg, fontWeight: fontWeight.medium },
});
