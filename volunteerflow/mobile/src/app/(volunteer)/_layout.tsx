// src/app/(volunteer)/_layout.tsx
import { Tabs } from 'expo-router';
import { House, Calendar, CheckSquare, Clock, BookOpen, FileText, ClipboardList, MessageSquare, User } from 'lucide-react-native';
import { TabBar } from '@/components/TabBar';
import { useWaivers } from '@/hooks/useWaivers';
import { useSurveys } from '@/hooks/useSurveys';

function usePendingCounts() {
  const { data: waivers } = useWaivers();
  const { data: surveys } = useSurveys();
  const pendingWaivers = (waivers ?? []).filter(w => w.isRequired && !w.signed).length;
  const pendingSurveys = (surveys ?? []).length;
  return { pendingWaivers, pendingSurveys };
}

export default function VolunteerLayout() {
  const { pendingWaivers, pendingSurveys } = usePendingCounts();

  return (
    <Tabs
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{
        headerStyle: { backgroundColor: '#fff' },
        headerTintColor: '#171717',
        headerShadowVisible: false,
      }}
    >
      <Tabs.Screen name="dashboard" options={{ title: 'Home', tabBarLabel: 'Home', tabBarIcon: ({ color, size }) => <House size={size} color={color} /> }} />
      <Tabs.Screen name="events" options={{ title: 'Events', tabBarLabel: 'Events', tabBarIcon: ({ color, size }) => <Calendar size={size} color={color} /> }} />
      <Tabs.Screen name="my-events" options={{ title: 'My Events', tabBarLabel: 'My Events', tabBarIcon: ({ color, size }) => <CheckSquare size={size} color={color} /> }} />
      <Tabs.Screen name="hours" options={{ title: 'Hours', tabBarLabel: 'Hours', tabBarIcon: ({ color, size }) => <Clock size={size} color={color} /> }} />
      <Tabs.Screen name="training" options={{ title: 'Training', tabBarLabel: 'Training', tabBarIcon: ({ color, size }) => <BookOpen size={size} color={color} /> }} />
      <Tabs.Screen name="waivers" options={{ title: 'Waivers', tabBarLabel: 'Waivers', tabBarIcon: ({ color, size }) => <FileText size={size} color={color} />, tabBarBadgeCount: pendingWaivers } as Parameters<typeof Tabs.Screen>[0]['options']} />
      <Tabs.Screen name="surveys" options={{ title: 'Surveys', tabBarLabel: 'Surveys', tabBarIcon: ({ color, size }) => <ClipboardList size={size} color={color} />, tabBarBadgeCount: pendingSurveys } as Parameters<typeof Tabs.Screen>[0]['options']} />
      <Tabs.Screen name="chat" options={{ title: 'Chat', tabBarLabel: 'Chat', tabBarIcon: ({ color, size }) => <MessageSquare size={size} color={color} /> }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile', tabBarLabel: 'Profile', tabBarIcon: ({ color, size }) => <User size={size} color={color} /> }} />
      <Tabs.Screen name="shifts" options={{ href: null }} />
    </Tabs>
  );
}
