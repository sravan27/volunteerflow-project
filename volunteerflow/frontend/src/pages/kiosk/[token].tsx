/**
 * /kiosk/[token]
 *
 * Tablet/kiosk check-in portal.
 *
 * REUSED:
 *  - GET  /api/checkin/public/:token          → event info
 *  - POST /api/checkin/public/:token          → check-in by email (existing volunteers)
 *  - POST /api/checkin/public/:token/checkout → check-out
 *  - publicFetch pattern from /checkin/[token].tsx
 *
 * NEW (minimal backend additions):
 *  - GET  /api/checkin/public/:token/search   → search volunteers by name/email/phone
 *  - POST /api/checkin/public/:token/register → register new volunteer + check-in
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { QRCodeSVG } from 'qrcode.react';

// ─── API ──────────────────────────────────────────────────────────────────────

import { apiBase as BASE_URL } from '@/lib/apiBase';

async function publicFetch<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const json = await res.json().catch(() => ({})) as { success?: boolean; data?: T; error?: string };
  if (!res.ok) throw new Error(json.error ?? `HTTP ${res.status}`);
  return (json?.success !== undefined && 'data' in json ? json.data : json) as T;
}

// ─── Types ────────────────────────────────────────────────────────────────────

interface EventInfo {
  tokenId: string;
  eventId: string;
  eventTitle: string;
  startDate: string | null;
  endDate: string | null;
  location: string;
  orgName: string;
  label: string;
  squareConnected: boolean;
  terminalDeviceConfigured: boolean;
  signupMode: 'apply' | 'qr';
  orgId: string | null;
}

interface VolunteerResult {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  avatar: string | null;
  checkedIn: boolean;
  checkinId: string | null;
  checkedInAt: string | null;
}

interface CheckinResult {
  checkinId: string;
  alreadyCheckedIn: boolean;
  checkedInAt: string;
  volunteerId?: string;
  volunteerName?: string;
}

interface CheckoutResult {
  id: string;
  checked_in_at: string;
  checked_out_at: string;
  hours_logged: number;
}

interface KioskProduct {
  id: string;
  name: string;
  description: string;
  priceCents: number;
}

interface CartItem extends KioskProduct {
  qty: number;
}

type Screen =
  | 'home'
  | 'search'
  | 'confirm'
  | 'success'
  | 'checkout-confirm'
  | 'checkout-success'
  | 'register'
  | 'sales-menu'
  | 'sales-cart'
  | 'sales-pay'
  | 'sales-receipt'
  | 'sales-success'
  | 'signup-qr';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

function formatDate(iso: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }) +
    ' · ' + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

function Avatar({ vol, size = 56 }: { vol: VolunteerResult; size?: number }) {
  const initials = `${vol.firstName[0] ?? ''}${vol.lastName[0] ?? ''}`.toUpperCase();
  const colors = ['#10b981','#3b82f6','#8b5cf6','#f59e0b','#ec4899','#ef4444'];
  const color  = colors[(vol.firstName.charCodeAt(0) + vol.lastName.charCodeAt(0)) % colors.length];
  if (vol.avatar) {
    return <img src={vol.avatar} alt={initials} style={{ width: size, height: size, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />;
  }
  return (
    <div style={{ width: size, height: size, borderRadius: '50%', background: color, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: size * 0.36, fontWeight: 700, color: 'white', flexShrink: 0, letterSpacing: '0.5px' }}>
      {initials}
    </div>
  );
}

// ─── Sub-screens ──────────────────────────────────────────────────────────────

function HomeScreen({ event, onAction }: {
  event: EventInfo;
  onAction: (mode: 'checkin' | 'checkout' | 'register' | 'sales' | 'signup') => void;
}) {
  const now = new Date();
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', flex: 1, padding: '32px 24px', gap: 40 }}>
      {/* Clock */}
      <div style={{ textAlign: 'center' }}>
        <div style={{ fontSize: 'clamp(48px, 10vw, 80px)', fontWeight: 700, color: '#0f172a', lineHeight: 1, letterSpacing: '-2px' }}>
          {now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}
        </div>
        <div style={{ fontSize: 16, color: '#94a3b8', fontWeight: 500, marginTop: 6 }}>
          {now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
        </div>
      </div>

      {/* Event card */}
      <div style={{ background: 'white', border: '1.5px solid #e2e8f0', borderRadius: 20, padding: '20px 28px', maxWidth: 420, width: '100%', textAlign: 'center', boxShadow: '0 4px 20px rgba(0,0,0,0.06)' }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: '#10b981', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: 8 }}>
          {event.orgName}
        </div>
        <div style={{ fontSize: 'clamp(18px, 4vw, 24px)', fontWeight: 700, color: '#0f172a', marginBottom: 6, lineHeight: 1.3 }}>
          {event.eventTitle}
        </div>
        {event.label && (
          <div style={{ fontSize: 13, color: '#64748b', marginBottom: 4 }}>{event.label}</div>
        )}
        {event.startDate && (
          <div style={{ fontSize: 14, color: '#94a3b8', marginTop: 8 }}>{formatDate(event.startDate)}</div>
        )}
        {event.location && (
          <div style={{ fontSize: 14, color: '#94a3b8', marginTop: 4 }}>📍 {event.location}</div>
        )}
      </div>

      {/* Action buttons */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14, width: '100%', maxWidth: 420 }}>
        <button
          onClick={() => onAction('checkin')}
          style={{ height: 72, borderRadius: 18, border: 'none', background: 'linear-gradient(135deg,#10b981,#059669)', color: 'white', fontSize: 'clamp(18px,4vw,22px)', fontWeight: 700, cursor: 'pointer', boxShadow: '0 6px 20px rgba(16,185,129,0.35)', transition: 'transform 0.12s, box-shadow 0.12s', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10 }}
          onPointerDown={e => (e.currentTarget.style.transform = 'scale(0.97)')}
          onPointerUp={e => (e.currentTarget.style.transform = 'scale(1)')}
        >
          <svg width="24" height="24" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
          Check In
        </button>

        <button
          onClick={() => onAction('checkout')}
          style={{ height: 72, borderRadius: 18, border: '2px solid #e2e8f0', background: 'white', color: '#334155', fontSize: 'clamp(18px,4vw,22px)', fontWeight: 700, cursor: 'pointer', transition: 'transform 0.12s, border-color 0.12s', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10 }}
          onPointerDown={e => (e.currentTarget.style.transform = 'scale(0.97)')}
          onPointerUp={e => (e.currentTarget.style.transform = 'scale(1)')}
        >
          <svg width="24" height="24" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2h6a2 2 0 012 2v1" /></svg>
          Check Out
        </button>

        <button
          onClick={() => onAction('register')}
          style={{ height: 56, borderRadius: 14, border: 'none', background: '#f1f5f9', color: '#475569', fontSize: 16, fontWeight: 600, cursor: 'pointer', transition: 'transform 0.12s, background 0.12s' }}
          onPointerDown={e => (e.currentTarget.style.transform = 'scale(0.97)')}
          onPointerUp={e => (e.currentTarget.style.transform = 'scale(1)')}
        >
          New Volunteer? Register Here
        </button>

        {event.squareConnected && (
          <button
            onClick={() => onAction('sales')}
            style={{ height: 56, borderRadius: 14, border: 'none', background: '#1e293b', color: 'white', fontSize: 16, fontWeight: 600, cursor: 'pointer', transition: 'transform 0.12s, background 0.12s', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}
            onPointerDown={e => (e.currentTarget.style.transform = 'scale(0.97)')}
            onPointerUp={e => (e.currentTarget.style.transform = 'scale(1)')}
          >
            🛒 Sales
          </button>
        )}

        <button
          onClick={() => onAction('signup')}
          style={{ height: 56, borderRadius: 14, border: '1.5px solid #e2e8f0', background: 'white', color: '#475569', fontSize: 15, fontWeight: 600, cursor: 'pointer', transition: 'transform 0.12s', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}
          onPointerDown={e => (e.currentTarget.style.transform = 'scale(0.97)')}
          onPointerUp={e => (e.currentTarget.style.transform = 'scale(1)')}
        >
          📋 Volunteer Sign-Up
        </button>
      </div>
    </div>
  );
}

