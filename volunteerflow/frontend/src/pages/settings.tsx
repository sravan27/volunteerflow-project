import { useState, useEffect } from 'react';
import dynamic from 'next/dynamic';
import Head from 'next/head';
import { useRouter } from 'next/router';
import Layout from '@/components/Layout';
import { usePlan } from '@/context/usePlan';
import { FeatureKey } from '@/lib/pricing.config';
import {
  Building2,
  Bell,
  Shield,
  Palette,
  Users,
  CreditCard,
  Database,
  Mail,
  ChevronRight,
  MapPin,
  Lock,
  Code,
  LogIn,
  FileCheck2,
  Puzzle,
  QrCode,
} from 'lucide-react';

// ─── Dynamic Tab Imports ───────────────────────────────────────────────────────

const OrganizationTab = dynamic(() => import('@/components/settings/OrganizationTab'), { ssr: false });
const TeamTab = dynamic(() => import('@/components/settings/TeamTab'), { ssr: false });
const NotificationsTab = dynamic(() => import('@/components/settings/NotificationsTab'), { ssr: false });
const AppearanceTab = dynamic(() => import('@/components/settings/AppearanceTab'), { ssr: false });
const SecurityTab = dynamic(() => import('@/components/settings/SecurityTab').then(m => ({ default: m.SecurityTab })), { ssr: false });
const SsoTab = dynamic(() => import('@/components/settings/SsoTab').then(m => ({ default: m.SsoTab })), { ssr: false });
const RolesTab = dynamic(() => import('@/components/settings/RolesTab').then(m => ({ default: m.RolesTab })), { ssr: false });
const BillingTab = dynamic(() => import('@/components/settings/BillingTab').then(m => ({ default: m.BillingTab })), { ssr: false });
const DataTab = dynamic(() => import('@/components/settings/DataTab').then(m => ({ default: m.DataTab })), { ssr: false });
const MessagingTab = dynamic(() => import('@/components/settings/MessagingTab').then(m => ({ default: m.MessagingTab })), { ssr: false });
const LocationsTab = dynamic(() => import('@/components/settings/LocationsTab').then(m => ({ default: m.LocationsTab })), { ssr: false });
const ApiAccessTab = dynamic(() => import('@/components/settings/ApiAccessTab').then(m => ({ default: m.ApiAccessTab })), { ssr: false });
const IntegrationsTab = dynamic(() => import('@/components/settings/IntegrationsTab').then(m => ({ default: m.IntegrationsTab })), { ssr: false });
const WaiversTab = dynamic(() => import('@/components/settings/WaiversTab').then(m => ({ default: m.WaiversTab })), { ssr: false });
const QrBrandingTab = dynamic(() => import('@/components/settings/QrBrandingTab'), { ssr: false });

// ─── Types ────────────────────────────────────────────────────────────────────

type SettingsTab =
  | 'organization'
  | 'team'
  | 'roles'
  | 'locations'
  | 'notifications'
  | 'messaging'
  | 'appearance'
  | 'security'
  | 'billing'
  | 'data'
  | 'integrations'
  | 'api'
  | 'waivers'
  | 'sso'
  | 'qr_branding';

// ─── Tab Config ───────────────────────────────────────────────────────────────

type TabDef = { id: SettingsTab; label: string; icon: typeof Building2; featureKey?: FeatureKey };
type TabSection = { label: string | null; tabs: TabDef[] };

const TAB_SECTIONS: TabSection[] = [
  {
    label: null,
    tabs: [
      { id: 'organization',  label: 'Organization',          icon: Building2  },
      { id: 'team',          label: 'Team',                  icon: Users      },
      { id: 'notifications', label: 'Notifications',         icon: Bell       },
      { id: 'messaging',     label: 'Messaging',             icon: Mail       },
      { id: 'security',      label: 'Security',              icon: Shield     },
      { id: 'billing',       label: 'Billing',               icon: CreditCard },
      { id: 'data',          label: 'Data & Privacy',        icon: Database   },
    ],
  },
  {
    label: 'Flow',
    tabs: [
      { id: 'roles',        label: 'Roles & Perms',         icon: Shield,    featureKey: 'role_permissions' },
      { id: 'appearance',   label: 'Appearance & Branding', icon: Palette,   featureKey: 'custom_branding'  },
      { id: 'qr_branding',  label: 'QR Branding',           icon: QrCode,    featureKey: 'custom_branding'  },
      { id: 'waivers',      label: 'Waivers',               icon: FileCheck2, featureKey: 'waivers'         },
      { id: 'integrations', label: 'Integrations',          icon: Puzzle,    featureKey: 'integrations_flow' },
    ],
  },
  {
    label: 'Impact',
    tabs: [
      { id: 'locations', label: 'Locations',  icon: MapPin,  featureKey: 'locations'  },
      { id: 'api',       label: 'API Access', icon: Code,    featureKey: 'api_access'  },
      { id: 'sso',       label: 'SSO',        icon: LogIn,   featureKey: 'sso_saml'   },
    ],
  },
];

