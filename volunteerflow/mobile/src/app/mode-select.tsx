import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { router } from 'expo-router';
import { Users, Tablet } from 'lucide-react-native';
import { colors, spacing, radius, fontSize, fontWeight } from '@vf/shared/design/tokens';
import { useAppModeStore } from '@/store/appMode';

export default function ModeSelectScreen() {
  const setMode = useAppModeStore((s) => s.setMode);

  async function pickVolunteer() {
    await setMode('volunteer');
    router.replace('/login');
  }

  async function pickKiosk() {
    await setMode('kiosk');
    router.replace('/(kiosk)');
  }

  return (
    <View style={styles.container}>
      <Text style={styles.brand}>VolunteerFlow</Text>
      <Text style={styles.tagline}>Choose how you'll use this device</Text>

      <View style={styles.cards}>
        <TouchableOpacity
          style={styles.card}
          onPress={pickVolunteer}
          accessibilityRole="button"
          accessibilityLabel="Sign in as a volunteer"
        >
          <View style={[styles.iconWrap, { backgroundColor: colors.primary[50] }]}>
            <Users color={colors.primary[600]} size={28} />
          </View>
          <Text style={styles.cardTitle}>I'm a volunteer</Text>
          <Text style={styles.cardBody}>Sign in with your VolunteerFlow account to view shifts, log hours, and complete training.</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.card}
          onPress={pickKiosk}
          accessibilityRole="button"
          accessibilityLabel="Set up this device as an event kiosk"
        >
          <View style={[styles.iconWrap, { backgroundColor: '#ecfdf5' }]}>
            <Tablet color="#059669" size={28} />
          </View>
          <Text style={styles.cardTitle}>Set up as kiosk</Text>
          <Text style={styles.cardBody}>Mount this device at an event for volunteers to check in. You'll need your organization's kiosk token.</Text>
        </TouchableOpacity>
      </View>

      <Text style={styles.footnote}>You can change this later by long-pressing the logo for 5 seconds in kiosk mode, or by signing out as a volunteer.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container:  { flex: 1, padding: spacing.xl, backgroundColor: colors.neutral[50], justifyContent: 'center' },
  brand:      { fontSize: fontSize['3xl'], fontWeight: fontWeight.bold, color: colors.neutral[900], textAlign: 'center' },
  tagline:    { fontSize: fontSize.base, color: colors.neutral[500], textAlign: 'center', marginTop: spacing.xs, marginBottom: spacing.xl },
  cards:      { gap: spacing.md },
  card:       { backgroundColor: '#fff', borderRadius: radius.lg, padding: spacing.lg, borderWidth: 1, borderColor: colors.neutral[200] },
  iconWrap:   { width: 56, height: 56, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.md },
  cardTitle:  { fontSize: fontSize.lg, fontWeight: fontWeight.semibold, color: colors.neutral[900], marginBottom: spacing.xs },
  cardBody:   { fontSize: fontSize.sm, color: colors.neutral[600], lineHeight: 20 },
  footnote:   { fontSize: fontSize.xs, color: colors.neutral[400], textAlign: 'center', marginTop: spacing.xl, paddingHorizontal: spacing.md },
});
