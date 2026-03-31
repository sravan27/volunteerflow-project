import { useState, useEffect, useRef, useCallback } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { Search, MapPin, List, Map, Calendar, Users, X, ChevronRight, ExternalLink } from 'lucide-react';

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
  endDate: string | null;
  spotsAvailable: number;
  spotsLeft: number;
  coverImage: string;
  tags: string[];
  contactName: string;
  lat: number | null;
  lng: number | null;
}

// ── Leaflet types ──────────────────────────────────────────────────────────────
declare global {
  interface Window {
    L: any; // eslint-disable-line @typescript-eslint/no-explicit-any
  }
}

function fmtDate(d: string | null) {
  if (!d) return null;
  return new Date(d + 'T00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

const CATEGORIES = ['all', 'Environment', 'Education', 'Health', 'Community', 'Animals', 'Arts', 'Sports', 'Other'];

// ── Map component (loaded client-side only) ───────────────────────────────────
function MapView({ opportunities, accentColor }: { opportunities: Opportunity[]; accentColor: string }) {
  const mapRef = useRef<HTMLDivElement>(null);
  const leafletMap = useRef<any>(null);
  const [leafletReady, setLeafletReady] = useState(false);

  // Load Leaflet CSS + JS from CDN
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.L) { setLeafletReady(true); return; }

    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
    document.head.appendChild(link);

    const script = document.createElement('script');
    script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
    script.onload = () => setLeafletReady(true);
    document.head.appendChild(script);
  }, []);

  // Init map once Leaflet is ready and container is mounted
  useEffect(() => {
    if (!leafletReady || !mapRef.current || leafletMap.current) return;
    const L = window.L;
    leafletMap.current = L.map(mapRef.current, { zoomControl: true }).setView([39.5, -98.35], 4);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19,
    }).addTo(leafletMap.current);
  }, [leafletReady]);

  // Add/refresh markers whenever opportunities change
  useEffect(() => {
    if (!leafletReady || !leafletMap.current) return;
    const L = window.L;
    const map = leafletMap.current;

    // Clear existing markers
    map.eachLayer((layer: any) => { if (layer instanceof L.Marker) map.removeLayer(layer); });

    const icon = L.divIcon({
      className: '',
      html: `<div style="width:28px;height:28px;border-radius:50% 50% 50% 0;background:${accentColor};transform:rotate(-45deg);border:2px solid white;box-shadow:0 2px 6px rgba(0,0,0,0.3)"></div>`,
      iconSize: [28, 28],
      iconAnchor: [14, 28],
      popupAnchor: [0, -30],
    });

    const bounds: [number, number][] = [];
    opportunities.forEach(opp => {
      if (opp.lat == null || opp.lng == null) return;
      bounds.push([opp.lat, opp.lng]);
      const marker = L.marker([opp.lat, opp.lng], { icon });
      marker.bindPopup(`
        <div style="min-width:180px;max-width:260px">
          <div style="font-weight:600;font-size:14px;margin-bottom:4px">${opp.title}</div>
          ${opp.location ? `<div style="font-size:12px;color:#6b7280;margin-bottom:4px">📍 ${opp.location}</div>` : ''}
          ${opp.startDate ? `<div style="font-size:12px;color:#6b7280;margin-bottom:6px">📅 ${fmtDate(opp.startDate)}</div>` : ''}
          <div style="font-size:12px;color:#6b7280">${opp.spotsLeft} spot${opp.spotsLeft !== 1 ? 's' : ''} left</div>
        </div>
      `);
      marker.addTo(map);
    });

    if (bounds.length > 0) {
      map.fitBounds(bounds, { padding: [40, 40], maxZoom: 13 });
    }
  }, [leafletReady, opportunities, accentColor]);

  const withCoords = opportunities.filter(o => o.lat != null && o.lng != null);
  const noCoords = opportunities.filter(o => o.lat == null || o.lng == null);

  return (
    <div>
      <div ref={mapRef} className="w-full rounded-xl overflow-hidden border border-neutral-200 dark:border-neutral-700" style={{ height: 420 }} />
      {!leafletReady && (
        <div className="flex items-center justify-center h-24 text-sm text-neutral-400">Loading map…</div>
      )}
      {withCoords.length === 0 && leafletReady && (
        <div className="mt-3 p-3 rounded-lg bg-amber-50 border border-amber-200 text-sm text-amber-700 text-center">
          No events have location coordinates yet. Showing all events in list below.
        </div>
      )}
      {noCoords.length > 0 && withCoords.length > 0 && (
        <p className="text-xs text-neutral-400 mt-2">
          {noCoords.length} event{noCoords.length !== 1 ? 's' : ''} without coordinates not shown on map.
        </p>
      )}
    </div>
  );
}

