// src/app/(volunteer)/waivers.tsx
import React, { useState, useRef, useEffect, useCallback } from 'react';
import { View, FlatList, Text, StyleSheet, TouchableOpacity, Modal, ScrollView, ActivityIndicator, Alert } from 'react-native';
import { CheckCircle, FileText } from 'lucide-react-native';
import { useWaivers, useSignWaiver } from '@/hooks/useWaivers';
import { SignaturePad } from '@/components/SignaturePad';
import { colors, spacing, radius, fontSize, fontWeight } from '@vf/shared/design/tokens';
import { useBrandColors } from '@/context/BrandingContext';
import type { PortalWaiver } from '@/hooks/useWaivers';

interface WaiverRowProps {
  item: PortalWaiver;
  onPress: (item: PortalWaiver) => void;
}

const WaiverRow = React.memo(function WaiverRow({ item, onPress }: WaiverRowProps) {
  return (
    <TouchableOpacity style={[styles.card, item.signed && styles.cardSigned]} onPress={() => onPress(item)}>
      <View style={styles.cardRow}>
        <FileText size={20} color={item.signed ? colors.success[500] : item.isRequired ? colors.danger[500] : colors.neutral[400]} />
        <View style={styles.cardInfo}>
          <Text style={styles.cardTitle}>{item.name}</Text>
          {item.isRequired && !item.signed && <Text style={styles.requiredLabel}>Required</Text>}
          {item.signed && <Text style={styles.signedLabel}>Signed {item.signedAt ? new Date(item.signedAt).toLocaleDateString() : ''}</Text>}
        </View>
        {item.signed && <CheckCircle size={20} color={colors.success[500]} />}
      </View>
    </TouchableOpacity>
  );
});

export default function WaiversScreen() {
  const brand = useBrandColors();
  const { data: waivers, isLoading, refetch, isRefetching } = useWaivers();
  const signWaiver = useSignWaiver();

  const [selected, setSelected] = useState<PortalWaiver | null>(null);
  const [signatureData, setSignatureData] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = (msg: string) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(msg);
    toastTimer.current = setTimeout(() => setToast(null), 2500);
  };
  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);

  const handleRowPress = useCallback((item: PortalWaiver) => {
    setSelected(item);
    setSignatureData('');
  }, []);

  const handleSign = async () => {
    if (!selected) return;
    if (signWaiver.isPending) return;
    if (selected.requireSignature && !signatureData) { Alert.alert('Signature required', 'Please enter your full name to sign.'); return; }
    try {
      await signWaiver.mutateAsync({ id: selected.id, signatureData });
      showToast('Waiver signed');
      setSelected(null); setSignatureData('');
    } catch { showToast('Could not sign waiver — try again'); }
  };

  const sorted = [...(waivers ?? [])].sort((a, b) => {
    if (a.isRequired && !a.signed && (b.signed || !b.isRequired)) return -1;
    if (b.isRequired && !b.signed && (a.signed || !a.isRequired)) return 1;
    return 0;
  });

  return (
    <View style={styles.container}>
      {isLoading ? (
        <ActivityIndicator style={{ marginTop: spacing.xl }} color={brand.primary['600']} />
      ) : (
        <FlatList
          data={sorted}
          keyExtractor={w => w.id}
          contentContainerStyle={styles.list}
          onRefresh={refetch}
          refreshing={isRefetching}
          ListHeaderComponent={<Text style={styles.heading}>Waivers</Text>}
          ListEmptyComponent={<Text style={styles.empty}>No waivers to review.</Text>}
          renderItem={({ item }) => <WaiverRow item={item} onPress={handleRowPress} />}
        />
      )}

      <Modal visible={!!selected} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setSelected(null)}>
        {selected && (
          <View style={styles.modal}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{selected.name}</Text>
              <TouchableOpacity onPress={() => setSelected(null)}>
                <Text style={[styles.closeLink, { color: brand.primary['600'] }]}>Close</Text>
              </TouchableOpacity>
            </View>
            <ScrollView style={styles.waiverContent} contentContainerStyle={{ padding: spacing.md }}>
              <Text style={styles.waiverText}>{selected.content}</Text>
            </ScrollView>
            {!selected.signed && (
              <View style={styles.signingSection}>
                {selected.requireSignature && <SignaturePad onChange={setSignatureData} />}
                <TouchableOpacity style={[styles.signBtn, { backgroundColor: brand.primary['600'] }, signWaiver.isPending && styles.btnDisabled]} onPress={handleSign} disabled={signWaiver.isPending}>
                  <Text style={styles.signBtnText}>{signWaiver.isPending ? 'Signing\u2026' : 'I Agree & Sign'}</Text>
                </TouchableOpacity>
              </View>
            )}
            {selected.signed && (
              <View style={styles.signedBanner}>
                <CheckCircle size={16} color={colors.success[600]} />
                <Text style={styles.signedBannerText}>Signed {selected.signedAt ? new Date(selected.signedAt).toLocaleDateString() : ''}</Text>
              </View>
            )}
          </View>
        )}
      </Modal>

      {toast && <View style={styles.toast}><Text style={styles.toastText}>{toast}</Text></View>}
    </View>
  );
}

