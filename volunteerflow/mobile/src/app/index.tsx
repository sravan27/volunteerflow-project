import { useEffect } from 'react';
import { View, ActivityIndicator } from 'react-native';
import { router } from 'expo-router';
import { useAuthStore } from '@/store/auth';
import { colors } from '@vf/shared/design/tokens';

export default function IndexScreen() {
  const { token, hydrated } = useAuthStore();

  useEffect(() => {
    if (!hydrated) return;
    if (!token) {
      router.replace('/login');
    } else {
      router.replace('/(volunteer)/dashboard');
    }
  }, [hydrated, token, role]);

  return (
    <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.neutral[50] }}>
      <ActivityIndicator size="large" color={colors.primary[600]} />
    </View>
  );
}
