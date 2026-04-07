// src/app/(volunteer)/_layout.tsx
import { Tabs } from 'expo-router';
import { House, Calendar, CheckSquare, Clock, BookOpen, FileText, ClipboardList, MessageSquare, User } from 'lucide-react-native';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { TabBar } from '@/components/TabBar';
import { useWaivers } from '@/hooks/useWaivers';
import { useSurveys } from '@/hooks/useSurveys';
import { useBranding } from '@/hooks/useBranding';
import { BrandingProvider } from '@/context/BrandingContext';

const renderTabBar = (props: BottomTabBarProps) => <TabBar {...props} />;

function usePendingCounts() {
  const { data: waivers } = useWaivers();
  const { data: surveys } = useSurveys();
  const pendingWaivers = (waivers ?? []).filter(w => w.isRequired && !w.signed).length;
  const pendingSurveys = (surveys ?? []).length;
  return { pendingWaivers, pendingSurveys };
}

export default function VolunteerLayout() {
  const { pendingWaivers, pendingSurveys } = usePendingCounts();
  const { data: branding } = useBranding();
  const theme = branding?.themeColors;

  return (
    <BrandingProvider colors={theme}>
    <Tabs
      tabBar={renderTabBar}
      screenOptions={{
        headerStyle: { backgroundColor: theme?.header ?? '#2563eb' },
        headerTintColor: theme?.headerText ?? '#ffffff',
        headerShadowVisible: false,
      }}
    >
      <Tabs.Screen name="dashboard" options={{ title: 'Home', tabBarIcon: ({ color, size }) => <House size={size} color={color} /> }} />
      <Tabs.Screen name="events" options={{ title: 'Events', tabBarIcon: ({ color, size }) => <Calendar size={size} color={color} /> }} />
      <Tabs.Screen name="my-events" options={{ title: 'My Events', tabBarIcon: ({ color, size }) => <CheckSquare size={size} color={color} /> }} />
      <Tabs.Screen name="hours" options={{ title: 'Hours', tabBarIcon: ({ color, size }) => <Clock size={size} color={color} /> }} />
      <Tabs.Screen name="training" options={{ title: 'Training', tabBarIcon: ({ color, size }) => <BookOpen size={size} color={color} /> }} />
      <Tabs.Screen name="waivers" options={{ title: 'Waivers', tabBarIcon: ({ color, size }) => <FileText size={size} color={color} />, tabBarBadgeCount: pendingWaivers } as Parameters<typeof Tabs.Screen>[0]['options']} />
      <Tabs.Screen name="surveys" options={{ title: 'Surveys', tabBarIcon: ({ color, size }) => <ClipboardList size={size} color={color} />, tabBarBadgeCount: pendingSurveys } as Parameters<typeof Tabs.Screen>[0]['options']} />
      <Tabs.Screen name="chat" options={{ title: 'Chat', tabBarIcon: ({ color, size }) => <MessageSquare size={size} color={color} /> }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile', tabBarIcon: ({ color, size }) => <User size={size} color={color} /> }} />
      <Tabs.Screen name="shifts" options={{ href: null }} />
    </Tabs>
    </BrandingProvider>
  );
}
