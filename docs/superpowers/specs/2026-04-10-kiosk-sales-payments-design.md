# Kiosk Sales, Payments & Volunteer Sign-Up Design

**Date:** 2026-04-10
**Status:** Approved

---

## Overview

Extend the existing kiosk system to support in-event sales via Square OAuth, a configurable volunteer sign-up button (QR code or full application), and a payment analytics dashboard. The org configures everything from a new **Sales** tab in the Portal settings page. The kiosk home screen gains two new action buttons.

---

## 1. Kiosk Home Screen Changes

**File:** `frontend/src/pages/kiosk/[token].tsx`

The `HomeScreen` component gains two new action buttons below the existing Check In / Check Out / Register buttons:

- **Sales** — only rendered when `eventInfo.squareConnected === true`
- **Volunteer Sign-Up** — always rendered; behavior driven by `eventInfo.signupMode`

The `EventInfo` interface gains two new fields:
```ts
squareConnected: boolean;
signupMode: 'apply' | 'qr';
```

These are returned by the existing `GET /api/checkin/public/:token` endpoint (backend adds them from org settings).

**Volunteer Sign-Up behavior:**
- `signupMode === 'apply'`: navigates the kiosk browser to `/apply?orgId=<orgId>` (existing public application page)
- `signupMode === 'qr'`: renders a full-screen overlay with a QR code linking to `/apply?orgId=<orgId>` and a "Close" button — person scans with their own phone, kiosk stays free

**Screen type additions:**
```ts
type Screen =
  | 'home' | 'search' | 'confirm' | 'success'
  | 'checkout-confirm' | 'checkout-success' | 'register'
  | 'sales-menu' | 'sales-cart' | 'sales-pay' | 'sales-success'
  | 'signup-qr';
```

---

## 2. Portal → Sales Tab

**File:** `frontend/src/pages/portal.tsx`

A new `'sales'` value is added to `PortalTab`. A new **Sales** tab appears in the tab bar with a `ShoppingCart` icon.

The Sales tab has three sections:

### 2a. Connect Square
- "Connect with Square" button — calls `GET /api/portal/square/oauth-url`, redirects browser to Square OAuth
- On return from OAuth (via `/api/portal/square/callback`), the tab shows: connected merchant name, location name, disconnect button
- Disconnect calls `DELETE /api/portal/square/disconnect`

### 2b. Product Catalog
- Rendered as a list of items: name, price, enabled toggle, edit/delete actions
- "Add Item" opens an inline form: name (required), price in dollars (required, converted to cents), optional description
- Saved to `kiosk_products` table; reordering via drag or up/down arrows (sort_order)
- Fetched from `GET /api/portal/products`, mutated via `POST/PUT/DELETE /api/portal/products/:id`

### 2c. Volunteer Sign-Up Mode
- Radio group: **Full Application** (default) | **QR Code**
- Saved as `kiosk_signup_mode` on org settings via `PUT /api/portal/square/signup-mode`
- Descriptive label explains the difference

---

## 3. In-Kiosk Sales Flow

**File:** `frontend/src/pages/kiosk/[token].tsx` (new sub-screens)

### SalesMenuScreen
- Grid of enabled products (fetched from `GET /api/checkin/public/:token/products` — public, no auth)
- Each product card: name, price, tap to add to cart
- Running item count badge on cart icon
- "View Cart" CTA at bottom once at least one item added

### SalesCartScreen
- List of selected items with quantity +/– controls and line totals
- Order total
- "Charge $X.XX" button → navigates to SalesPayScreen
- Back button returns to SalesMenuScreen

### SalesPayScreen
- Square Web Payments SDK (`@square/web-payments-sdk`) renders card entry form
- On tokenize success, calls `POST /api/kiosk/payment` with `{ kioskToken, squareCardNonce, amountCents, items }`
- Backend creates the Square payment server-side and records to `kiosk_transactions`
- On success → SalesSuccessScreen

### SalesSuccessScreen
- Confirmation message + transaction total
- Auto-returns to home after `timeoutSeconds` (same as existing idle timeout)

**Square SDK loading:** Loaded via `<Script>` in the kiosk page only when `squareConnected` is true.

---

## 4. Analytics — `/analytics/sales`

**File:** `frontend/src/pages/analytics/sales.tsx`

