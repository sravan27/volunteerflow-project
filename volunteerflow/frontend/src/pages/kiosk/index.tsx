import { useState } from 'react';
import { useRouter } from 'next/router';
import { QrCode, ArrowRight } from 'lucide-react';

export default function KioskIndex() {
  const router = useRouter();
  const [token, setToken] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = token.trim();
    if (!raw) return;
    // Accept full URL (with /kiosk/ or /checkin/ path) or just the bare token.
    // Strategy: if input looks like a URL, grab the last path segment; else use as-is.
    let tok = raw;
    const pathMatch = raw.match(/\/(?:kiosk|checkin)\/([^/?#]+)/);
    if (pathMatch) {
      tok = pathMatch[1];
    } else if (/^https?:\/\//i.test(raw)) {
      try {
        const segs = new URL(raw).pathname.split('/').filter(Boolean);
        if (segs.length) tok = segs[segs.length - 1];
      } catch { /* fall back to raw */ }
    }
    router.push(`/kiosk/${encodeURIComponent(tok)}`);
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-neutral-50 p-6">
      <div className="w-full max-w-md">
        <div className="mb-8">
          <img
            src="/vf-logo-full.png"
            alt="VolunteerFlow"
            style={{ height: 80, width: 320, objectFit: 'contain', objectPosition: 'left', display: 'block' }}
          />
        </div>

        <div className="bg-white rounded-2xl shadow-lg p-8">
          <div className="w-12 h-12 bg-emerald-50 rounded-xl flex items-center justify-center mb-5">
            <QrCode className="w-6 h-6 text-emerald-600" />
          </div>

          <h1 className="text-2xl font-bold text-neutral-900 mb-2">Kiosk Portal</h1>
          <p className="text-sm text-neutral-500 mb-6">
            Enter your organization's kiosk token or paste the full kiosk URL to get started.
            You can find this in your VolunteerFlow dashboard under <strong>Portal → Kiosk</strong>.
          </p>

          <form onSubmit={handleSubmit} className="space-y-4">
            <input
              type="text"
              value={token}
              onChange={e => setToken(e.target.value)}
              placeholder="Kiosk token or URL"
              className="w-full px-3.5 py-2.5 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent outline-none placeholder-gray-400"
              autoFocus
            />
            <button
              type="submit"
              disabled={!token.trim()}
              className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold rounded-lg transition-colors text-sm flex items-center justify-center gap-2"
            >
              Open Kiosk <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </div>

        <p className="text-center text-xs text-neutral-400 mt-6">
          Looking to sign in as an organization?{' '}
          <a href="/?mode=signin" className="text-emerald-600 hover:text-emerald-700 font-medium">Sign in here</a>
        </p>
      </div>
    </div>
  );
}
