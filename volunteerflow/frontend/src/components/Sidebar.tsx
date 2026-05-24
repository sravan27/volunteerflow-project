'use client';

import { useState, useEffect, useRef } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/router';
import {
  LayoutDashboard,
  Users,
  Calendar,
  FileText,
  Settings,
  MessageSquare,
  MessageCircle,
  Users2,
  ShieldAlert,
  Folder,
  ShieldCheck,
  ScrollText,
  Globe,
  GraduationCap,
  Terminal,
  QrCode,
  HelpCircle,
  Clock,
  BarChart2,
  MapPin,
  ChevronDown,
  Lock,
  FileCheck2,
  Award,
  ClipboardList,
  ArrowLeftRight,
  AlertTriangle,
  Layers,
  Sparkles,
  BadgeCheck,
  ShoppingCart,
} from 'lucide-react';
import { api } from '@/lib/api';
import { usePlan } from '@/context/usePlan';
import { type FeatureKey } from '@/lib/pricing.config';

interface Location { id: string; name: string; color: string; }

const LOC_KEY = 'vf_location_id';
const LOC_NAME_KEY = 'vf_location_name';

function getStoredLocation(): { id: string; name: string } | null {
  if (typeof window === 'undefined') return null;
  try {
    const id = sessionStorage.getItem(LOC_KEY);
    const name = sessionStorage.getItem(LOC_NAME_KEY);
    return id && name ? { id, name } : null;
  } catch { return null; }
}

function setStoredLocation(loc: Location | null) {
  try {
    if (loc) {
      sessionStorage.setItem(LOC_KEY, loc.id);
      sessionStorage.setItem(LOC_NAME_KEY, loc.name);
    } else {
      sessionStorage.removeItem(LOC_KEY);
      sessionStorage.removeItem(LOC_NAME_KEY);
    }
    window.dispatchEvent(new CustomEvent('vf:locationchange'));
  } catch { /* ignore */ }
}

type NavItem = { name: string; href: string; icon: typeof LayoutDashboard; featureKey?: FeatureKey };
type NavSection = { label: string | null; items: NavItem[] };

const NAV_SECTIONS: NavSection[] = [
  {
    label: null,
    items: [
      { name: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
      { name: 'People', href: '/people', icon: Users },
      { name: 'Events', href: '/events', icon: Calendar },
      { name: 'Applications', href: '/applications', icon: FileText },
      { name: 'Training', href: '/training', icon: GraduationCap },
      { name: 'QR Codes', href: '/qr', icon: QrCode },
      { name: 'Messages', href: '/messages', icon: MessageSquare },
      { name: 'Chat', href: '/chat', icon: MessageCircle },
      { name: 'Sales', href: '/analytics/sales', icon: ShoppingCart },
    ],
  },
  {
    label: 'Flow',
    items: [
      { name: 'Reports', href: '/grant-report', icon: BarChart2, featureKey: 'hours_tracking' as FeatureKey },
      { name: 'Vetting', href: '/vetting', icon: ShieldCheck, featureKey: 'applicant_vetting' as FeatureKey },
      { name: 'Files', href: '/files', icon: Folder, featureKey: 'file_library' as FeatureKey },
      { name: 'Hours', href: '/hours', icon: Clock, featureKey: 'hours_tracking' as FeatureKey },
      { name: 'Analytics', href: '/analytics', icon: BarChart2, featureKey: 'advanced_analytics' as FeatureKey },
      { name: 'Portal Designer', href: '/portal', icon: Globe, featureKey: 'custom_branding' as FeatureKey },
      { name: 'Waivers', href: '/waivers', icon: FileCheck2, featureKey: 'waivers' as FeatureKey },
      { name: 'Surveys', href: '/surveys', icon: ClipboardList, featureKey: 'surveys' as FeatureKey },
      { name: 'Shift Swaps', href: '/swaps', icon: ArrowLeftRight, featureKey: 'shift_swapping' as FeatureKey },
      { name: 'Badges', href: '/badges', icon: Award, featureKey: 'credentials_badges' as FeatureKey },
      { name: 'Certifications', href: '/certifications', icon: BadgeCheck, featureKey: 'certifications_tracking' as FeatureKey },
      { name: 'Programs', href: '/programs', icon: Layers, featureKey: 'programs' as FeatureKey },
      { name: 'Incidents', href: '/incidents', icon: AlertTriangle, featureKey: 'incidents' as FeatureKey },
    ],
  },
  {
    label: 'Impact',
    items: [
      { name: 'Logs', href: '/audit', icon: ScrollText, featureKey: 'audit_logs' as FeatureKey },
      { name: 'AI Hub', href: '/ai', icon: Sparkles, featureKey: 'ai_matching' as FeatureKey },
    ],
  },
];

const devNavigation = [
  { name: 'Dev Portal', href: '/dev', icon: Terminal },
];

function isDevUser(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const role = sessionStorage.getItem('vf_role');
    return role === 'super_admin' || role === 'admin' || role === 'dev';
  } catch {
    return false;
  }
}