function SearchScreen({ token, mode, onSelect, onBack }: {
  token: string;
  mode: 'checkin' | 'checkout';
  onSelect: (vol: VolunteerResult) => void;
  onBack: () => void;
}) {
  const [query, setQuery]       = useState('');
  const [results, setResults]   = useState<VolunteerResult[]>([]);
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState<string | null>(null);
  const debounceRef             = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inputRef                = useRef<HTMLInputElement>(null);

  useEffect(() => { inputRef.current?.focus(); }, []);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (query.trim().length < 2) { setResults([]); return; }
    debounceRef.current = setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await publicFetch<VolunteerResult[]>(
          'GET', `/checkin/public/${token}/search?q=${encodeURIComponent(query.trim())}`
        );
        // Filter: check-in mode hides already-checked-in; checkout mode shows only checked-in
        const filtered = mode === 'checkin'
          ? data
          : data.filter(v => v.checkedIn);
        setResults(filtered);
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setLoading(false);
      }
    }, 280);
  }, [query, token, mode]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, padding: '24px 24px 32px' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24 }}>
        <button onClick={onBack} style={{ width: 44, height: 44, borderRadius: 12, border: '1.5px solid #e2e8f0', background: 'white', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" /></svg>
        </button>
        <div>
          <div style={{ fontSize: 20, fontWeight: 700, color: '#0f172a' }}>
            {mode === 'checkin' ? 'Find Your Name' : 'Check Out'}
          </div>
          <div style={{ fontSize: 13, color: '#94a3b8', marginTop: 1 }}>
            {mode === 'checkin' ? 'Search by name, email, or phone' : 'Search to log your hours'}
          </div>
        </div>
      </div>

      {/* Search input */}
      <div style={{ position: 'relative', marginBottom: 20 }}>
        <svg style={{ position: 'absolute', left: 16, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><circle cx="11" cy="11" r="8" /><path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35" /></svg>
        <input
          ref={inputRef}
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="Type your name or email…"
          style={{ width: '100%', height: 60, paddingLeft: 48, paddingRight: 20, fontSize: 18, border: '2px solid #e2e8f0', borderRadius: 16, outline: 'none', background: 'white', boxSizing: 'border-box', fontFamily: 'inherit', transition: 'border-color 0.15s' }}
          onFocus={e => (e.target.style.borderColor = '#10b981')}
          onBlur={e => (e.target.style.borderColor = '#e2e8f0')}
        />
        {loading && (
          <div style={{ position: 'absolute', right: 16, top: '50%', transform: 'translateY(-50%)' }}>
            <div style={{ width: 20, height: 20, border: '2px solid #10b981', borderTopColor: 'transparent', borderRadius: '50%', animation: 'spin 0.7s linear infinite' }} />
          </div>
        )}
      </div>

      {error && (
        <div style={{ background: '#fef2f2', border: '1.5px solid #fecaca', borderRadius: 12, padding: '12px 16px', color: '#dc2626', fontSize: 14, marginBottom: 16 }}>
          {error}
        </div>
      )}

      {/* Results */}
      <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }}>
        {query.trim().length >= 2 && !loading && results.length === 0 && !error && (
          <div style={{ textAlign: 'center', padding: '40px 20px', color: '#94a3b8' }}>
            <div style={{ fontSize: 40, marginBottom: 12 }}>🔍</div>
            <div style={{ fontSize: 16, fontWeight: 600, color: '#64748b' }}>No volunteers found</div>
            <div style={{ fontSize: 14, marginTop: 6 }}>
              {mode === 'checkin' ? 'Try a different search, or use Register.' : 'Make sure you checked in first.'}
            </div>
          </div>
        )}

        {results.map(vol => (
          <button
            key={vol.id}
            onClick={() => onSelect(vol)}
            style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '14px 18px', background: 'white', border: `2px solid ${vol.checkedIn && mode === 'checkin' ? '#fde68a' : '#e2e8f0'}`, borderRadius: 16, cursor: 'pointer', textAlign: 'left', transition: 'border-color 0.15s, box-shadow 0.15s', boxShadow: '0 1px 4px rgba(0,0,0,0.04)' }}
            onPointerEnter={e => { e.currentTarget.style.borderColor = '#10b981'; e.currentTarget.style.boxShadow = '0 4px 16px rgba(16,185,129,0.12)'; }}
            onPointerLeave={e => { e.currentTarget.style.borderColor = vol.checkedIn && mode === 'checkin' ? '#fde68a' : '#e2e8f0'; e.currentTarget.style.boxShadow = '0 1px 4px rgba(0,0,0,0.04)'; }}
          >
            <Avatar vol={vol} size={48} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 17, fontWeight: 700, color: '#0f172a' }}>
                {vol.firstName} {vol.lastName}
              </div>
              <div style={{ fontSize: 13, color: '#94a3b8', marginTop: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {vol.email}
              </div>
            </div>
            {vol.checkedIn && (
              <span style={{ fontSize: 11, fontWeight: 700, background: '#d1fae5', color: '#065f46', padding: '4px 10px', borderRadius: 99, flexShrink: 0, textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                Checked In
              </span>
            )}
            <svg style={{ color: '#cbd5e1', flexShrink: 0 }} width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" /></svg>
          </button>
        ))}
      </div>
    </div>
  );
}

// Square-POS palette — vivid solid colors picked deterministically by product id.
const TILE_PALETTE = [
  '#1e88e5', '#43a047', '#e53935', '#fb8c00', '#8e24aa',
  '#00897b', '#3949ab', '#d81b60', '#7cb342', '#fdd835',
  '#5e35b1', '#00acc1', '#f4511e', '#6d4c41', '#546e7a',
];
function tileColor(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return TILE_PALETTE[Math.abs(h) % TILE_PALETTE.length];
}
// Yellow tile needs dark text for contrast.
function tileTextColor(bg: string): string {
  return bg === '#fdd835' ? '#1a1a1a' : '#ffffff';
}