const styles = StyleSheet.create({
  container:       { flex: 1, backgroundColor: colors.neutral[100] },
  list:            { padding: spacing.md, gap: spacing.sm },
  heading:         { fontSize: fontSize.lg, fontWeight: fontWeight.semibold, color: colors.neutral[900], marginBottom: spacing.xs },
  empty:           { textAlign: 'center', color: colors.neutral[400], marginTop: spacing.xl },
  card:            { backgroundColor: '#fff', borderRadius: radius.lg, padding: spacing.md, borderWidth: 1.5, borderColor: colors.neutral[200] },
  cardSigned:      { borderColor: '#bbf7d0', backgroundColor: colors.success[50] },
  cardRow:         { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  cardInfo:        { flex: 1 },
  cardTitle:       { fontSize: fontSize.base, fontWeight: fontWeight.semibold, color: colors.neutral[900] },
  requiredLabel:   { fontSize: fontSize.xs, color: colors.danger[600], marginTop: 2, fontWeight: fontWeight.semibold },
  signedLabel:     { fontSize: fontSize.xs, color: colors.success[600], marginTop: 2 },
  modal:           { flex: 1, backgroundColor: '#fff' },
  modalHeader:     { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.neutral[200] },
  modalTitle:      { fontSize: fontSize.lg, fontWeight: fontWeight.bold, color: colors.neutral[900], flex: 1 },
  closeLink:       { fontSize: fontSize.base, color: colors.primary[600] },
  waiverContent:   { flex: 1 },
  waiverText:      { fontSize: fontSize.sm, color: colors.neutral[700], lineHeight: 22 },
  signingSection:  { padding: spacing.md, gap: spacing.md, borderTopWidth: 1, borderTopColor: colors.neutral[200] },
  signBtn:         { backgroundColor: colors.primary[600], borderRadius: radius.md, padding: spacing.md, alignItems: 'center' },
  btnDisabled:     { opacity: 0.6 },
  signBtnText:     { color: '#fff', fontWeight: fontWeight.semibold, fontSize: fontSize.base },
  signedBanner:    { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md, backgroundColor: colors.success[50], borderTopWidth: 1, borderTopColor: '#bbf7d0' },
  signedBannerText:{ fontSize: fontSize.sm, color: colors.success[600] },
  toast:           { position: 'absolute', bottom: spacing.xl, left: spacing.xl, right: spacing.xl, backgroundColor: colors.neutral[900], borderRadius: radius.lg, padding: spacing.md, alignItems: 'center' },
  toastText:       { color: '#fff', fontSize: fontSize.sm },
});
