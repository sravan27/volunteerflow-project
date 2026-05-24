import { useEffect } from 'react';
import { View, ActivityIndicator } from 'react-native';
import { router } from 'expo-router';
import { useAuthStore } from '@/store/auth';
import { useAppModeStore } from '@/store/appMode';
import { colors } from '@vf/shared/design/tokens';

export default function IndexScreen() {
  const { token, hydrated: authHydrated } = useAuthStore();
  const { mode, hydrated: modeHydrated } = useAppModeStore();

  useEffect(() => {
    if (!authHydrated || !modeHydrated) return;

    if (mode === null) {
      router.replace('/mode-select');
      return;
    }

    if (mode === 'kiosk') {
      router.replace('/(kiosk)');
      return;
    }

    // mode === 'volunteer'
    if (!token) {
      router.replace('/login');
    } else {
      router.replace('/(volunteer)/dashboard');
    }
  }, [authHydrated, modeHydrated, mode, token]);

  return (
    <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.neutral[50] }}>
      <ActivityIndicator size="large" color={colors.primary[600]} />
    </View>
  );
}
