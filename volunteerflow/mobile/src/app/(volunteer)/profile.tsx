import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import { LogOut, Mail, User } from 'lucide-react-native';
import { router } from 'expo-router';
import { useAuthStore } from '@/store/auth';
import { colors, spacing, radius, fontSize, fontWeight } from '@vf/shared/design/tokens';
import { formatName } from '@vf/shared/utils/format';

export default function ProfileScreen() {
  const { user, clearAuth } = useAuthStore();

  async function handleLogout() {
    await clearAuth();
    router.replace('/login');
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.avatar}>
        <User size={40} color={colors.primary[600]} />
      </View>

      {user ? (
        <>
          <Text style={styles.name}>{formatName(user.firstName, user.lastName)}</Text>
          <Text style={styles.role}>{user.role}</Text>

          <View style={styles.card}>
            <View style={styles.row}>
              <Mail size={16} color={colors.neutral[400]} />
              <Text style={styles.detail}>{user.email}</Text>
            </View>
          </View>
        </>
      ) : null}

      <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout} accessibilityRole="button">
        <LogOut size={18} color={colors.danger[600]} />
        <Text style={styles.logoutText}>Sign Out</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container:  { flex: 1, backgroundColor: colors.neutral[100] },
  content:    { padding: spacing.xl, alignItems: 'center' },
  avatar:     { width: 80, height: 80, borderRadius: 40, backgroundColor: colors.primary[50], justifyContent: 'center', alignItems: 'center', marginBottom: spacing.md },
  name:       { fontSize: fontSize.xl, fontWeight: fontWeight.bold, color: colors.neutral[900] },
  role:       { fontSize: fontSize.sm, color: colors.neutral[500], textTransform: 'capitalize', marginTop: 4, marginBottom: spacing.lg },
  card:       { backgroundColor: '#fff', borderRadius: radius.lg, padding: spacing.lg, width: '100%', gap: spacing.md },
  row:        { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  detail:     { fontSize: fontSize.base, color: colors.neutral[700] },
  logoutBtn:  { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.xl, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.danger[50] },
  logoutText: { color: colors.danger[600], fontSize: fontSize.base, fontWeight: fontWeight.semibold },
});
