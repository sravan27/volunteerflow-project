import { useEffect, useState } from 'react';
import { QrCode, Save } from 'lucide-react';
import Card from '@/components/Card';
import Button from '@/components/Button';
import BrandedQrCode from '@/components/qr/BrandedQrCode';
import BrandingControls from '@/components/qr/BrandingControls';
import { api } from '@/lib/api';
import type { BrandTemplate, DotShape, CornerShape } from '@/lib/qrManager';
import toast from 'react-hot-toast';

export default function QrBrandingTab() {
  const [tpl,    setTpl]    = useState<BrandTemplate | null>(null);
  const [draft,  setDraft]  = useState<Partial<BrandTemplate>>({});
  const [orgLogoUrl, setOrgLogoUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      api.get<BrandTemplate[]>('/qr/brand-templates'),
      api.get<{ logoBase64?: string; logoUrl?: string }>('/settings'),
    ])
      .then(([tpls, settings]) => {
        const def = tpls.find((t) => t.isDefault) ?? tpls[0];
        setTpl(def);
        setDraft(def);
        setOrgLogoUrl(settings.logoBase64 || settings.logoUrl || '');
      })
      .catch(() => toast.error('Failed to load brand template'))
      .finally(() => setLoading(false));
  }, []);

  async function save() {
    if (!tpl) return;
    setSaving(true);
    try {
      const updated = await api.put<BrandTemplate>(`/qr/brand-templates/${tpl.id}`, {
        ...tpl,
        ...draft,
      });
      setTpl(updated);
      setDraft(updated);
      toast.success('Brand template saved');
    } catch {
      toast.error('Failed to save');
    } finally {
      setSaving(false);
    }
  }

  if (loading || !tpl) {
    return <Card className="p-12 text-center"><div className="h-6 bg-neutral-100 dark:bg-neutral-700 rounded animate-pulse w-40 mx-auto" /></Card>;
  }

  const merged = { ...tpl, ...draft };
  const previewStyle = {
    dotShape: (merged.dotShape || 'rounded') as DotShape,
    cornerShape: (merged.cornerShape || 'rounded') as CornerShape,
    fgColor: merged.fgColor || '#1e3a5f',
    bgColor: merged.bgColor || '#ffffff',
    logoSrc: merged.logoSrc === 'org' ? orgLogoUrl : merged.logoSrc === 'custom' ? (merged.logoUrl || '') : '',
    logoSize: merged.logoSize ?? 0.22,
    frame: merged.frame ?? false,
    frameColor: merged.frameColor || '#1e3a5f',
    caption: merged.caption || '',
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold flex items-center gap-2">
          <QrCode className="w-5 h-5 text-primary-600" /> QR Branding
        </h2>
        <p className="text-sm text-neutral-500 mt-1">
          The default brand applied to every new QR code in this organization.
          Each individual QR can still override these values.
        </p>
      </div>

      <Card className="p-6">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <BrandingControls value={merged} onChange={setDraft} orgLogoUrl={orgLogoUrl} />
          <div className="flex flex-col items-center justify-start gap-3">
            <p className="text-xs font-semibold text-neutral-400 uppercase tracking-wider">Preview</p>
            <div className="p-6 rounded-2xl shadow-md" style={{ backgroundColor: previewStyle.bgColor }}>
              <BrandedQrCode value="https://volunteerflow.app" size={280} style={previewStyle} />
            </div>
          </div>
        </div>
        <div className="flex justify-end mt-6">
          <Button onClick={save} disabled={saving} variant="primary">
            <Save className="w-4 h-4 mr-1.5" /> {saving ? 'Saving…' : 'Save Brand Template'}
          </Button>
        </div>
      </Card>
    </div>
  );
}