// ── Opportunity card ───────────────────────────────────────────────────────────
function OppCard({ opp, accentColor, applyUrl }: { opp: Opportunity; accentColor: string; applyUrl: string }) {
  return (
    <div className="bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl overflow-hidden shadow-sm hover:shadow-md transition-shadow">
      {opp.coverImage && (
        <div className="h-36 overflow-hidden">
          <img src={opp.coverImage} alt="" className="w-full h-full object-cover" />
        </div>
      )}
      <div className="p-4">
        <div className="flex items-start justify-between gap-2 mb-2">
          <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 leading-snug">{opp.title}</h3>
          <span className="flex-shrink-0 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-neutral-100 dark:bg-neutral-700 text-neutral-500 dark:text-neutral-400">
            {opp.category}
          </span>
        </div>
        {opp.description && (
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-3 line-clamp-2">{opp.description}</p>
        )}
        <div className="space-y-1 mb-3">
          {opp.location && (
            <div className="flex items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400">
              <MapPin className="w-3 h-3 flex-shrink-0" />
              <span className="truncate">{opp.location}</span>
            </div>
          )}
          {opp.startDate && (
            <div className="flex items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400">
              <Calendar className="w-3 h-3 flex-shrink-0" />
              <span>{fmtDate(opp.startDate)}{opp.endDate && opp.endDate !== opp.startDate ? ` – ${fmtDate(opp.endDate)}` : ''}</span>
            </div>
          )}
          <div className="flex items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400">
            <Users className="w-3 h-3 flex-shrink-0" />
            <span>{opp.spotsLeft > 0 ? `${opp.spotsLeft} spot${opp.spotsLeft !== 1 ? 's' : ''} left` : 'Full'}</span>
          </div>
        </div>
        {opp.tags.length > 0 && (
          <div className="flex flex-wrap gap-1 mb-3">
            {opp.tags.slice(0, 4).map((tag, i) => (
              <span key={i} className="text-[10px] px-1.5 py-0.5 rounded bg-neutral-100 dark:bg-neutral-700 text-neutral-500 dark:text-neutral-400">
                {tag}
              </span>
            ))}
          </div>
        )}
        <a
          href={applyUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={`flex items-center justify-center gap-1.5 w-full py-2 px-4 rounded-lg text-sm font-semibold text-white transition-opacity hover:opacity-90 ${opp.spotsLeft === 0 ? 'opacity-50 pointer-events-none' : ''}`}
          style={{ backgroundColor: accentColor }}
        >
          {opp.spotsLeft === 0 ? 'Full' : 'Apply →'}
        </a>
      </div>
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function PublicBoard() {
  const router = useRouter();
  const { orgId } = router.query as { orgId: string };

  const [config, setConfig] = useState<OppConfig | null>(null);
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  // Debounce search
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(t);
  }, [search]);

  // Load config
  useEffect(() => {
    if (!orgId) return;
    fetch(`${API}/public/${orgId}/board/config`)
      .then(r => r.json())
      .then(r => {
        if (r.success) setConfig(r.data);
        else setError(r.error || 'Board not available');
      })
      .catch(() => setError('Could not load board'))
      .finally(() => setLoading(false));
  }, [orgId]);

  // Load opportunities
  const loadOpps = useCallback(() => {
    if (!orgId) return;
    const params = new URLSearchParams();
    if (debouncedSearch) params.set('q', debouncedSearch);
    if (category !== 'all') params.set('category', category);
    fetch(`${API}/public/${orgId}/board/opportunities?${params}`)
      .then(r => r.json())
      .then(r => { if (r.success) setOpportunities(r.data); })
      .catch(() => {});
  }, [orgId, debouncedSearch, category]);

  useEffect(() => { loadOpps(); }, [loadOpps]);

  if (loading) {
    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center">
        <div className="w-6 h-6 border-2 border-neutral-300 border-t-emerald-500 rounded-full animate-spin" />
      </div>
    );
  }

  if (error || !config) {
    return (
      <>
        <Head><title>Opportunity Board</title></Head>
        <div className="min-h-screen bg-neutral-50 flex items-center justify-center p-4">
          <div className="text-center max-w-sm">
            <div className="text-5xl mb-4">🔒</div>
            <h1 className="text-xl font-semibold text-neutral-800 mb-2">Board not available</h1>
            <p className="text-neutral-500 text-sm">{error || 'This organization has not enabled their public opportunity board.'}</p>
          </div>
        </div>
      </>
    );
  }

  const applyUrl = `${typeof window !== 'undefined' ? window.location.origin : ''}/apply`;
  const accentColor = config.accentColor || config.primaryColor || '#10b981';

  return (
    <>
      <Head>
        <title>{config.orgName ? `Volunteer Opportunities — ${config.orgName}` : 'Volunteer Opportunities'}</title>
        <meta name="description" content={`Browse and apply for open volunteer opportunities at ${config.orgName}.`} />
      </Head>

      {/* Header */}
      <header className="bg-white border-b border-neutral-200 sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center gap-3">
          {config.logoBase64 && (
            <img src={config.logoBase64} alt={config.orgName} className="h-8 w-8 rounded object-contain" />
          )}
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-neutral-900 truncate">{config.orgName}</p>
            <p className="text-xs text-neutral-400">Volunteer Opportunities</p>
          </div>
          <a
            href={applyUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="hidden sm:flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg text-white transition-opacity hover:opacity-90"
            style={{ backgroundColor: accentColor }}
          >
            Apply now <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-8">
        {/* Hero */}
        <div className="mb-8 text-center">
          <h1 className="text-2xl font-bold text-neutral-900 mb-2">Open Volunteer Opportunities</h1>
          <p className="text-neutral-500 text-sm">Browse available roles and make an impact in your community.</p>
        </div>

        {/* Search + filters + view toggle */}
        <div className="flex flex-col sm:flex-row gap-3 mb-6">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400" />
            <input
              type="text"
              placeholder="Search opportunities…"
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="w-full pl-9 pr-8 py-2.5 text-sm border border-neutral-200 rounded-lg bg-white text-neutral-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 placeholder-neutral-400"
            />
            {search && (
              <button onClick={() => setSearch('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600">
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <select
            value={category}
            onChange={e => setCategory(e.target.value)}
            className="px-3 py-2.5 text-sm border border-neutral-200 rounded-lg bg-white text-neutral-700 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          >
            {CATEGORIES.map(c => (
              <option key={c} value={c}>{c === 'all' ? 'All categories' : c}</option>
            ))}
          </select>
          {config.mapViewEnabled && (
            <div className="flex border border-neutral-200 rounded-lg overflow-hidden">
              <button
                onClick={() => setViewMode('list')}
                className={`flex items-center gap-1.5 px-3 py-2 text-sm font-medium transition-colors ${viewMode === 'list' ? 'text-white' : 'text-neutral-500 hover:bg-neutral-50'}`}
                style={viewMode === 'list' ? { backgroundColor: accentColor } : undefined}
              >
                <List className="w-4 h-4" /> List
              </button>
              <button
                onClick={() => setViewMode('map')}
                className={`flex items-center gap-1.5 px-3 py-2 text-sm font-medium transition-colors ${viewMode === 'map' ? 'text-white' : 'text-neutral-500 hover:bg-neutral-50'}`}
                style={viewMode === 'map' ? { backgroundColor: accentColor } : undefined}
              >
                <Map className="w-4 h-4" /> Map
              </button>
            </div>
          )}
        </div>

        {/* Count */}
        <p className="text-xs text-neutral-400 mb-4">
          {opportunities.length === 0 ? 'No opportunities found' : `${opportunities.length} opportunit${opportunities.length !== 1 ? 'ies' : 'y'} found`}
        </p>

        {/* Map view */}
        {viewMode === 'map' && config.mapViewEnabled && (
          <div className="mb-8">
            <MapView opportunities={opportunities} accentColor={accentColor} />
          </div>
        )}

        {/* List view */}
        {opportunities.length === 0 ? (
          <div className="text-center py-16">
            <div className="text-4xl mb-3">🔍</div>
            <p className="text-neutral-500 text-sm">No open opportunities match your search.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {opportunities.map(opp => (
              <OppCard key={opp.id} opp={opp} accentColor={accentColor} applyUrl={applyUrl} />
            ))}
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="mt-16 border-t border-neutral-100 py-6 text-center">
        <p className="text-xs text-neutral-400">
          Powered by <a href="/" className="hover:underline text-neutral-500">VolunteerFlow</a>
        </p>
      </footer>
    </>
  );
}
