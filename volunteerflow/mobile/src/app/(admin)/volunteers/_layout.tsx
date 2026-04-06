import { Stack } from 'expo-router';
import { colors } from '@vf/shared/design/tokens';

export default function VolunteersStack() {
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: '#fff' },
        headerTintColor: colors.neutral[900],
        headerShadowVisible: false,
      }}
    />
  );
}