function getSessionRole(): string {
  if (typeof window === 'undefined') return '';
  try {
    const raw = sessionStorage.getItem('vf_user');
    if (!raw) return '';
    return JSON.parse(raw).role ?? '';
  } catch {
    return '';
  }
}

const NAV_SCROLL_KEY = 'vf_sidebar_scroll';

interface SidebarProps {
  mobileOpen?: boolean;
  onMobileClose?: () => void;
}

export default function Sidebar({ mobileOpen = false, onMobileClose }: SidebarProps = {}) {
  const router = useRouter();
  const { can } = usePlan();
  const [showDev,   setShowDev]   = useState(false);
  const [isAdmin,   setIsAdmin]   = useState(false);
  const [locations, setLocations] = useState<Location[]>([]);
  const [selectedLoc, setSelectedLoc] = useState<{ id: string; name: string } | null>(null);
  const [locOpen, setLocOpen] = useState(false);
  const navRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!onMobileClose) return;
    onMobileClose();
  }, [router.pathname]);

  useEffect(() => {
    setShowDev(isDevUser());
    const role = getSessionRole();
    setIsAdmin(role === 'admin' || role === 'role_admin' || role === 'super_admin');
    setSelectedLoc(getStoredLocation());
    if (!can('locations')) return;
    api.get<{ data: Location[] }>('/locations')
      .then((r) => { if (r.data?.length) setLocations(r.data); })
      .catch(() => {});
  }, []);

  // Restore scroll position on mount
  useEffect(() => {
    const saved = sessionStorage.getItem(NAV_SCROLL_KEY);
    if (saved && navRef.current) {
      navRef.current.scrollTop = parseInt(saved, 10);
    }
  }, []);

  // Save scroll position on every scroll event
  function handleNavScroll() {
    if (navRef.current) {
      sessionStorage.setItem(NAV_SCROLL_KEY, String(navRef.current.scrollTop));
    }
  }

  const selectLocation = (loc: Location | null) => {
    const stored = loc ? { id: loc.id, name: loc.name } : null;
    setStoredLocation(loc);
    setSelectedLoc(stored);
    setLocOpen(false);
  };

  return (
    <>
      {mobileOpen && (
        <div
          onClick={onMobileClose}
          className="fixed inset-0 bg-black/40 z-30 lg:hidden"
          aria-hidden="true"
        />
      )}
    <aside
      className={`w-64 bg-white dark:bg-neutral-900 flex flex-col shrink-0 transition-transform duration-200 lg:transition-colors fixed inset-y-0 left-0 z-40 lg:relative lg:translate-x-0 ${mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}
      style={{ boxShadow: '2px 0 12px rgba(0,0,0,0.06)' }}
      aria-hidden={!mobileOpen ? undefined : false}
    >
      {/* Logo */}
      <div className="px-3 pt-5 pb-3">
        <Image
          src="/vf-logo-full.png"
          alt="VolunteerFlow"
          width={220}
          height={50}
          style={{ width: '100%', height: 'auto' }}
          priority
        />
      </div>

      {/* Navigation */}
      <nav ref={navRef} onScroll={handleNavScroll} aria-label="Main navigation" className="flex-1 px-3 py-2 overflow-y-auto">
        {NAV_SECTIONS.map((section, sIdx) => (
          <div key={sIdx} className={sIdx > 0 ? 'mt-3 pt-3 border-t border-neutral-100 dark:border-neutral-800' : ''}>
            {section.label && (
              <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-neutral-400 dark:text-neutral-500">
                {section.label}
              </p>
            )}
            <div className="space-y-0.5">
              {section.items.map((item) => {
                const isActive = router.pathname === item.href;
                const Icon = item.icon;
                const isLocked = !!item.featureKey && !can(item.featureKey);
                if (isLocked) {
                  return (
                    <div
                      key={item.name}
                      title={`Upgrade to ${section.label ?? 'a higher'} plan to unlock`}
                      className="flex items-center gap-3 px-3 py-2.5 rounded-2xl text-neutral-300 dark:text-neutral-600 cursor-not-allowed select-none"
                    >
                      <Icon className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
                      <span className="text-sm font-medium">{item.name}</span>
                      <Lock className="w-3 h-3 ml-auto shrink-0" />
                    </div>
                  );
                }
                return (
                  <Link
                    key={item.name}
                    href={item.href}
                    aria-current={isActive ? 'page' : undefined}
                    className={`group flex items-center gap-3 px-3 py-2.5 rounded-2xl transition-all duration-150 ${
                      isActive
                        ? 'bg-primary-600 text-white shadow-sm shadow-primary-200 dark:shadow-primary-900/40'
                        : 'text-neutral-500 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 hover:text-neutral-800 dark:hover:text-neutral-100'
                    }`}
                  >
                    <Icon className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
                    <span className={`text-sm ${isActive ? 'font-semibold' : 'font-medium'}`}>
                      {item.name}
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>
        ))}

        {/* Settings — always at the bottom of nav */}
        <div className="mt-3 pt-3 border-t border-neutral-100 dark:border-neutral-800 space-y-0.5">
          {isAdmin && (
            <Link
              href="/admin/forum"
              aria-current={router.pathname.startsWith('/admin/forum') ? 'page' : undefined}
              className={`group flex items-center gap-3 px-3 py-2.5 rounded-2xl transition-all duration-150 ${
                router.pathname.startsWith('/admin/forum')
                  ? 'bg-primary-600 text-white shadow-sm shadow-primary-200 dark:shadow-primary-900/40'
                  : 'text-neutral-500 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 hover:text-neutral-800 dark:hover:text-neutral-100'
              }`}
            >
              <ShieldAlert className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
              <span className={`text-sm ${router.pathname.startsWith('/admin/forum') ? 'font-semibold' : 'font-medium'}`}>
                Forum Admin
              </span>
            </Link>
          )}
          <Link
            href="/settings"
            aria-current={router.pathname === '/settings' ? 'page' : undefined}
            className={`group flex items-center gap-3 px-3 py-2.5 rounded-2xl transition-all duration-150 ${
              router.pathname === '/settings'
                ? 'bg-primary-600 text-white shadow-sm shadow-primary-200 dark:shadow-primary-900/40'
                : 'text-neutral-500 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 hover:text-neutral-800 dark:hover:text-neutral-100'
            }`}
          >
            <Settings className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
            <span className={`text-sm ${router.pathname === '/settings' ? 'font-semibold' : 'font-medium'}`}>
              Settings
            </span>
          </Link>

          {showDev && devNavigation.map((item) => {
            const isActive = router.pathname.startsWith(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.name}
                href={item.href}
                aria-current={isActive ? 'page' : undefined}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-2xl transition-all duration-150 ${
                  isActive
                    ? 'bg-amber-500 text-white shadow-sm'
                    : 'text-neutral-500 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 hover:text-neutral-700 dark:hover:text-neutral-200'
                }`}
              >
                <Icon className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
                <span className="text-sm font-medium">{item.name}</span>
                <span className="ml-auto text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/40 text-amber-600 dark:text-amber-400 uppercase tracking-wide">
                  Dev
                </span>
              </Link>
            );
          })}
        </div>
      </nav>

      {/* Location switcher — only shown when org has locations */}
      {locations.length > 0 && (
        <div className="px-3 pb-2 relative">
          <button
            onClick={() => setLocOpen((o) => !o)}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-xl bg-neutral-50 dark:bg-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-700 border border-neutral-200 dark:border-neutral-700 transition-colors"
          >
            <MapPin className="w-3.5 h-3.5 shrink-0 text-neutral-400" />
            <span className="flex-1 text-xs font-medium text-neutral-700 dark:text-neutral-300 text-left truncate">
              {selectedLoc ? selectedLoc.name : 'All Locations'}
            </span>
            <ChevronDown className={`w-3.5 h-3.5 text-neutral-400 transition-transform ${locOpen ? 'rotate-180' : ''}`} />
          </button>
          {locOpen && (
            <div className="absolute bottom-full left-3 right-3 mb-1 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl shadow-lg overflow-hidden z-50">
              <button
                onClick={() => selectLocation(null)}
                className={`w-full flex items-center gap-2 px-3 py-2 text-xs font-medium hover:bg-neutral-50 dark:hover:bg-neutral-700 transition-colors ${!selectedLoc ? 'text-primary-600 dark:text-primary-400 bg-primary-50 dark:bg-primary-900/20' : 'text-neutral-700 dark:text-neutral-300'}`}
              >
                <span className="w-2.5 h-2.5 rounded-full bg-neutral-300 dark:bg-neutral-600 shrink-0" />
                All Locations
              </button>
              {locations.map((loc) => (
                <button
                  key={loc.id}
                  onClick={() => selectLocation(loc)}
                  className={`w-full flex items-center gap-2 px-3 py-2 text-xs font-medium hover:bg-neutral-50 dark:hover:bg-neutral-700 transition-colors ${selectedLoc?.id === loc.id ? 'text-primary-600 dark:text-primary-400 bg-primary-50 dark:bg-primary-900/20' : 'text-neutral-700 dark:text-neutral-300'}`}
                >
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: loc.color }} />
                  {loc.name}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Footer */}
      <div className="px-3 py-3 space-y-0.5">
        {!isAdmin && (
          <Link
            href="/community"
            aria-current={router.pathname.startsWith('/community') ? 'page' : undefined}
            className={`flex items-center gap-2.5 px-3 py-2.5 rounded-2xl transition-all text-xs font-medium ${
              router.pathname.startsWith('/community')
                ? 'bg-primary-600 text-white shadow-sm shadow-primary-200 dark:shadow-primary-900/40'
                : 'text-neutral-400 dark:text-neutral-500 hover:text-neutral-600 dark:hover:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800'
            }`}
          >
            <Users2 className="w-4 h-4 shrink-0" />
            Community
          </Link>
        )}
        <Link
          href="/help"
          className="flex items-center gap-2.5 px-3 py-2.5 rounded-2xl text-neutral-400 dark:text-neutral-500 hover:text-neutral-600 dark:hover:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-all text-xs font-medium"
        >
          <HelpCircle className="w-4 h-4 shrink-0" />
          Help & Documentation
        </Link>
      </div>
    </aside>
    </>
  );
}