const TABS: TabDef[] = TAB_SECTIONS.flatMap((s) => s.tabs);

// ─── Main Page ─────────────────────────────────────────────────────────────────

export default function Settings() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<SettingsTab>('organization');
  const { can } = usePlan();

  useEffect(() => {
    const tab = router.query.tab as string | undefined;
    if (tab && TABS.some(t => t.id === tab)) setActiveTab(tab as SettingsTab);
  }, [router.query.tab]);

  const renderTab = () => {
    switch (activeTab) {
      case 'organization':  return <OrganizationTab />;
      case 'team':          return <TeamTab />;
      case 'roles':         return <RolesTab />;
      case 'locations':     return <LocationsTab />;
      case 'notifications': return <NotificationsTab />;
      case 'messaging':     return <MessagingTab />;
      case 'appearance':    return <AppearanceTab />;
      case 'security':      return <SecurityTab />;
      case 'billing':       return <BillingTab />;
      case 'data':          return <DataTab />;
      case 'integrations':  return <IntegrationsTab />;
      case 'api':           return <ApiAccessTab />;
      case 'waivers':       return <WaiversTab />;
      case 'sso':           return <SsoTab />;
      case 'qr_branding':   return <QrBrandingTab />;
    }
  };

  const activeTabMeta = TABS.find((t) => t.id === activeTab)!;

  return (
    <Layout>
      <Head><title>Settings — VolunteerFlow</title></Head>
      <div className="max-w-5xl mx-auto">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">Settings</h1>
          <p className="text-neutral-600 dark:text-neutral-400 mt-1">Manage your organization, team, and preferences</p>
        </div>

        <div className="flex flex-col sm:flex-row gap-6">
          {/* Sidebar Nav */}
          <aside className="w-full sm:w-52 sm:flex-shrink-0">
            <nav className="flex sm:flex-col gap-1 sm:gap-0 overflow-x-auto pb-1 sm:pb-0 sm:sticky sm:top-20">
              {TAB_SECTIONS.map((section, sIdx) => (
                <div
                  key={sIdx}
                  className={`flex sm:flex-col gap-1 sm:gap-0 sm:space-y-0.5 shrink-0 sm:w-full ${sIdx > 0 ? 'sm:mt-3 sm:pt-3 sm:border-t sm:border-neutral-100 sm:dark:border-neutral-800' : ''}`}
                >
                  {section.label && (
                    <p className="hidden sm:block px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-neutral-400 dark:text-neutral-500">
                      {section.label}
                    </p>
                  )}
                  {section.tabs.map((tab) => {
                    const Icon = tab.icon;
                    const isActive = activeTab === tab.id;
                    const isLocked = !!tab.featureKey && !can(tab.featureKey);
                    if (isLocked) {
                      return (
                        <div
                          key={tab.id}
                          title={`Upgrade to ${section.label ?? 'a higher'} plan to unlock`}
                          className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-neutral-400 dark:text-neutral-600 cursor-not-allowed select-none shrink-0 sm:w-full"
                        >
                          <Icon className="w-4 h-4 flex-shrink-0" />
                          <span className="hidden sm:inline">{tab.label}</span>
                          <Lock className="w-3 h-3 ml-auto flex-shrink-0" />
                        </div>
                      );
                    }
                    return (
                      <button
                        key={tab.id}
                        onClick={() => setActiveTab(tab.id)}
                        className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors text-left shrink-0 sm:w-full ${
                          isActive
                            ? 'bg-primary-50 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300'
                            : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 hover:text-neutral-900 dark:hover:text-neutral-200'
                        }`}
                      >
                        <Icon className={`w-4 h-4 flex-shrink-0 ${isActive ? 'text-primary-600 dark:text-primary-400' : ''}`} />
                        <span className="hidden sm:inline">{tab.label}</span>
                        {isActive && <ChevronRight className="w-3.5 h-3.5 ml-auto text-primary-500 hidden sm:block" />}
                      </button>
                    );
                  })}
                </div>
              ))}
            </nav>
          </aside>

          {/* Content — key resets tab state on switch so stale loading/error state never bleeds across tabs */}
          <div className="flex-1 min-w-0" key={activeTab}>
            <div className="flex items-center gap-3 mb-5">
              <div className="w-8 h-8 rounded-lg bg-primary-100 dark:bg-primary-900/30 flex items-center justify-center">
                <activeTabMeta.icon className="w-4 h-4 text-primary-600 dark:text-primary-400" />
              </div>
              <h2 className="text-lg font-bold text-neutral-900 dark:text-neutral-100">{activeTabMeta.label}</h2>
            </div>
            {renderTab()}
          </div>
        </div>
      </div>
    </Layout>
  );
}
