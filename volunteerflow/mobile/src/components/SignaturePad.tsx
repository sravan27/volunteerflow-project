// src/components/SignaturePad.tsx
import { View, StyleSheet, TextInput, Text } from 'react-native';
import { colors, spacing, radius, fontSize } from '@vf/shared/design/tokens';

interface Props {
  onChange: (data: string) => void;
}

export function SignaturePad({ onChange }: Props) {
  return (
    <View style={styles.container}>
      <Text style={styles.label}>Type your full name as your signature:</Text>
      <TextInput
        style={styles.input}
        placeholder="Full name"
        onChangeText={name => onChange(name.trim() ? `typed:${name.trim()}` : '')}
        placeholderTextColor={colors.neutral[400]}
        autoCapitalize="words"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.sm },
  label:     { fontSize: fontSize.sm, color: colors.neutral[600] },
  input:     { borderWidth: 1, borderColor: colors.neutral[300], borderRadius: radius.md, padding: spacing.md, fontSize: fontSize.base, color: colors.neutral[900] },
});
