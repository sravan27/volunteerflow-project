import React, { useEffect, useState } from 'react';
import { StaffLayout } from '@/components/staff/StaffLayout';
import { staffApi } from '@/lib/staffApi';
import { PERMISSIONS } from '@/lib/staffPermissions';
import BrandedQrCode from '@/components/qr/BrandedQrCode';
import BrandingControls from '@/components/qr/BrandingControls';
import { resolveQrStyleClient } from '@/components/qr/resolveQrStyleClient';
import type { BrandTemplate } from '@/lib/qrManager';

interface OrgListItem { id: string; name: string; plan: string }
interface RecentItem {
  id: string;
  created_at: string;
  staff_user_name: string;
  target_org_id: string;
  target_org_name: string;
  metadata: Record<string, string> | null;
}

export default function StaffQrBrandingPage() {
  const [orgs, setOrgs]                   = useState<OrgListItem[]>([]);
  const [search, setSearch]               = useState('');
  const [selectedOrgId, setSelectedOrgId] = useState<string | null>(null);
  const [template, setTemplate]           = useState<BrandTemplate | null>(null);
  const [draft, setDraft]                 = useState<Partial<BrandTemplate>>({});
  const [recent, setRecent]               = useState<RecentItem[]>([]);
  const [saving, setSaving]               = useState(false);
  const [savedAt, setSavedAt]             = useState<Date | null>(null);

  useEffect(() => {
    (staffApi.get('/qr-branding/orgs') as Promise<{ orgs: OrgListItem[] }>)
      .then((r) => setOrgs(r.orgs))
      .catch(() => {});
    (staffApi.get('/qr-branding/recent') as Promise<{ recent: RecentItem[] }>)
      .then((r) => setRecent(r.recent))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!selectedOrgId) { setTemplate(null); setDraft({}); return; }
    (staffApi.get(`/qr-branding/template/${selectedOrgId}`) as Promise<{ template: BrandTemplate }>)
      .then((r) => { setTemplate(r.template); setDraft(r.template); })
      .catch(() => {});
  }, [selectedOrgId]);

  async function applyDesign() {
    if (!selectedOrgId || !template) return;
    setSaving(true);
    try {
      const r = await (staffApi.put(
        `/qr-branding/template/${selectedOrgId}`,
        { ...template, ...draft }
      ) as Promise<{ template: BrandTemplate }>);
      setTemplate(r.template);
      setDraft(r.template);
      setSavedAt(new Date());
      const recentR = await (staffApi.get('/qr-branding/recent') as Promise<{ recent: RecentItem[] }>).catch(() => null);
      if (recentR) setRecent(recentR.recent);
    } finally {
      setSaving(false);
    }
  }

  const filteredOrgs = orgs.filter((o) =>
    !search || o.name.toLowerCase().includes(search.toLowerCase())
  );

  const merged = template ? { ...template, ...draft } : null;
  const previewStyle = merged ? resolveQrStyleClient(merged, '') : null;

  return (
    <StaffLayout requiredPerm={PERMISSIONS.QR_BRANDING_MANAGE}>
      <div className="grid grid-cols-1 lg:grid-cols-[280px,1fr] gap-6">
        {/* Left: org picker */}
        <aside className="rounded-xl border border-gray-800 bg-gray-900 p-4">
          <h2 className="text-sm font-semibold text-gray-200 mb-3">Customer org</h2>
          <input
            type="text"
            placeholder="Search…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full mb-3 px-3 py-2 text-sm bg-gray-800 border border-gray-700 rounded-lg text-gray-100"
          />
          <ul className="space-y-1 max-h-[60vh] overflow-y-auto">
            {filteredOrgs.map((o) => (
              <li key={o.id}>
                <button
                  onClick={() => setSelectedOrgId(o.id)}
                  className={`w-full text-left px-3 py-2 rounded-lg text-sm transition ${
                    selectedOrgId === o.id
                      ? 'bg-amber-500/20 text-amber-200'
                      : 'text-gray-300 hover:bg-gray-800'
                  }`}
                >
                  <div className="font-medium">{o.name}</div>
                  <div className="text-xs text-gray-500">{o.plan}</div>
                </button>
              </li>
            ))}
          </ul>
        </aside>

        {/* Right: editor + preview */}
        <main className="space-y-6">
          {!selectedOrgId && (
            <div className="rounded-xl border border-gray-800 bg-gray-900 p-12 text-center text-gray-500">
              Pick a customer org from the left to design their QR brand.
            </div>
          )}

          {selectedOrgId && template && previewStyle && (
            <>
              <div className="rounded-xl border border-gray-800 bg-gray-900 p-6">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <BrandingControls value={merged ?? {}} onChange={setDraft} orgLogoUrl={''} />
                  <div className="flex flex-col items-center justify-start gap-3">
                    <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Preview</p>
                    <div className="p-6 rounded-2xl shadow-md" style={{ backgroundColor: previewStyle.bgColor }}>
                      <BrandedQrCode id="staff-qr-main-preview" value="https://volunteerflow.app" size={280} style={previewStyle} />
                    </div>
                  </div>
                </div>
                <div className="flex justify-end mt-6 gap-3 items-center">
                  {savedAt && (
                    <span className="text-xs text-gray-500">Saved {savedAt.toLocaleTimeString()}</span>
                  )}
                  <button
                    onClick={applyDesign}
                    disabled={saving}
                    className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-gray-900 text-sm font-semibold disabled:opacity-50"
                  >
                    {saving ? 'Applying…' : 'Apply Design'}
                  </button>
                </div>
              </div>
            </>
          )}

          {/* Recent designs */}
          <div className="rounded-xl border border-gray-800 bg-gray-900 p-4">
            <h2 className="text-sm font-semibold text-gray-200 mb-3">Recent designs</h2>
            {recent.length === 0 ? (
              <p className="text-xs text-gray-500">No designs applied yet.</p>
            ) : (
              <ul className="space-y-2">
                {recent.map((r) => (
                  <li key={r.id} className="flex items-center justify-between text-xs text-gray-400">
                    <span>
                      <strong className="text-gray-200">{r.target_org_name}</strong>
                      {' · '}{r.metadata?.silhouette || 'none'}
                    </span>
                    <span>{new Date(r.created_at).toLocaleString()}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </main>
      </div>
    </StaffLayout>
  );
}
