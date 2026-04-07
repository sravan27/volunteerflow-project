// src/app/(volunteer)/training/_layout.tsx
import { Stack } from 'expo-router';
import { colors } from '@vf/shared/design/tokens';

export default function TrainingLayout() {
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: '#fff' },
        headerTintColor: colors.neutral[900],
        headerShadowVisible: false,
      }}
    >
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="[id]" options={{ title: 'Course' }} />
    </Stack>
  );
}
