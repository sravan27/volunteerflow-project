// src/app/(volunteer)/_layout.tsx
import { Tabs } from 'expo-router';
import { useWaivers } from '@/hooks/useWaivers';
import { useSurveys } from '@/hooks/useSurveys';
import { useBranding } from '@/hooks/useBranding';
import { BrandingProvider } from '@/context/BrandingContext';
import { VolunteerNavBar } from '@/components/VolunteerNavBar';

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
        tabBar={() => null}
        screenOptions={{
          header: () => (
            <VolunteerNavBar
              pendingWaivers={pendingWaivers}
              pendingSurveys={pendingSurveys}
            />
          ),
        }}
      >
        <Tabs.Screen name="dashboard" options={{ title: 'Home' }} />
        <Tabs.Screen name="events"    options={{ title: 'Events' }} />
        <Tabs.Screen name="my-events" options={{ title: 'My Events' }} />
        <Tabs.Screen name="hours"     options={{ title: 'Hours' }} />
        <Tabs.Screen name="training"  options={{ title: 'Training' }} />
        <Tabs.Screen name="waivers"   options={{ title: 'Waivers' }} />
        <Tabs.Screen name="surveys"   options={{ title: 'Surveys' }} />
        <Tabs.Screen name="chat"      options={{ title: 'Chat' }} />
        <Tabs.Screen name="profile"   options={{ title: 'Profile' }} />
        <Tabs.Screen name="shifts"    options={{ href: null }} />
      </Tabs>
    </BrandingProvider>
  );
}