Follows the exact pattern of existing analytics pages (`analytics/index.tsx`, `analytics/retention.tsx`).

**Metrics:**
- Total revenue (currency formatted)
- Transaction count
- Average transaction value
- Top products by revenue (ranked list with bar)
- Sales over time (line chart — daily by default, toggleable to weekly)
- Per-event breakdown table (event name, revenue, transaction count)

**Controls:**
- Date range filter (last 7d / 30d / 90d / all time)
- All data from `GET /api/analytics/sales?from=&to=`

**Sidebar nav:** A "Sales" link added under the Analytics nav group, only shown when `squareConnected` is true (check via existing org settings context or a simple API check).

---

## 5. Backend Changes

### New DB Tables

**`kiosk_products`**
```sql
id              UUID PRIMARY KEY DEFAULT gen_random_uuid()
org_id          INTEGER REFERENCES users(id) ON DELETE CASCADE
name            TEXT NOT NULL
description     TEXT
price_cents     INTEGER NOT NULL
enabled         BOOLEAN DEFAULT true
sort_order      INTEGER DEFAULT 0
created_at      TIMESTAMPTZ DEFAULT now()
```

**`kiosk_transactions`**
```sql
id                  UUID PRIMARY KEY DEFAULT gen_random_uuid()
org_id              INTEGER REFERENCES users(id) ON DELETE CASCADE
event_id            TEXT
square_payment_id   TEXT
amount_cents        INTEGER NOT NULL
items_json          JSONB
created_at          TIMESTAMPTZ DEFAULT now()
```

### New Columns on `org_settings`

Added via `ALTER TABLE org_settings ADD COLUMN IF NOT EXISTS`:
- `square_access_token TEXT` — stored encrypted via existing `encryptField`
- `square_location_id TEXT`
- `square_merchant_id TEXT`
- `kiosk_signup_mode TEXT DEFAULT 'apply'` — `'apply' | 'qr'`

### New Backend Routes

**Portal (requires org JWT via `requireAuth`):**
| Method | Path | Purpose |
|--------|------|---------|
| GET | `/api/portal/square/oauth-url` | Returns Square OAuth redirect URL |
| GET | `/api/portal/square/callback` | Exchanges code → access token, stores in org_settings |
| DELETE | `/api/portal/square/disconnect` | Clears Square credentials |
| GET | `/api/portal/products` | List org's kiosk products |
| POST | `/api/portal/products` | Create product |
| PUT | `/api/portal/products/:id` | Update product |
| DELETE | `/api/portal/products/:id` | Delete product |

**Public kiosk (authenticated by kiosk token, no org JWT):**
| Method | Path | Purpose |
|--------|------|---------|
| GET | `/api/checkin/public/:token/products` | List enabled products for kiosk |
| POST | `/api/kiosk/payment` | Create Square payment + record transaction |

**Analytics (requires org JWT):**
| Method | Path | Purpose |
|--------|------|---------|
| GET | `/api/analytics/sales` | Aggregated sales data with date range filter |

### Existing endpoint change

`GET /api/checkin/public/:token` response gains two new fields:
```js
squareConnected: !!org.square_access_token,
signupMode: org.kiosk_signup_mode ?? 'apply',
```

### New env vars

```
SQUARE_APP_ID=
SQUARE_APP_SECRET=
SQUARE_ENVIRONMENT=sandbox   # or production
NEXT_PUBLIC_SQUARE_APP_ID=   # for Web Payments SDK
```

---

## 6. Data Flow Summary

```
Org Portal → Sales tab
  → Square OAuth connect → square_access_token stored (encrypted)
  → Product catalog CRUD → kiosk_products table

Kiosk device loads /kiosk/[token]
  → GET /checkin/public/:token returns squareConnected, signupMode
  → Home screen shows Sales button (if connected) + Sign-Up button
  → Sales tap → GET products → cart → Square Web Payments → POST /kiosk/payment
  → Sign-Up tap → QR overlay or redirect to /apply

Org Dashboard → Analytics → Sales
  → GET /api/analytics/sales → queries kiosk_transactions
```

---

## 7. Out of Scope

- Stripe Connect (future second integration)
- Refunds (manual via Square dashboard for now)
- Cash / manual payment tracking
- Tax calculation (orgs handle via Square settings)
- Offline payment fallback
