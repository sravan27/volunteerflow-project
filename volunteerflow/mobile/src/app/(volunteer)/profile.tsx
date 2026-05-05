// src/app/(volunteer)/profile.tsx
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { ScrollView, View, Text, StyleSheet, TouchableOpacity, TextInput, ActivityIndicator, Alert, Image, Linking } from 'react-native';
import { LogOut, Camera, FileText, Shield, Trash2 } from 'lucide-react-native';
import { router } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { useAuthStore } from '@/store/auth';
import { useProfile, useUpdateProfile, useUploadAvatar, useDeleteAccount } from '@/hooks/useProfile';
import { useBadges } from '@/hooks/useBadges';
import { colors, spacing, radius, fontSize, fontWeight } from '@vf/shared/design/tokens';
import { useBrandColors } from '@/context/BrandingContext';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const TIMES = ['Morning', 'Afternoon', 'Evening'];
const AVATAR_SIZE = 72;

const ChipButton = React.memo(function ChipButton({
  label,
  active,
  onToggle,
}: {
  label: string;
  active: boolean;
  onToggle: (label: string) => void;
}) {
  const brand = useBrandColors();
  const handlePress = useCallback(() => onToggle(label), [label, onToggle]);
  return (
    <TouchableOpacity
      style={[styles.chip, active && { backgroundColor: brand.primary['600'], borderColor: brand.primary['600'] }]}
      onPress={handlePress}
    >
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </TouchableOpacity>
  );
});

function getInitials(firstName: string, lastName: string) {
  return `${firstName?.[0] ?? ''}${lastName?.[0] ?? ''}`.toUpperCase();
}