function SalesMenuScreen({ token, onAddToCart, onUpdateQty, cart, onCharge, onBack }: {
  token: string;
  onAddToCart: (product: KioskProduct) => void;
  onUpdateQty: (id: string, delta: number) => void;
  cart: CartItem[];
  onCharge: () => void;
  onBack: () => void;
}) {
  const [products, setProducts] = useState<KioskProduct[]>([]);
  const [loading, setLoading]   = useState(true);
  const [error, setError]       = useState<string | null>(null);
  const total = cart.reduce((s, i) => s + i.priceCents * i.qty, 0);
  const cartCount = cart.reduce((s, i) => s + i.qty, 0);

  useEffect(() => {
    publicFetch<KioskProduct[]>('GET', `/checkin/public/${token}/products`)
      .then(setProducts)
      .catch(e => setError((e as Error).message))
      .finally(() => setLoading(false));
  }, [token]);

  const isEmpty = !loading && !error && products.length === 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, width: '100%', background: '#f6f7f9' }}>
      <style>{`
        @keyframes vfShimmer { 0%{background-position:200% 0} 100%{background-position:-200% 0} }
        .vf-pos-layout { display: grid; grid-template-columns: 1fr 360px; gap: 0; flex: 1; min-height: 0; }
        @media (max-width: 900px) { .vf-pos-layout { grid-template-columns: 1fr; } .vf-pos-ticket { display: none; } }
        .vf-tile { box-shadow: 0 1px 0 rgba(0,0,0,0.05); transition: transform 0.08s ease, filter 0.12s; }
        .vf-tile:hover { filter: brightness(1.06); }
        .vf-tile:active { transform: scale(0.97); }
      `}</style>

      {/* Top bar */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 18px', background: 'white', borderBottom: '1px solid #e5e7eb' }}>
        <button
          onClick={onBack}
          aria-label="Back"
          style={{ width: 40, height: 40, borderRadius: 10, border: '1px solid #e5e7eb', background: 'white', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
        >
          <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="#0f172a" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" /></svg>
        </button>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 18, fontWeight: 800, color: '#0f172a', letterSpacing: '-0.01em' }}>Current Sale</div>
          <div style={{ fontSize: 12, color: '#6b7280' }}>{cartCount === 0 ? 'No items yet — tap a tile to add' : `${cartCount} item${cartCount !== 1 ? 's' : ''} on this ticket`}</div>
        </div>
        <div style={{ fontSize: 22, fontWeight: 800, color: '#0f172a', letterSpacing: '-0.01em' }}>${(total / 100).toFixed(2)}</div>
      </div>

      <div className="vf-pos-layout">
        {/* Tile grid */}
        <div style={{ padding: 12, overflowY: 'auto' }}>
          {loading && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 6 }}>
              {Array.from({ length: 12 }).map((_, i) => (
                <div key={i} style={{ aspectRatio: '1 / 1', borderRadius: 6, background: 'linear-gradient(110deg,#e5e7eb 8%,#d1d5db 18%,#e5e7eb 33%)', backgroundSize: '200% 100%', animation: 'vfShimmer 1.4s linear infinite' }} />
              ))}
            </div>
          )}
          {error && (
            <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 8, padding: '12px 14px', color: '#dc2626', fontSize: 14 }}>{error}</div>
          )}
          {isEmpty && (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '80px 20px', textAlign: 'center' }}>
              <div style={{ width: 84, height: 84, borderRadius: 16, background: '#e5e7eb', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 18, fontSize: 38 }}>🛍️</div>
              <div style={{ fontSize: 17, fontWeight: 700, color: '#0f172a', marginBottom: 6 }}>No items configured</div>
              <div style={{ fontSize: 14, color: '#6b7280', maxWidth: 320 }}>Add items in your dashboard under Portal → Sales → Product Catalog.</div>
            </div>
          )}
          {!loading && !error && products.length > 0 && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 6 }}>
              {products.map(p => {
                const bg = tileColor(p.id);
                const fg = tileTextColor(bg);
                return (
                  <button
                    key={p.id}
                    className="vf-tile"
                    onClick={() => onAddToCart(p)}
                    style={{
                      aspectRatio: '1 / 1',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      borderRadius: 6,
                      border: 'none',
                      background: bg,
                      color: fg,
                      padding: '14px 14px 12px',
                      cursor: 'pointer',
                      textAlign: 'left',
                    }}
                  >
                    <div style={{ fontSize: 16, fontWeight: 700, lineHeight: 1.2, display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{p.name}</div>
                    <div style={{ fontSize: 18, fontWeight: 800, letterSpacing: '-0.01em' }}>${(p.priceCents / 100).toFixed(2)}</div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Ticket sidebar */}
        <aside className="vf-pos-ticket" style={{ background: 'white', borderLeft: '1px solid #e5e7eb', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
          <div style={{ padding: '14px 18px', borderBottom: '1px solid #e5e7eb' }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: '#6b7280', textTransform: 'uppercase', letterSpacing: 0.5 }}>Ticket</div>
          </div>
          <div style={{ flex: 1, overflowY: 'auto', padding: '8px 0' }}>
            {cart.length === 0 ? (
              <div style={{ padding: '40px 20px', textAlign: 'center', color: '#9ca3af', fontSize: 14 }}>
                Tap items on the left to start a sale.
              </div>
            ) : (
              cart.map(item => (
                <div key={item.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 18px', borderBottom: '1px solid #f3f4f6' }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 700, color: '#0f172a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.name}</div>
                    <div style={{ fontSize: 12, color: '#6b7280' }}>${(item.priceCents / 100).toFixed(2)}</div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <button onClick={() => onUpdateQty(item.id, -1)} aria-label="Decrease" style={{ width: 30, height: 30, borderRadius: 8, border: '1px solid #e5e7eb', background: 'white', fontSize: 18, lineHeight: 1, cursor: 'pointer', color: '#0f172a' }}>−</button>
                    <span style={{ fontSize: 15, fontWeight: 700, minWidth: 18, textAlign: 'center' }}>{item.qty}</span>
                    <button onClick={() => onUpdateQty(item.id, 1)} aria-label="Increase" style={{ width: 30, height: 30, borderRadius: 8, border: '1px solid #e5e7eb', background: 'white', fontSize: 18, lineHeight: 1, cursor: 'pointer', color: '#0f172a' }}>+</button>
                  </div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: '#0f172a', width: 64, textAlign: 'right' }}>
                    ${((item.priceCents * item.qty) / 100).toFixed(2)}
                  </div>
                </div>
              ))
            )}
          </div>
          <div style={{ borderTop: '1px solid #e5e7eb', padding: '14px 18px 18px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 12 }}>
              <span style={{ fontSize: 14, fontWeight: 600, color: '#6b7280' }}>Total</span>
              <span style={{ fontSize: 26, fontWeight: 800, color: '#0f172a', letterSpacing: '-0.02em' }}>${(total / 100).toFixed(2)}</span>
            </div>
            <button
              onClick={onCharge}
              disabled={cart.length === 0}
              style={{
                width: '100%',
                height: 56,
                borderRadius: 10,
                border: 'none',
                background: cart.length === 0 ? '#e5e7eb' : '#0a8754',
                color: cart.length === 0 ? '#9ca3af' : 'white',
                fontSize: 18,
                fontWeight: 800,
                cursor: cart.length === 0 ? 'not-allowed' : 'pointer',
                letterSpacing: '0.01em',
              }}
            >
              {cart.length === 0 ? 'Charge' : `Charge $${(total / 100).toFixed(2)}`}
            </button>
          </div>
        </aside>
      </div>

      {/* Narrow-screen bottom bar (Charge) — visible when sidebar hidden */}
      {cartCount > 0 && (
        <div style={{ display: 'none' }} />
      )}
      <div className="vf-pos-mobile-bar" style={{ display: 'none' }} />
      <style>{`
        @media (max-width: 900px) {
          .vf-pos-mobile-bar { display: ${cart.length > 0 ? 'block' : 'none'} !important; position: sticky; bottom: 0; padding: 10px 12px 14px; background: linear-gradient(to top, white 70%, rgba(255,255,255,0)); }
        }
      `}</style>
      <div className="vf-pos-mobile-bar">
        <button
          onClick={onCharge}
          disabled={cart.length === 0}
          style={{ width: '100%', height: 56, borderRadius: 10, border: 'none', background: '#0a8754', color: 'white', fontSize: 18, fontWeight: 800, cursor: 'pointer' }}
        >
          Charge ${(total / 100).toFixed(2)}
        </button>
      </div>
    </div>
  );
}

function SalesCartScreen({ cart, onUpdateQty, onCharge, onBack }: {
  cart: CartItem[];
  onUpdateQty: (id: string, delta: number) => void;
  onCharge: () => void;
  onBack: () => void;
}) {
  const total = cart.reduce((s, i) => s + i.priceCents * i.qty, 0);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, padding: '24px 24px 32px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24 }}>
        <button onClick={onBack} style={{ width: 44, height: 44, borderRadius: 12, border: '1.5px solid #e2e8f0', background: 'white', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" /></svg>
        </button>
        <div style={{ fontSize: 20, fontWeight: 700, color: '#0f172a' }}>Your Cart</div>
      </div>

      <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }}>
        {cart.map(item => (
          <div key={item.id} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '14px 18px', background: 'white', border: '1.5px solid #e2e8f0', borderRadius: 16, boxShadow: '0 1px 4px rgba(0,0,0,0.04)' }}>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 16, fontWeight: 700, color: '#0f172a' }}>{item.name}</div>
              <div style={{ fontSize: 14, color: '#64748b' }}>${(item.priceCents / 100).toFixed(2)} each</div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <button onClick={() => onUpdateQty(item.id, -1)} style={{ width: 36, height: 36, borderRadius: 10, border: '1.5px solid #e2e8f0', background: 'white', fontSize: 20, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>−</button>
              <span style={{ fontSize: 18, fontWeight: 700, width: 24, textAlign: 'center' }}>{item.qty}</span>
              <button onClick={() => onUpdateQty(item.id, 1)} style={{ width: 36, height: 36, borderRadius: 10, border: '1.5px solid #e2e8f0', background: 'white', fontSize: 20, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>+</button>
            </div>
            <div style={{ fontSize: 16, fontWeight: 700, color: '#0f172a', width: 72, textAlign: 'right' }}>
              ${((item.priceCents * item.qty) / 100).toFixed(2)}
            </div>
          </div>
        ))}
      </div>

      <div style={{ borderTop: '1.5px solid #e2e8f0', paddingTop: 20, marginTop: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
          <span style={{ fontSize: 18, fontWeight: 600, color: '#475569' }}>Total</span>
          <span style={{ fontSize: 24, fontWeight: 800, color: '#0f172a' }}>${(total / 100).toFixed(2)}</span>
        </div>
        <button
          onClick={onCharge}
          style={{ width: '100%', height: 64, borderRadius: 18, border: 'none', background: 'linear-gradient(135deg,#10b981,#059669)', color: 'white', fontSize: 20, fontWeight: 700, cursor: 'pointer', boxShadow: '0 6px 20px rgba(16,185,129,0.35)' }}
        >
          Charge ${(total / 100).toFixed(2)}
        </button>
      </div>
    </div>
  );
}

function SalesPayScreen({ token, cart, eventId, onSuccess, onBack }: {
  token: string;
  cart: CartItem[];
  eventId: string;
  onSuccess: (amountCents: number) => void;
  onBack: () => void;
}) {
  const cardRef = useRef<HTMLDivElement>(null);
  const paymentRef = useRef<{ card: unknown } | null>(null);
  // readerOnline: null = still detecting, true = use reader, false = manual fallback
  const [readerOnline, setReaderOnline] = useState<boolean | null>(null);
  const [showManual, setShowManual] = useState(false); // override toggle
  const [loading, setLoading]   = useState(true);
  const [paying, setPaying]     = useState(false);
  const [error, setError]       = useState<string | null>(null);
  const [readerStatus, setReaderStatus] = useState<'idle' | 'sending' | 'waiting' | 'canceling'>('idle');
  const [readerCheckoutId, setReaderCheckoutId] = useState<string | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const amountCents = cart.reduce((s, i) => s + i.priceCents * i.qty, 0);
  const useManual = readerOnline === false || showManual;

  // Detect reader once on mount.
  useEffect(() => {
    let alive = true;
    publicFetch<{ connected: boolean }>('GET', `/kiosk/terminal/reader-status?kioskToken=${encodeURIComponent(token)}`)
      .then(r => { if (alive) setReaderOnline(!!r.connected); })
      .catch(() => { if (alive) setReaderOnline(false); });
    return () => { alive = false; };
  }, [token]);

  // Only initialize the Web Payments SDK when user is in manual-entry mode.
  // Reader mode doesn't need it (server hits Terminal API directly).
  useEffect(() => {
    if (!useManual) { setLoading(false); return; }
    let mounted = true;
    const appId = process.env.NEXT_PUBLIC_SQUARE_APP_ID;
    if (!appId || !cardRef.current) { setLoading(false); return; }

    async function initSquare() {
      try {
        // Wait up to 6 s for the SDK script to finish loading
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        let sq = (window as any).Square;
        if (!sq) {
          await new Promise<void>((resolve, reject) => {
            const deadline = Date.now() + 6_000;
            const check = setInterval(() => {
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              if ((window as any).Square) { clearInterval(check); resolve(); }
              else if (Date.now() > deadline) { clearInterval(check); reject(new Error('Square SDK not loaded')); }
            }, 200);
          });
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          sq = (window as any).Square;
        }
        const payments = sq.payments(appId);
        const card = await payments.card();
        if (!mounted) return;
        await card.attach(cardRef.current);
        paymentRef.current = { card };
        setLoading(false);
      } catch (e) {
        if (mounted) { setError((e as Error).message); setLoading(false); }
      }
    }
    setLoading(true);
    initSquare();
    return () => { mounted = false; };
  }, [useManual]);

  // Cleanup poll on unmount
  useEffect(() => () => { if (pollRef.current) clearInterval(pollRef.current); }, []);

  const startReaderCheckout = async () => {
    setError(null);
    setReaderStatus('sending');
    try {
      const r = await publicFetch<{ checkoutId: string; status: string }>('POST', '/kiosk/terminal/checkout', {
        kioskToken: token,
        amountCents,
        eventId,
        items: cart.map(i => ({ id: i.id, name: i.name, qty: i.qty, priceCents: i.priceCents })),
      });
      setReaderCheckoutId(r.checkoutId);
      setReaderStatus('waiting');
      // Begin polling
      pollRef.current = setInterval(async () => {
        try {
          const p = await publicFetch<{ status: string; cancelReason: string | null }>(
            'GET',
            `/kiosk/terminal/checkout/${encodeURIComponent(r.checkoutId)}?kioskToken=${encodeURIComponent(token)}`
          );
          if (p.status === 'COMPLETED') {
            if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; }
            setReaderStatus('idle');
            onSuccess(amountCents);
          } else if (p.status === 'CANCELED' || p.status === 'CANCEL_REQUESTED') {
            if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; }
            setReaderStatus('idle');
            setReaderCheckoutId(null);
            setError(p.cancelReason ? `Canceled: ${p.cancelReason}` : 'Payment canceled at the reader.');
          }
        } catch (e) {
          // Keep polling on transient errors; surface only the latest message
          setError((e as Error).message);
        }
      }, 2000);
    } catch (e) {
      setReaderStatus('idle');
      setError((e as Error).message);
    }
  };

  const cancelReaderCheckout = async () => {
    if (!readerCheckoutId) return;
    setReaderStatus('canceling');
    try {
      await publicFetch('POST', `/kiosk/terminal/checkout/${encodeURIComponent(readerCheckoutId)}/cancel`, { kioskToken: token });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; }
      setReaderStatus('idle');
      setReaderCheckoutId(null);
    }
  };

  const handlePay = async () => {
    if (!paymentRef.current?.card) return;
    setPaying(true);
    setError(null);
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const result = await (paymentRef.current.card as any).tokenize();
      if (result.status !== 'OK') throw new Error(result.errors?.[0]?.message || 'Card tokenization failed');

      await publicFetch('POST', '/kiosk/payment', {
        kioskToken: token,
        cardNonce: result.token,
        amountCents,
        eventId,
        items: cart.map(i => ({ id: i.id, name: i.name, qty: i.qty, priceCents: i.priceCents })),
      });
      onSuccess(amountCents);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPaying(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, padding: '24px', alignItems: 'center', justifyContent: 'center', gap: 24 }}>
      <div style={{ width: '100%', maxWidth: 440 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 28 }}>
          <button onClick={onBack} style={{ width: 44, height: 44, borderRadius: 12, border: '1.5px solid #e2e8f0', background: 'white', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" /></svg>
          </button>
          <div>
            <div style={{ fontSize: 20, fontWeight: 700, color: '#0f172a' }}>Pay</div>
            <div style={{ fontSize: 14, color: '#94a3b8' }}>Total: <strong style={{ color: '#0f172a' }}>${(amountCents / 100).toFixed(2)}</strong></div>
          </div>
        </div>

        {readerOnline === null && (
          <div style={{ textAlign: 'center', padding: '24px 12px', color: '#94a3b8', fontSize: 14 }}>
            Detecting card reader…
          </div>
        )}

        {error && (
          <div style={{ background: '#fef2f2', border: '1.5px solid #fecaca', borderRadius: 12, padding: '12px 16px', color: '#dc2626', fontSize: 14, marginBottom: 16 }}>
            {error}
          </div>
        )}

        {/* Card Reader pane (auto-shown when reader online and user hasn't switched) */}
        {readerOnline === true && !showManual && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 18, padding: '24px 12px' }}>
            <div style={{ width: 88, height: 88, borderRadius: 24, background: readerStatus === 'waiting' ? '#ecfdf5' : '#f1f5f9', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke={readerStatus === 'waiting' ? '#10b981' : '#64748b'} strokeWidth={1.8}>
                <rect x="2" y="6" width="20" height="12" rx="2" />
                <path d="M2 10h20" />
                <path d="M6 14h4" />
              </svg>
            </div>
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: 18, fontWeight: 700, color: '#0f172a', marginBottom: 4 }}>
                {readerStatus === 'waiting' ? 'Waiting for card…' : 'Send to Card Reader'}
              </div>
              <div style={{ fontSize: 14, color: '#64748b', maxWidth: 320 }}>
                {readerStatus === 'waiting'
                  ? 'Customer should tap, insert, or swipe their card on the Square Terminal.'
                  : `Total $${(amountCents / 100).toFixed(2)} will be sent to the paired Square Terminal.`}
              </div>
            </div>
            {readerStatus === 'idle' && (
              <button
                onClick={startReaderCheckout}
                style={{ width: '100%', height: 64, borderRadius: 18, border: 'none', background: 'linear-gradient(135deg,#10b981,#059669)', color: 'white', fontSize: 20, fontWeight: 700, cursor: 'pointer', boxShadow: '0 6px 20px rgba(16,185,129,0.35)' }}
              >
                Send ${(amountCents / 100).toFixed(2)} to Reader
              </button>
            )}
            {readerStatus === 'sending' && (
              <button disabled style={{ width: '100%', height: 64, borderRadius: 18, border: 'none', background: '#94a3b8', color: 'white', fontSize: 18, fontWeight: 700 }}>
                Sending to Reader…
              </button>
            )}
            {readerStatus === 'waiting' && (
              <button
                onClick={cancelReaderCheckout}
                style={{ width: '100%', height: 56, borderRadius: 16, border: '1.5px solid #fecaca', background: 'white', color: '#dc2626', fontSize: 16, fontWeight: 700, cursor: 'pointer' }}
              >
                Cancel Reader Checkout
              </button>
            )}
            {readerStatus === 'canceling' && (
              <button disabled style={{ width: '100%', height: 56, borderRadius: 16, border: 'none', background: '#f1f5f9', color: '#64748b', fontSize: 16, fontWeight: 700 }}>
                Canceling…
              </button>
            )}
            {readerStatus === 'idle' && (
              <button
                onClick={() => setShowManual(true)}
                style={{ marginTop: 4, padding: '8px 12px', background: 'transparent', border: 'none', color: '#64748b', fontSize: 13, cursor: 'pointer', textDecoration: 'underline' }}
              >
                Or type card manually
              </button>
            )}
          </div>
        )}

        {/* Manual Entry pane (used when reader offline or user opted in) */}
        {useManual && (
          <>
            {loading && <div style={{ textAlign: 'center', padding: 32, color: '#94a3b8' }}>Loading payment form…</div>}
            <div ref={cardRef} style={{ marginBottom: 20 }} />
            {!loading && (
              <button
                onClick={handlePay}
                disabled={paying}
                style={{ width: '100%', height: 64, borderRadius: 18, border: 'none', background: paying ? '#94a3b8' : 'linear-gradient(135deg,#10b981,#059669)', color: 'white', fontSize: 20, fontWeight: 700, cursor: paying ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10 }}
              >
                {paying ? 'Processing…' : `Pay $${(amountCents / 100).toFixed(2)}`}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// Square-style "send a receipt?" prompt shown right after payment.
function SalesReceiptScreen({ token, amountCents, items, eventTitle, onDone }: {
  token: string;
  amountCents: number;
  items: CartItem[];
  eventTitle: string;
  onDone: () => void;
}) {
  type Mode = 'choose' | 'email' | 'sms' | 'sent';
  const [mode, setMode] = useState<Mode>('choose');
  const [value, setValue] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Auto-fill last used contact from this device
  useEffect(() => {
    try {
      if (mode === 'email') setValue(localStorage.getItem('vf_kiosk_last_email') || '');
      else if (mode === 'sms') setValue(localStorage.getItem('vf_kiosk_last_sms') || '');
    } catch { /* no localStorage */ }
  }, [mode]);

  const send = async () => {
    setError(null);
    if (!value.trim()) { setError('Enter a destination'); return; }
    if (mode === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())) {
      setError('Enter a valid email address'); return;
    }
    if (mode === 'sms' && value.replace(/\D/g, '').length < 10) {
      setError('Enter a valid phone number'); return;
    }
    setSending(true);
    try {
      await publicFetch('POST', '/kiosk/sales/receipt', {
        kioskToken: token,
        method: mode,
        destination: value.trim(),
        amountCents,
        items: items.map(i => ({ id: i.id, name: i.name, qty: i.qty, priceCents: i.priceCents })),
        eventTitle,
      });
      try {
        if (mode === 'email') localStorage.setItem('vf_kiosk_last_email', value.trim());
        else localStorage.setItem('vf_kiosk_last_sms', value.trim());
      } catch { /* ignore */ }
      setMode('sent');
      setTimeout(onDone, 2200);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to send receipt');
    } finally {
      setSending(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, alignItems: 'center', justifyContent: 'center', padding: '32px 20px', gap: 18, textAlign: 'center' }}>
      <div style={{ width: 72, height: 72, borderRadius: '50%', background: '#d1fae5', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <svg width="36" height="36" fill="none" viewBox="0 0 24 24" stroke="#10b981" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
      </div>

      {mode === 'choose' && (
        <>
          <div>
            <div style={{ fontSize: 26, fontWeight: 800, color: '#0f172a', marginBottom: 6 }}>Payment Successful</div>
            <div style={{ fontSize: 18, color: '#64748b', marginBottom: 4 }}>${(amountCents / 100).toFixed(2)} · {items.reduce((s,i)=>s+i.qty,0)} item{items.length !== 1 ? 's' : ''}</div>
            <div style={{ fontSize: 16, color: '#0f172a', fontWeight: 600, marginTop: 22 }}>Send a receipt?</div>
          </div>
          <div style={{ width: '100%', maxWidth: 360, display: 'grid', gap: 10 }}>
            <button onClick={() => setMode('sms')} style={{ height: 60, borderRadius: 14, border: '1.5px solid #e2e8f0', background: 'white', color: '#0f172a', fontSize: 17, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
              📱 Text
            </button>
            <button onClick={() => setMode('email')} style={{ height: 60, borderRadius: 14, border: '1.5px solid #e2e8f0', background: 'white', color: '#0f172a', fontSize: 17, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
              ✉️ Email
            </button>
            <button onClick={onDone} style={{ height: 52, borderRadius: 14, border: 'none', background: 'transparent', color: '#64748b', fontSize: 15, fontWeight: 600, cursor: 'pointer' }}>
              No thanks
            </button>
          </div>
        </>
      )}

      {(mode === 'email' || mode === 'sms') && (
        <>
          <div>
            <div style={{ fontSize: 22, fontWeight: 800, color: '#0f172a', marginBottom: 6 }}>
              {mode === 'email' ? 'Email Receipt' : 'Text Receipt'}
            </div>
            <div style={{ fontSize: 15, color: '#64748b' }}>${(amountCents / 100).toFixed(2)}</div>
          </div>
          <div style={{ width: '100%', maxWidth: 380, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <input
              type={mode === 'email' ? 'email' : 'tel'}
              value={value}
              onChange={e => setValue(e.target.value)}
              placeholder={mode === 'email' ? 'name@example.com' : '(555) 555-5555'}
              autoFocus
              inputMode={mode === 'email' ? 'email' : 'tel'}
              style={{ height: 56, padding: '0 16px', fontSize: 18, borderRadius: 14, border: '1.5px solid #e2e8f0', outline: 'none' }}
            />
            {error && <div style={{ fontSize: 13, color: '#dc2626' }}>{error}</div>}
            <button
              onClick={send}
              disabled={sending}
              style={{ height: 60, borderRadius: 14, border: 'none', background: sending ? '#94a3b8' : 'linear-gradient(135deg,#10b981,#059669)', color: 'white', fontSize: 18, fontWeight: 700, cursor: sending ? 'not-allowed' : 'pointer' }}
            >
              {sending ? 'Sending…' : `Send ${mode === 'email' ? 'Email' : 'Text'}`}
            </button>
            <button onClick={() => { setMode('choose'); setValue(''); setError(null); }} style={{ height: 44, borderRadius: 12, border: 'none', background: 'transparent', color: '#64748b', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
              Back
            </button>
          </div>
        </>
      )}

      {mode === 'sent' && (
        <>
          <div style={{ fontSize: 24, fontWeight: 800, color: '#0f172a' }}>Receipt sent!</div>
          <div style={{ fontSize: 14, color: '#64748b' }}>Returning to sales…</div>
        </>
      )}
    </div>
  );
}

function SalesSuccessScreen({ amountCents, onDone }: { amountCents: number; onDone: () => void }) {
  useEffect(() => {
    const t = setTimeout(onDone, 30_000);
    return () => clearTimeout(t);
  }, [onDone]);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, alignItems: 'center', justifyContent: 'center', gap: 24, padding: 32, textAlign: 'center' }}>
      <div style={{ width: 80, height: 80, borderRadius: '50%', background: '#d1fae5', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <svg width="40" height="40" fill="none" viewBox="0 0 24 24" stroke="#10b981" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
      </div>
      <div>
        <div style={{ fontSize: 28, fontWeight: 800, color: '#0f172a', marginBottom: 8 }}>Payment Successful!</div>
        <div style={{ fontSize: 18, color: '#64748b' }}>Total charged: <strong style={{ color: '#0f172a' }}>${(amountCents / 100).toFixed(2)}</strong></div>
      </div>
      <button
        onClick={onDone}
        style={{ height: 56, paddingInline: 40, borderRadius: 16, border: 'none', background: '#10b981', color: 'white', fontSize: 18, fontWeight: 700, cursor: 'pointer' }}
      >
        Done
      </button>
    </div>
  );
}

function SignupQrScreen({ orgId, onClose }: { orgId: string; onClose: () => void }) {
  const url = typeof window !== 'undefined'
    ? `${window.location.origin}/apply?orgId=${encodeURIComponent(orgId)}`
    : `/apply?orgId=${encodeURIComponent(orgId)}`;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, alignItems: 'center', justifyContent: 'center', gap: 24, padding: 32, textAlign: 'center' }}>
      <div style={{ fontSize: 24, fontWeight: 800, color: '#0f172a' }}>Volunteer Sign-Up</div>
      <p style={{ fontSize: 16, color: '#64748b', maxWidth: 320 }}>Scan this QR code with your phone to open the volunteer application.</p>
      <div style={{ background: 'white', padding: 20, borderRadius: 20, border: '2px solid #e2e8f0', boxShadow: '0 4px 20px rgba(0,0,0,0.08)' }}>
        <QRCodeSVG value={url} size={220} />
      </div>
      <button
        onClick={onClose}
        style={{ height: 52, paddingInline: 36, borderRadius: 14, border: '1.5px solid #e2e8f0', background: 'white', color: '#475569', fontSize: 16, fontWeight: 600, cursor: 'pointer' }}
      >
        Close
      </button>
    </div>
  );
}

function ConfirmScreen({ vol, mode, token, eventTitle, onDone, onBack }: {
  vol: VolunteerResult;
  mode: 'checkin' | 'checkout';
  token: string;
  eventTitle: string;
  onDone: (result: CheckinResult | CheckoutResult) => void;
  onBack: () => void;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState<string | null>(null);

  const handleConfirm = async () => {
    setLoading(true);
    setError(null);
    try {
      if (mode === 'checkin') {
        // REUSE existing POST /checkin/public/:token
        const data = await publicFetch<CheckinResult>('POST', `/checkin/public/${token}`, {
          email: vol.email,
          name: `${vol.firstName} ${vol.lastName}`,
        });
        onDone(data);
      } else {
        if (!vol.checkinId) throw new Error('No active check-in found');
        // REUSE existing POST /checkin/public/:token/checkout
        const data = await publicFetch<CheckoutResult>('POST', `/checkin/public/${token}/checkout`, {
          checkinId: vol.checkinId,
        });
        onDone(data);
      }
    } catch (e) {
      setError((e as Error).message);
      setLoading(false);
    }
  };

  const isCheckout = mode === 'checkout';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, padding: '24px', alignItems: 'center', justifyContent: 'center', gap: 24 }}>
      <div style={{ width: '100%', maxWidth: 440 }}>
        {/* Back */}
        <button onClick={onBack} style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#94a3b8', fontSize: 14, fontWeight: 600, background: 'none', border: 'none', cursor: 'pointer', marginBottom: 24, padding: 0 }}>
          <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" /></svg>
          Back
        </button>

        {/* Volunteer card */}
        <div style={{ background: 'white', border: '1.5px solid #e2e8f0', borderRadius: 24, padding: '32px 24px', textAlign: 'center', boxShadow: '0 8px 32px rgba(0,0,0,0.06)', marginBottom: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 16 }}>
            <Avatar vol={vol} size={80} />
          </div>
          <div style={{ fontSize: 26, fontWeight: 700, color: '#0f172a', marginBottom: 4 }}>
            {vol.firstName} {vol.lastName}
          </div>
          <div style={{ fontSize: 14, color: '#94a3b8' }}>{vol.email}</div>
          {vol.phone && <div style={{ fontSize: 14, color: '#94a3b8', marginTop: 2 }}>{vol.phone}</div>}

          {isCheckout && vol.checkedInAt && (
            <div style={{ marginTop: 16, padding: '10px 16px', background: '#f0fdf4', borderRadius: 12, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="#10b981" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
              <span style={{ fontSize: 13, fontWeight: 600, color: '#065f46' }}>
                Checked in at {formatTime(vol.checkedInAt)}
              </span>
            </div>
          )}

          <div style={{ marginTop: 16, fontSize: 15, color: '#64748b', background: '#f8fafc', borderRadius: 12, padding: '10px 16px' }}>
            {eventTitle}
          </div>
        </div>

        {error && (
          <div style={{ background: '#fef2f2', border: '1.5px solid #fecaca', borderRadius: 12, padding: '12px 16px', color: '#dc2626', fontSize: 14, marginBottom: 16, textAlign: 'center' }}>
            {error}
          </div>
        )}

        {/* Confirm button */}
        <button
          onClick={handleConfirm}
          disabled={loading}
          style={{ width: '100%', height: 72, borderRadius: 18, border: 'none', background: isCheckout ? 'linear-gradient(135deg,#3b82f6,#2563eb)' : 'linear-gradient(135deg,#10b981,#059669)', color: 'white', fontSize: 22, fontWeight: 700, cursor: loading ? 'not-allowed' : 'pointer', opacity: loading ? 0.7 : 1, boxShadow: isCheckout ? '0 6px 20px rgba(59,130,246,0.35)' : '0 6px 20px rgba(16,185,129,0.35)', transition: 'transform 0.12s', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10 }}
          onPointerDown={e => !loading && (e.currentTarget.style.transform = 'scale(0.97)')}
          onPointerUp={e => (e.currentTarget.style.transform = 'scale(1)')}
        >
          {loading ? (
            <div style={{ width: 26, height: 26, border: '3px solid rgba(255,255,255,0.5)', borderTopColor: 'white', borderRadius: '50%', animation: 'spin 0.7s linear infinite' }} />
          ) : (
            <>
              {isCheckout ? (
                <svg width="24" height="24" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2h6a2 2 0 012 2v1" /></svg>
              ) : (
                <svg width="24" height="24" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
              )}
              {isCheckout ? 'Confirm Check Out' : 'Confirm Check In'}
            </>
          )}
        </button>
      </div>
    </div>
  );
}

function SuccessScreen({ vol, mode, result, eventTitle, hoursLogged, onDone }: {
  vol: VolunteerResult;
  mode: 'checkin' | 'checkout';
  result: CheckinResult | CheckoutResult;
  eventTitle: string;
  hoursLogged?: number;
  onDone: () => void;
}) {
  const [countdown, setCountdown] = useState(8);

  useEffect(() => {
    const t = setInterval(() => setCountdown(c => c - 1), 1000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => { if (countdown <= 0) onDone(); }, [countdown, onDone]);

  const isCheckout = mode === 'checkout';
  const checkinResult = result as CheckinResult;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, alignItems: 'center', justifyContent: 'center', padding: '32px 24px', gap: 28 }}>
      {/* Success icon */}
      <div style={{ width: 96, height: 96, borderRadius: '50%', background: isCheckout ? '#dbeafe' : '#d1fae5', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <svg width="48" height="48" fill="none" viewBox="0 0 24 24" stroke={isCheckout ? '#2563eb' : '#10b981'} strokeWidth={2.5}>
          {isCheckout
            ? <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
            : <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />}
        </svg>
      </div>

      <div style={{ textAlign: 'center', maxWidth: 380 }}>
        <div style={{ fontSize: 'clamp(28px, 6vw, 40px)', fontWeight: 700, color: '#0f172a', marginBottom: 8, lineHeight: 1.15 }}>
          {isCheckout
            ? `Thanks, ${vol.firstName}!`
            : checkinResult.alreadyCheckedIn
              ? 'Already Checked In'
              : `Welcome, ${vol.firstName}!`}
        </div>

        <div style={{ fontSize: 16, color: '#64748b', lineHeight: 1.6 }}>
          {isCheckout
            ? 'Your hours have been recorded.'
            : checkinResult.alreadyCheckedIn
              ? `You were checked in at ${formatTime(checkinResult.checkedInAt)}.`
              : `You're checked in for ${eventTitle}.`}
        </div>

        {isCheckout && hoursLogged != null && (
          <div style={{ marginTop: 20, padding: '14px 24px', background: '#eff6ff', border: '1.5px solid #bfdbfe', borderRadius: 16, display: 'inline-block' }}>
            <div style={{ fontSize: 36, fontWeight: 700, color: '#1d4ed8', lineHeight: 1 }}>{hoursLogged}</div>
            <div style={{ fontSize: 13, color: '#3b82f6', fontWeight: 600, marginTop: 4 }}>hours logged</div>
          </div>
        )}

        {!isCheckout && !checkinResult.alreadyCheckedIn && (
          <div style={{ marginTop: 16, fontSize: 15, color: '#94a3b8' }}>
            Checked in at {formatTime(checkinResult.checkedInAt)}
          </div>
        )}
      </div>

      {/* Countdown */}
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14, width: '100%', maxWidth: 380 }}>
        <div style={{ width: '100%', height: 4, background: '#f1f5f9', borderRadius: 99, overflow: 'hidden' }}>
          <div style={{ height: '100%', background: isCheckout ? '#3b82f6' : '#10b981', borderRadius: 99, width: `${(countdown / 8) * 100}%`, transition: 'width 1s linear' }} />
        </div>
        <button
          onClick={onDone}
          style={{ height: 52, paddingInline: 32, borderRadius: 14, border: '1.5px solid #e2e8f0', background: 'white', color: '#475569', fontSize: 15, fontWeight: 600, cursor: 'pointer' }}
        >
          Done ({countdown})
        </button>
      </div>
    </div>
  );
}

function RegisterScreen({ token, eventTitle, onDone, onBack }: {
  token: string;
  eventTitle: string;
  onDone: (name: string, result: CheckinResult) => void;
  onBack: () => void;
}) {
  const [form, setForm]       = useState({ firstName: '', lastName: '', email: '', phone: '' });
  const [errors, setErrors]   = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError]     = useState<string | null>(null);

  const set = (field: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm(f => ({ ...f, [field]: e.target.value }));

  const validate = () => {
    const errs: Record<string, string> = {};
    if (!form.firstName.trim()) errs.firstName = 'Required';
    if (!form.lastName.trim())  errs.lastName  = 'Required';
    if (!form.email.trim())     errs.email     = 'Required';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) errs.email = 'Invalid email';
    return errs;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs = validate();
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setSubmitting(true);
    setApiError(null);
    try {
      // NEW endpoint: register + check-in in one call
      const data = await publicFetch<CheckinResult>('POST', `/checkin/public/${token}/register`, {
        firstName: form.firstName.trim(),
        lastName:  form.lastName.trim(),
        email:     form.email.trim().toLowerCase(),
        phone:     form.phone.trim(),
      });
      onDone(`${form.firstName.trim()} ${form.lastName.trim()}`, data);
    } catch (err) {
      setApiError((err as Error).message);
      setSubmitting(false);
    }
  };

  const inputStyle = (field: string): React.CSSProperties => ({
    width: '100%', height: 56, padding: '0 16px', fontSize: 17,
    border: `2px solid ${errors[field] ? '#fca5a5' : '#e2e8f0'}`, borderRadius: 14,
    outline: 'none', background: 'white', boxSizing: 'border-box',
    fontFamily: 'inherit', transition: 'border-color 0.15s',
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, padding: '24px', overflowY: 'auto' }}>
      <div style={{ maxWidth: 480, width: '100%', margin: '0 auto' }}>
        {/* Header */}
        <button onClick={onBack} style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#94a3b8', fontSize: 14, fontWeight: 600, background: 'none', border: 'none', cursor: 'pointer', marginBottom: 24, padding: 0 }}>
          <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" /></svg>
          Back
        </button>
        <div style={{ fontSize: 24, fontWeight: 700, color: '#0f172a', marginBottom: 4 }}>New Volunteer</div>
        <div style={{ fontSize: 14, color: '#94a3b8', marginBottom: 28 }}>
          Register and check in for <strong style={{ color: '#64748b' }}>{eventTitle}</strong>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <label style={{ fontSize: 12, fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px', display: 'block', marginBottom: 6 }}>First Name *</label>
              <input
                value={form.firstName} onChange={set('firstName')}
                placeholder="Jane" style={inputStyle('firstName')}
                onFocus={e => (e.target.style.borderColor = '#10b981')}
                onBlur={e => (e.target.style.borderColor = errors.firstName ? '#fca5a5' : '#e2e8f0')}
              />
              {errors.firstName && <div style={{ fontSize: 12, color: '#dc2626', marginTop: 4 }}>{errors.firstName}</div>}
            </div>
            <div>
              <label style={{ fontSize: 12, fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px', display: 'block', marginBottom: 6 }}>Last Name *</label>
              <input
                value={form.lastName} onChange={set('lastName')}
                placeholder="Smith" style={inputStyle('lastName')}
                onFocus={e => (e.target.style.borderColor = '#10b981')}
                onBlur={e => (e.target.style.borderColor = errors.lastName ? '#fca5a5' : '#e2e8f0')}
              />
              {errors.lastName && <div style={{ fontSize: 12, color: '#dc2626', marginTop: 4 }}>{errors.lastName}</div>}
            </div>
          </div>

          <div>
            <label style={{ fontSize: 12, fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px', display: 'block', marginBottom: 6 }}>Email Address *</label>
            <input
              type="email" value={form.email} onChange={set('email')}
              placeholder="jane@example.com" style={inputStyle('email')}
              onFocus={e => (e.target.style.borderColor = '#10b981')}
              onBlur={e => (e.target.style.borderColor = errors.email ? '#fca5a5' : '#e2e8f0')}
            />
            {errors.email && <div style={{ fontSize: 12, color: '#dc2626', marginTop: 4 }}>{errors.email}</div>}
          </div>

          <div>
            <label style={{ fontSize: 12, fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px', display: 'block', marginBottom: 6 }}>Phone <span style={{ fontWeight: 400, textTransform: 'none', letterSpacing: 0 }}>— optional</span></label>
            <input
              type="tel" value={form.phone} onChange={set('phone')}
              placeholder="(555) 000-0000" style={inputStyle('phone')}
              onFocus={e => (e.target.style.borderColor = '#10b981')}
              onBlur={e => (e.target.style.borderColor = '#e2e8f0')}
            />
          </div>

          {apiError && (
            <div style={{ background: '#fef2f2', border: '1.5px solid #fecaca', borderRadius: 12, padding: '12px 16px', color: '#dc2626', fontSize: 14 }}>
              {apiError}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            style={{ height: 68, borderRadius: 18, border: 'none', background: 'linear-gradient(135deg,#10b981,#059669)', color: 'white', fontSize: 20, fontWeight: 700, cursor: submitting ? 'not-allowed' : 'pointer', opacity: submitting ? 0.7 : 1, boxShadow: '0 6px 20px rgba(16,185,129,0.35)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, marginTop: 4 }}
            onPointerDown={e => !submitting && (e.currentTarget.style.transform = 'scale(0.97)')}
            onPointerUp={e => (e.currentTarget.style.transform = 'scale(1)')}
          >
            {submitting
              ? <div style={{ width: 26, height: 26, border: '3px solid rgba(255,255,255,0.5)', borderTopColor: 'white', borderRadius: '50%', animation: 'spin 0.7s linear infinite' }} />
              : <><svg width="22" height="22" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg> Register &amp; Check In</>
            }
          </button>
        </form>
      </div>
    </div>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────

export default function KioskPage() {
  const router = useRouter();
  const token  = router.query.token as string | undefined;

  const [eventInfo, setEventInfo]   = useState<EventInfo | null>(null);
  const [loadError, setLoadError]   = useState<string | null>(null);
  const [loading, setLoading]       = useState(true);

  const [screen, setScreen]         = useState<Screen>('home');
  const [mode, setMode]             = useState<'checkin' | 'checkout'>('checkin');
  const [selectedVol, setSelectedVol] = useState<VolunteerResult | null>(null);
  const [checkinResult, setCheckinResult] = useState<CheckinResult | null>(null);
  const [checkoutResult, setCheckoutResult] = useState<CheckoutResult | null>(null);
  // For register flow where we create a synthetic vol object for success screen
  const [registerName, setRegisterName] = useState('');
  const [cart, setCart]                     = useState<CartItem[]>([]);
  const [paidAmountCents, setPaidAmountCents] = useState(0);
  const [paidItems, setPaidItems] = useState<CartItem[]>([]);

  // Idle auto-return DISABLED — kiosks stay put. Customer-facing reset only happens
  // on explicit success screens (SuccessScreen / SalesSuccessScreen own their own
  // short timeouts so the next customer starts on a clean home).
  const resetIdle = useCallback(() => { /* no-op */ }, []);

  // Load Square Web Payments SDK when Square is connected
  useEffect(() => {
    if (!eventInfo?.squareConnected) return;
    if (document.getElementById('square-web-payments-sdk')) return;
    const script = document.createElement('script');
    script.id = 'square-web-payments-sdk';
    script.src = process.env.NEXT_PUBLIC_SQUARE_ENVIRONMENT === 'production'
      ? 'https://web.squarecdn.com/v1/square.js'
      : 'https://sandbox.web.squarecdn.com/v1/square.js';
    script.async = true;
    document.head.appendChild(script);
    return () => {
      const el = document.getElementById('square-web-payments-sdk');
      if (el) el.remove();
    };
  }, [eventInfo?.squareConnected]);

  // Live clock ticker for home screen
  const [, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick(n => n + 1), 30_000);
    return () => clearInterval(t);
  }, []);

  // Load event info once token is ready
  useEffect(() => {
    if (!token) return;
    publicFetch<EventInfo>('GET', `/checkin/public/${token}`)
      .then(d => setEventInfo(d))
      .catch(e => setLoadError(e.message))
      .finally(() => setLoading(false));
  }, [token]);

  const goHome = useCallback(() => {
    setScreen('home');
    setSelectedVol(null);
    setCheckinResult(null);
    setCheckoutResult(null);
    setRegisterName('');
    setCart([]);
  }, []);

  const handleAction = (m: 'checkin' | 'checkout' | 'register' | 'sales' | 'signup') => {
    if (m === 'register') { setScreen('register'); return; }
    if (m === 'sales') { setCart([]); setScreen('sales-menu'); return; }
    if (m === 'signup') {
      if (eventInfo?.signupMode === 'qr') { setScreen('signup-qr'); return; }
      window.location.href = `/apply?orgId=${encodeURIComponent(eventInfo?.orgId ?? '')}`;
      return;
    }
    setMode(m);
    setScreen('search');
  };

  const handleVolSelect = (vol: VolunteerResult) => {
    setSelectedVol(vol);
    setScreen('confirm');
  };

  const handleConfirmDone = (result: CheckinResult | CheckoutResult) => {
    if (mode === 'checkin') {
      setCheckinResult(result as CheckinResult);
      setScreen('success');
    } else {
      setCheckoutResult(result as CheckoutResult);
      setScreen('checkout-success');
    }
  };

  const handleRegisterDone = (name: string, result: CheckinResult) => {
    setRegisterName(name);
    setCheckinResult(result);
    setScreen('success');
  };

  function addToCart(product: KioskProduct) {
    setCart(c => {
      const existing = c.find(i => i.id === product.id);
      if (existing) return c.map(i => i.id === product.id ? { ...i, qty: i.qty + 1 } : i);
      return [...c, { ...product, qty: 1 }];
    });
  }

  function updateCartQty(id: string, delta: number) {
    setCart(c => {
      const updated = c.map(i => i.id === id ? { ...i, qty: Math.max(0, i.qty + delta) } : i);
      return updated.filter(i => i.qty > 0);
    });
  }

  // Build synthetic vol for success screen when coming from register
  const successVol: VolunteerResult = selectedVol ?? {
    id: '', firstName: registerName.split(' ')[0] ?? '', lastName: registerName.split(' ').slice(1).join(' ') ?? '',
    email: '', phone: '', avatar: null, checkedIn: false, checkinId: null, checkedInAt: null,
  };

  return (
    <>
      <Head>
        <title>{eventInfo ? `${eventInfo.eventTitle} · Kiosk` : 'Check-In Kiosk'}</title>
        <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <style>{`
          *, *::before, *::after { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
          html, body { margin: 0; padding: 0; height: 100%; overflow: hidden; }
          body { font-family: -apple-system, 'Inter', 'DM Sans', system-ui, sans-serif; background: #f8fafc; }
          @keyframes spin { to { transform: rotate(360deg); } }
          @keyframes fadeIn { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: translateY(0); } }
          .kiosk-screen { animation: fadeIn 0.22s ease both; }
        `}</style>
      </Head>

      <div style={{ height: '100dvh', display: 'flex', flexDirection: 'column', background: '#f8fafc', userSelect: 'none' }} onClick={resetIdle} onTouchStart={resetIdle}>

        {/* Top bar */}
        <div style={{ height: 56, background: 'white', borderBottom: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 20px', flexShrink: 0, boxShadow: '0 1px 4px rgba(0,0,0,0.04)' }}>
          <img src="/vf-logo-full.png" alt="VolunteerFlow" style={{ height: 36, width: 'auto', opacity: 0.9 }} />
          {eventInfo && (
            <div style={{ textAlign: 'center', flex: 1, padding: '0 16px' }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: '#0f172a', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {eventInfo.eventTitle}
              </div>
              {eventInfo.label && (
                <div style={{ fontSize: 11, color: '#94a3b8' }}>{eventInfo.label}</div>
              )}
            </div>
          )}
          <div style={{ display: 'flex', gap: 8 }}>
            <a href="/volunteerportal" style={{ fontSize: 12, color: '#64748b', textDecoration: 'none', padding: '4px 10px', border: '1px solid #e2e8f0', borderRadius: 6 }}>Volunteer Portal</a>
            <a href="/?mode=signin" style={{ fontSize: 12, color: '#64748b', textDecoration: 'none', padding: '4px 10px', border: '1px solid #e2e8f0', borderRadius: 6 }}>Org Login</a>
          </div>
        </div>

        {/* Main content */}
        <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column' }}>

          {/* Loading */}
          {loading && (
            <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <div style={{ width: 40, height: 40, border: '3px solid #10b981', borderTopColor: 'transparent', borderRadius: '50%', animation: 'spin 0.7s linear infinite' }} />
            </div>
          )}

          {/* Error */}
          {!loading && loadError && (
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 32, textAlign: 'center' }}>
              <div style={{ width: 72, height: 72, borderRadius: '50%', background: '#fef2f2', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 20 }}>
                <svg width="36" height="36" fill="none" viewBox="0 0 24 24" stroke="#ef4444" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" /></svg>
              </div>
              <div style={{ fontSize: 20, fontWeight: 700, color: '#0f172a', marginBottom: 8 }}>Kiosk Unavailable</div>
              <div style={{ fontSize: 15, color: '#64748b' }}>{loadError}</div>
            </div>
          )}

          {/* Screens */}
          {!loading && eventInfo && (
            <div className="kiosk-screen" key={screen} style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>

              {screen === 'home' && (
                <HomeScreen event={eventInfo} onAction={handleAction} />
              )}

              {(screen === 'search') && (
                <SearchScreen
                  token={token!}
                  mode={mode}
                  onSelect={handleVolSelect}
                  onBack={goHome}
                />
              )}

              {screen === 'confirm' && selectedVol && (
                <ConfirmScreen
                  vol={selectedVol}
                  mode={mode}
                  token={token!}
                  eventTitle={eventInfo.eventTitle}
                  onDone={handleConfirmDone}
                  onBack={() => setScreen('search')}
                />
              )}

              {screen === 'success' && checkinResult && (
                <SuccessScreen
                  vol={successVol}
                  mode="checkin"
                  result={checkinResult}
                  eventTitle={eventInfo.eventTitle}
                  onDone={goHome}
                />
              )}

              {screen === 'checkout-success' && checkoutResult && selectedVol && (
                <SuccessScreen
                  vol={selectedVol}
                  mode="checkout"
                  result={checkoutResult}
                  eventTitle={eventInfo.eventTitle}
                  hoursLogged={Number(checkoutResult.hours_logged)}
                  onDone={goHome}
                />
              )}

              {screen === 'register' && (
                <RegisterScreen
                  token={token!}
                  eventTitle={eventInfo.eventTitle}
                  onDone={handleRegisterDone}
                  onBack={goHome}
                />
              )}

              {screen === 'sales-menu' && (
                <SalesMenuScreen
                  token={token!}
                  cart={cart}
                  onAddToCart={addToCart}
                  onUpdateQty={updateCartQty}
                  onCharge={() => setScreen('sales-pay')}
                  onBack={goHome}
                />
              )}

              {screen === 'sales-cart' && (
                <SalesCartScreen
                  cart={cart}
                  onUpdateQty={updateCartQty}
                  onCharge={() => setScreen('sales-pay')}
                  onBack={() => setScreen('sales-menu')}
                />
              )}

              {screen === 'sales-pay' && (
                <SalesPayScreen
                  token={token!}
                  cart={cart}
                  eventId={eventInfo.eventId}
                  onSuccess={(cents) => { setPaidAmountCents(cents); setPaidItems(cart); setCart([]); setScreen('sales-receipt'); }}
                  onBack={() => setScreen('sales-menu')}
                />
              )}

              {screen === 'sales-receipt' && (
                <SalesReceiptScreen
                  token={token!}
                  amountCents={paidAmountCents}
                  items={paidItems}
                  eventTitle={eventInfo.eventTitle}
                  onDone={() => setScreen('sales-menu')}
                />
              )}

              {screen === 'sales-success' && (
                <SalesSuccessScreen
                  amountCents={paidAmountCents}
                  onDone={() => setScreen('sales-menu')}
                />
              )}

              {screen === 'signup-qr' && (
                <SignupQrScreen
                  orgId={eventInfo.orgId ?? ''}
                  onClose={goHome}
                />
              )}

            </div>
          )}
        </div>

        {/* Bottom bar */}
        <div style={{ height: 36, background: 'white', borderTop: '1px solid #f1f5f9', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <span style={{ fontSize: 11, color: '#cbd5e1', fontWeight: 500 }}>
            Powered by <strong style={{ color: '#94a3b8' }}>VolunteerFlow</strong>
            {screen !== 'home' && (
              <> · <button onClick={goHome} style={{ background: 'none', border: 'none', color: '#94a3b8', fontSize: 11, cursor: 'pointer', padding: 0, fontWeight: 600 }}>← Home</button></>
            )}
          </span>
        </div>
      </div>
    </>
  );
}
