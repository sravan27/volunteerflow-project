'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useStore } from '@/store';
import BottomNav from '@/components/BottomNav';
import InstallPrompt from '@/components/InstallPrompt';

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const user = useStore((s) => s.user);
  const isHydrated = useStore((s) => s.isHydrated);
  const router = useRouter();

  useEffect(() => {
    if (isHydrated && !user) {
      router.replace('/login');
    }
  }, [isHydrated, user, router]);

  // Show nothing while hydrating to avoid flash
  if (!isHydrated) {
    return (
      <div className="flex h-screen items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
      </div>
    );
  }

  if (!user) return null;

  return (
    <div className="flex min-h-screen flex-col">
      <main className="flex-1 pb-safe overflow-auto">{children}</main>
      <BottomNav />
      <InstallPrompt />
    </div>
  );
}