export default function ProfileScreen() {
  const brand = useBrandColors();
  const { clearAuth } = useAuthStore();
  const { data: profile, isLoading } = useProfile();
  const { data: badges } = useBadges();
  const updateProfile = useUpdateProfile();
  const uploadAvatar = useUploadAvatar();
  const deleteAccount = useDeleteAccount();

  const handleAvatarPress = useCallback(async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission required', 'Please allow photo access in Settings.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });
    if (result.canceled) return;
    try {
      await uploadAvatar.mutateAsync(result.assets[0].uri);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : undefined;
      Alert.alert('Upload failed', message ?? 'Could not upload photo — try again');
    }
  }, [uploadAvatar]);

  const [phone, setPhone] = useState('');
  const [ecName, setEcName] = useState('');
  const [ecPhone, setEcPhone] = useState('');
  const [ecRelationship, setEcRelationship] = useState('');
  const [availDays, setAvailDays] = useState<string[]>([]);
  const [availTimes, setAvailTimes] = useState<string[]>([]);
  const [dirty, setDirty] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!profile) return;
    setPhone(profile.phone ?? '');
    setEcName(profile.emergencyContactName ?? '');
    setEcPhone(profile.emergencyContactPhone ?? '');
    setEcRelationship(profile.emergencyContactRelationship ?? '');
    setAvailDays(profile.availability?.days ?? []);
    setAvailTimes(profile.availability?.times ?? []);
  }, [profile]);

  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);

  const showToast = useCallback((msg: string) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(msg);
    toastTimer.current = setTimeout(() => setToast(null), 2500);
  }, []);

  const handleSave = async () => {
    if (updateProfile.isPending) return;
    try {
      await updateProfile.mutateAsync({
        phone,
        emergencyContactName: ecName,
        emergencyContactPhone: ecPhone,
        emergencyContactRelationship: ecRelationship,
        availability: { days: availDays, times: availTimes },
      });
      setDirty(false);
      showToast('Profile saved');
    } catch { showToast('Could not save — try again'); }
  };

  const handleLogout = useCallback(async () => {
    await clearAuth();
    router.replace('/login');
  }, [clearAuth]);

  const openLegal = useCallback((path: 'privacy' | 'terms') => {
    Linking.openURL(`https://www.volunteerflow.us/${path}`).catch(() => {
      Alert.alert('Could not open page', 'Check your internet connection and try again.');
    });
  }, []);

  const handleDeleteAccount = useCallback(() => {
    Alert.alert(
      'Delete account?',
      'This permanently deletes your VolunteerFlow account, your profile, your hours, and your participation history. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            Alert.alert(
              'Are you sure?',
              'Type-confirm not available on mobile — tap Delete one more time to permanently delete your account.',
              [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Delete forever',
                  style: 'destructive',
                  onPress: async () => {
                    try {
                      await deleteAccount.mutateAsync();
                      await clearAuth();
                      router.replace('/login');
                    } catch (err) {
                      const msg = err instanceof Error ? err.message : 'Could not delete account — try again.';
                      Alert.alert('Delete failed', msg);
                    }
                  },
                },
              ],
            );
          },
        },
      ],
    );
  }, [deleteAccount, clearAuth]);

  const toggleDay = useCallback((day: string) => {
    setDirty(true);
    setAvailDays(prev => prev.includes(day) ? prev.filter(d => d !== day) : [...prev, day]);
  }, []);

  const toggleTime = useCallback((time: string) => {
    setDirty(true);
    setAvailTimes(prev => prev.includes(time) ? prev.filter(t => t !== time) : [...prev, time]);
  }, []);

  if (isLoading) return <ActivityIndicator style={{ flex: 1 }} color={colors.primary[600]} />;
  if (!profile) return <View style={styles.center}><Text style={styles.notFound}>Could not load profile.</Text></View>;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Avatar + header */}
      <View style={styles.header}>
        <TouchableOpacity
          onPress={handleAvatarPress}
          disabled={uploadAvatar.isPending}
          style={styles.avatarContainer}
          accessibilityRole="button"
          accessibilityLabel="Change profile photo"
        >
          {profile.avatarUrl ? (
            <Image
              source={{ uri: profile.avatarUrl }}
              style={styles.avatar}
            />
          ) : (
            <View style={[styles.avatar, { backgroundColor: brand.primary['100'] }]}>
              <Text style={[styles.avatarText, { color: brand.primary['700'] }]}>{getInitials(profile.firstName, profile.lastName)}</Text>
            </View>
          )}
          {uploadAvatar.isPending && (
            <View style={styles.avatarLoadingOverlay}>
              <ActivityIndicator color="#fff" />
            </View>
          )}
          <View style={styles.cameraIconBadge}>
            <Camera size={14} color="#fff" />
          </View>
        </TouchableOpacity>
        <Text style={styles.name}>{profile.firstName} {profile.lastName}</Text>
        <Text style={styles.role}>{profile.status}</Text>
        <View style={styles.statsRow}>
          <View style={styles.stat}>
            <Text style={[styles.statValue, { color: brand.primary['600'] }]}>{profile.hoursContributed}</Text>
            <Text style={styles.statLabel}>Hours</Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.stat}>
            <Text style={styles.statValue}>{new Date(profile.joinDate).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}</Text>
            <Text style={styles.statLabel}>Joined</Text>
          </View>
        </View>
      </View>

      {/* Contact info */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Contact</Text>
        <View style={styles.card}>
          <Text style={styles.fieldLabel}>Email</Text>
          <Text style={styles.fieldValue}>{profile.email}</Text>
          <Text style={[styles.fieldLabel, { marginTop: spacing.md }]}>Phone</Text>
          <TextInput
            style={styles.input}
            value={phone}
            onChangeText={v => { setPhone(v); setDirty(true); }}
            placeholder="+1 (555) 000-0000"
            placeholderTextColor={colors.neutral[400]}
            keyboardType="phone-pad"
          />
        </View>
      </View>

      {/* Emergency contact */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Emergency Contact</Text>
        <View style={styles.card}>
          <View style={{ marginBottom: spacing.md }}>
            <Text style={styles.fieldLabel}>Name</Text>
            <TextInput
              style={styles.input}
              value={ecName}
              onChangeText={v => { setEcName(v); setDirty(true); }}
              placeholder="Full name"
              placeholderTextColor={colors.neutral[400]}
            />
          </View>
          <View style={{ marginBottom: spacing.md }}>
            <Text style={styles.fieldLabel}>Phone</Text>
            <TextInput
              style={styles.input}
              value={ecPhone}
              onChangeText={v => { setEcPhone(v); setDirty(true); }}
              placeholder="+1 (555) 000-0000"
              placeholderTextColor={colors.neutral[400]}
              keyboardType="phone-pad"
            />
          </View>
          <View style={{ marginBottom: spacing.md }}>
            <Text style={styles.fieldLabel}>Relationship</Text>
            <TextInput
              style={styles.input}
              value={ecRelationship}
              onChangeText={v => { setEcRelationship(v); setDirty(true); }}
              placeholder="e.g. Parent, Spouse"
              placeholderTextColor={colors.neutral[400]}
            />
          </View>
        </View>
      </View>

      {/* Availability */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Availability</Text>
        <View style={styles.card}>
          <Text style={styles.fieldLabel}>Days</Text>
          <View style={styles.chipRow}>
            {DAYS.map(day => (
              <ChipButton key={day} label={day} active={availDays.includes(day)} onToggle={toggleDay} />
            ))}
          </View>
          <Text style={[styles.fieldLabel, { marginTop: spacing.md }]}>Times</Text>
          <View style={styles.chipRow}>
            {TIMES.map(time => (
              <ChipButton key={time} label={time} active={availTimes.includes(time)} onToggle={toggleTime} />
            ))}
          </View>
        </View>
      </View>

      {/* Badges */}
      {(badges ?? []).length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Badges</Text>
          <View style={styles.badgeGrid}>
            {(badges ?? []).map(badge => (
              <View key={badge.id} style={[styles.badgeCard, { borderColor: badge.color }]}>
                <Text style={styles.badgeIcon}>{badge.icon}</Text>
                <Text style={styles.badgeName} numberOfLines={2}>{badge.name}</Text>
                <Text style={styles.badgeDate}>{new Date(badge.issuedAt).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}</Text>
              </View>
            ))}
          </View>
        </View>
      )}

      {/* Save button — only shown when dirty */}
      {dirty && (
        <TouchableOpacity style={[styles.saveBtn, { backgroundColor: brand.primary['600'] }, updateProfile.isPending && styles.btnDisabled]} onPress={handleSave} disabled={updateProfile.isPending}>
          <Text style={styles.saveBtnText}>{updateProfile.isPending ? 'Saving…' : 'Save Changes'}</Text>
        </TouchableOpacity>
      )}

      {/* Legal */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Legal</Text>
        <View style={styles.card}>
          <TouchableOpacity
            style={styles.legalRow}
            onPress={() => openLegal('privacy')}
            accessibilityRole="button"
            accessibilityLabel="Open privacy policy"
          >
            <Shield size={18} color={colors.neutral[600]} />
            <Text style={styles.legalRowText}>Privacy Policy</Text>
          </TouchableOpacity>
          <View style={styles.legalDivider} />
          <TouchableOpacity
            style={styles.legalRow}
            onPress={() => openLegal('terms')}
            accessibilityRole="button"
            accessibilityLabel="Open terms of service"
          >
            <FileText size={18} color={colors.neutral[600]} />
            <Text style={styles.legalRowText}>Terms of Service</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Logout */}
      <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout} accessibilityRole="button">
        <LogOut size={18} color={colors.danger[600]} />
        <Text style={styles.logoutText}>Sign Out</Text>
      </TouchableOpacity>

      {/* Delete account — required by Apple App Store and Google Play for apps that create accounts */}
      <TouchableOpacity
        style={styles.deleteBtn}
        onPress={handleDeleteAccount}
        disabled={deleteAccount.isPending}
        accessibilityRole="button"
        accessibilityLabel="Permanently delete my account"
      >
        <Trash2 size={16} color={colors.danger[700]} />
        <Text style={styles.deleteText}>{deleteAccount.isPending ? 'Deleting…' : 'Delete my account'}</Text>
      </TouchableOpacity>

      {toast && <View style={styles.toast}><Text style={styles.toastText}>{toast}</Text></View>}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container:      { flex: 1, backgroundColor: colors.neutral[100] },
  content:        { padding: spacing.md, gap: spacing.lg, paddingBottom: spacing.xl * 2 },
  center:         { flex: 1, justifyContent: 'center', alignItems: 'center' },
  notFound:       { color: colors.neutral[400] },
  header:         { alignItems: 'center', backgroundColor: '#fff', borderRadius: radius.xl, padding: spacing.lg },
  avatarContainer:      { position: 'relative', marginBottom: spacing.sm },
  avatar:         { width: AVATAR_SIZE, height: AVATAR_SIZE, borderRadius: AVATAR_SIZE / 2, backgroundColor: colors.primary[100], justifyContent: 'center', alignItems: 'center' },
  avatarLoadingOverlay: { position: 'absolute', top: 0, left: 0, width: AVATAR_SIZE, height: AVATAR_SIZE, borderRadius: AVATAR_SIZE / 2, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', alignItems: 'center' },
  cameraIconBadge:      { position: 'absolute', bottom: 0, right: 0, width: 24, height: 24, borderRadius: 9999, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', alignItems: 'center' },
  avatarText:     { fontSize: fontSize['2xl'], fontWeight: fontWeight.bold, color: colors.primary[700] },
  name:           { fontSize: fontSize.xl, fontWeight: fontWeight.bold, color: colors.neutral[900] },
  role:           { fontSize: fontSize.sm, color: colors.neutral[500], textTransform: 'capitalize', marginTop: 4 },
  statsRow:       { flexDirection: 'row', marginTop: spacing.md, gap: spacing.xl },
  stat:           { alignItems: 'center' },
  statValue:      { fontSize: fontSize.lg, fontWeight: fontWeight.bold, color: colors.primary[600] },
  statLabel:      { fontSize: fontSize.xs, color: colors.neutral[400], marginTop: 2 },
  statDivider:    { width: 1, backgroundColor: colors.neutral[200] },
  section:        { gap: spacing.sm },
  sectionTitle:   { fontSize: fontSize.base, fontWeight: fontWeight.semibold, color: colors.neutral[900] },
  card:           { backgroundColor: '#fff', borderRadius: radius.lg, padding: spacing.md },
  fieldLabel:     { fontSize: fontSize.xs, fontWeight: fontWeight.semibold, color: colors.neutral[500], textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 },
  fieldValue:     { fontSize: fontSize.base, color: colors.neutral[700] },
  input:          { borderWidth: 1, borderColor: colors.neutral[300], borderRadius: radius.md, padding: spacing.md, fontSize: fontSize.base, color: colors.neutral[900] },
  chipRow:        { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: 4 },
  chip:           { borderWidth: 1.5, borderColor: colors.neutral[300], borderRadius: radius.full, paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  chipActive:     { backgroundColor: colors.primary[600], borderColor: colors.primary[600] },
  chipText:       { fontSize: fontSize.sm, color: colors.neutral[600] },
  chipTextActive: { color: '#fff', fontWeight: fontWeight.semibold },
  badgeGrid:      { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  badgeCard:      { width: '30%', borderWidth: 2, borderRadius: radius.lg, padding: spacing.sm, alignItems: 'center', backgroundColor: '#fff', gap: 4 },
  badgeIcon:      { fontSize: 28 },
  badgeName:      { fontSize: fontSize.xs, fontWeight: fontWeight.semibold, color: colors.neutral[800], textAlign: 'center' },
  badgeDate:      { fontSize: 10, color: colors.neutral[400] },
  saveBtn:        { backgroundColor: colors.primary[600], borderRadius: radius.md, padding: spacing.md, alignItems: 'center' },
  btnDisabled:    { opacity: 0.6 },
  saveBtnText:    { color: '#fff', fontWeight: fontWeight.semibold, fontSize: fontSize.base },
  logoutBtn:      { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.danger[50] },
  logoutText:     { color: colors.danger[600], fontWeight: fontWeight.semibold },
  legalRow:       { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm },
  legalRowText:   { fontSize: fontSize.sm, color: colors.neutral[800], fontWeight: fontWeight.medium },
  legalDivider:   { height: 1, backgroundColor: colors.neutral[200] },
  deleteBtn:      { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs, padding: spacing.sm, marginTop: spacing.sm },
  deleteText:     { color: colors.danger[700], fontWeight: fontWeight.medium, fontSize: fontSize.sm, textDecorationLine: 'underline' },
  toast:          { position: 'absolute', bottom: spacing.xl, left: spacing.xl, right: spacing.xl, backgroundColor: colors.neutral[900], borderRadius: radius.lg, padding: spacing.md, alignItems: 'center' },
  toastText:      { color: '#fff', fontSize: fontSize.sm },
});
