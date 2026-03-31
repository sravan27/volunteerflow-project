import { useState, useEffect } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { MapPin, Calendar, Users, ExternalLink } from 'lucide-react';

const API = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api').replace(/\/$/, '');

interface OppConfig {
  orgName: string;
  logoBase64: string;
  primaryColor: string;
  accentColor: string;
  mapViewEnabled: boolean;
}

interface Opportunity {
  id: string;
  title: string;
  description: string;
  category: string;
  location: string;
  address: string;
  startDate: string | null;
  spotsLeft: number;
  tags: string[];
}

function fmtDate(d: string | null) {
  if (!d) return null;
  return new Date(d + 'T00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export default function EmbedWidget() {
  const router = useRouter();
  const { orgId } = router.query as { orgId: string };

  const [config, setConfig] = useState<OppConfig | null>(null);
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!orgId) return;
    Promise.all([
      fetch(`${API}/public/${orgId}/board/config`).then(r => r.json()),
      fetch(`${API}/public/${orgId}/board/opportunities`).then(r => r.json()),
    ]).then(([cfg, opps]) => {
      if (cfg.success) setConfig(cfg.data);
      else setError(cfg.error || 'Not available');
      if (opps.success) setOpportunities(opps.data);
    }).catch(() => setError('Could not load'))
      .finally(() => setLoading(false));
  }, [orgId]);

  if (loading) {
    return (
      <div className="flex items-center justify-center p-8 min-h-[160px]">
        <div className="w-5 h-5 border-2 border-neutral-200 border-t-emerald-500 rounded-full animate-spin" />
      </div>
    );
  }

  if (error || !config) {
    return (
      <div className="flex items-center justify-center p-6 text-sm text-neutral-400">
        Opportunities not available.
      </div>
    );
  }

  const accentColor = config.accentColor || config.primaryColor || '#10b981';
  const boardUrl = `${typeof window !== 'undefined' ? window.location.origin : ''}/board/${orgId}`;

  return (
    <>
      <Head>
        <title>Volunteer Opportunities</title>
        {/* Allow embedding from any origin */}
        <meta httpEquiv="X-Frame-Options" content="ALLOWALL" />
      </Head>

      <div className="font-sans text-sm bg-white min-h-screen" style={{ fontFamily: 'system-ui, sans-serif' }}>
        {/* Mini header */}
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-neutral-100">
          <div className="flex items-center gap-2 min-w-0">
            {config.logoBase64 && (
              <img src={config.logoBase64} alt={config.orgName} className="h-6 w-6 rounded object-contain flex-shrink-0" />
            )}
            <span className="font-semibold text-neutral-800 text-sm truncate">{config.orgName}</span>
          </div>
          <a
            href={boardUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex-shrink-0 flex items-center gap-1 text-xs font-medium text-neutral-400 hover:text-neutral-600 transition-colors"
          >
            View all <ExternalLink className="w-3 h-3" />
          </a>
        </div>

        {/* Opportunity list */}
        {opportunities.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-neutral-400">
            <div className="text-3xl mb-2">🙌</div>
            <p className="text-sm">No open opportunities right now.</p>
            <p className="text-xs mt-1">Check back soon!</p>
          </div>
        ) : (
          <div>
            {opportunities.map((opp, i) => (
              <div
                key={opp.id}
                className={`px-4 py-3.5 ${i < opportunities.length - 1 ? 'border-b border-neutral-100' : ''}`}
              >
                <div className="flex items-start justify-between gap-2 mb-1">
                  <div className="font-semibold text-neutral-900 text-[13px] leading-snug">{opp.title}</div>
                  <span className="flex-shrink-0 text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-neutral-100 text-neutral-500">
                    {opp.category}
                  </span>
                </div>
                {opp.description && (
                  <p className="text-xs text-neutral-500 mb-2 line-clamp-1">{opp.description}</p>
                )}
                <div className="flex flex-wrap gap-x-3 gap-y-0.5 mb-2.5">
                  {opp.location && (
                    <span className="flex items-center gap-1 text-[11px] text-neutral-400">
                      <MapPin className="w-3 h-3" />{opp.location}
                    </span>
                  )}
                  {opp.startDate && (
                    <span className="flex items-center gap-1 text-[11px] text-neutral-400">
                      <Calendar className="w-3 h-3" />{fmtDate(opp.startDate)}
                    </span>
                  )}
                  <span className="flex items-center gap-1 text-[11px] text-neutral-400">
                    <Users className="w-3 h-3" />{opp.spotsLeft > 0 ? `${opp.spotsLeft} spot${opp.spotsLeft !== 1 ? 's' : ''} left` : 'Full'}
                  </span>
                </div>
                <a
                  href={`${boardUrl}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`inline-flex items-center gap-1 text-xs font-semibold px-3 py-1.5 rounded-lg text-white transition-opacity hover:opacity-90 ${opp.spotsLeft === 0 ? 'opacity-40 pointer-events-none' : ''}`}
                  style={{ backgroundColor: accentColor }}
                >
                  {opp.spotsLeft === 0 ? 'Full' : 'Learn more →'}
                </a>
              </div>
            ))}
          </div>
        )}

        {/* Footer */}
        <div className="px-4 py-3 border-t border-neutral-100 text-center">
          <a
            href={boardUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs font-medium hover:underline"
            style={{ color: accentColor }}
          >
            View all opportunities →
          </a>
          <p className="text-[10px] text-neutral-300 mt-0.5">Powered by VolunteerFlow</p>
        </div>
      </div>
    </>
  );
}
