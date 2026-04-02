import { useState, useEffect } from 'react';
import {
  Code, Plus, Trash2, X, Check, AlertCircle, KeyRound, Clock, RefreshCw, Copy,
} from 'lucide-react';
import Card from '@/components/Card';
import Button from '@/components/Button';
import { api } from '@/lib/api';

interface ApiKey {
  id: string;
  name: string;
  keyPrefix: string;
  isActive: boolean;
  createdAt: string;
  lastUsedAt: string | null;
}

export function ApiAccessTab() {
  const [keys, setKeys] = useState<ApiKey[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [newKeyName, setNewKeyName] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [newlyCreatedKey, setNewlyCreatedKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [revoking, setRevoking] = useState<string | null>(null);

  useEffect(() => {
    api.get<{ data: ApiKey[] }>('/developer/keys')
      .then((res) => setKeys((res as any).data ?? []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const handleCreate = async () => {
    if (!newKeyName.trim()) return;
    setCreating(true);
    try {
      const res = await api.post<{ data: ApiKey & { rawKey: string } }>('/developer/keys', { name: newKeyName.trim() });
      const created = (res as any).data;
      setKeys((prev) => [{ id: created.id, name: created.name, keyPrefix: created.keyPrefix, isActive: created.isActive, createdAt: created.createdAt, lastUsedAt: null }, ...prev]);
      setNewlyCreatedKey(created.rawKey);
      setNewKeyName('');
      setShowForm(false);
    } catch {
      // ignore
    } finally {
      setCreating(false);
    }
  };

  const handleRevoke = async (id: string) => {
    if (!confirm('Revoke this API key? Any integrations using it will stop working immediately.')) return;
    setRevoking(id);
    try {
      await api.delete(`/developer/keys/${id}`);
      setKeys((prev) => prev.filter((k) => k.id !== id));
    } catch {
      // ignore
    } finally {
      setRevoking(null);
    }
  };

  const handleCopy = async (text: string) => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const baseUrl = typeof window !== 'undefined' ? window.location.origin : 'https://yourapp.com';

  return (
    <div className="space-y-6">
      {/* Newly created key banner */}
      {newlyCreatedKey && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-700 bg-amber-50 dark:bg-amber-900/20 p-4">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-amber-800 dark:text-amber-300 mb-1">Copy your API key now — it won&apos;t be shown again</p>
              <div className="flex items-center gap-2 mt-2">
                <code className="flex-1 text-xs font-mono bg-white dark:bg-neutral-800 border border-amber-200 dark:border-amber-700 rounded-lg px-3 py-2 text-neutral-800 dark:text-neutral-200 truncate">
                  {newlyCreatedKey}
                </code>
                <button
                  onClick={() => handleCopy(newlyCreatedKey)}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold transition-colors shrink-0"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
                <button onClick={() => setNewlyCreatedKey(null)} className="p-2 rounded-lg hover:bg-amber-100 dark:hover:bg-amber-900/40 text-amber-600">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* API Keys list */}
      <Card className="p-6">
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2">
            <Code className="w-5 h-5 text-primary-600 dark:text-primary-400" />
            <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">API Keys</h2>
          </div>
          {!showForm && (
            <Button size="sm" onClick={() => setShowForm(true)}>
              <Plus className="w-4 h-4 mr-1.5" /> New Key
            </Button>
          )}
        </div>

        {showForm && (
          <div className="flex items-center gap-2 mb-5 p-3 bg-neutral-50 dark:bg-neutral-800/50 rounded-xl border border-neutral-200 dark:border-neutral-700">
            <input
              type="text"
              value={newKeyName}
              onChange={(e) => setNewKeyName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleCreate()}
              placeholder="Key name (e.g. Production, Zapier)"
              className="flex-1 px-3 py-2 text-sm border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none"
              autoFocus
            />
            <Button size="sm" onClick={handleCreate} disabled={creating || !newKeyName.trim()}>
              {creating ? <RefreshCw className="w-4 h-4 animate-spin" /> : 'Generate'}
            </Button>
            <button onClick={() => { setShowForm(false); setNewKeyName(''); }} className="p-2 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-500">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-10">
            <div className="w-6 h-6 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : keys.length === 0 ? (
          <div className="text-center py-10">
            <KeyRound className="w-8 h-8 text-neutral-300 dark:text-neutral-600 mx-auto mb-2" />
            <p className="text-sm text-neutral-500 dark:text-neutral-400">No API keys yet. Generate one to get started.</p>
          </div>
        ) : (
          <div className="space-y-2">
            {keys.map((key) => (
              <div key={key.id} className="flex items-center gap-4 px-4 py-3 rounded-xl bg-neutral-50 dark:bg-neutral-800/50 border border-neutral-100 dark:border-neutral-700/50">
                <KeyRound className="w-4 h-4 text-neutral-400 shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-neutral-800 dark:text-neutral-200">{key.name}</p>
                  <p className="text-xs font-mono text-neutral-400 dark:text-neutral-500 mt-0.5">{key.keyPrefix}</p>
                </div>
                <div className="text-right text-xs text-neutral-400 dark:text-neutral-500 shrink-0">
                  <div className="flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    {key.lastUsedAt
                      ? `Last used ${new Date(key.lastUsedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`
                      : 'Never used'}
                  </div>
                  <div className="mt-0.5">
                    Created {new Date(key.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                  </div>
                </div>
                <button
                  onClick={() => handleRevoke(key.id)}
                  disabled={revoking === key.id}
                  className="p-2 rounded-lg text-neutral-400 hover:text-danger-600 hover:bg-danger-50 dark:hover:bg-danger-900/20 transition-colors disabled:opacity-50"
                  title="Revoke key"
                >
                  {revoking === key.id ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                </button>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Authentication reference */}
      <Card className="p-6">
        <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 mb-4 flex items-center gap-2">
          <Code className="w-4 h-4 text-neutral-400" /> Authentication
        </h3>
        <p className="text-sm text-neutral-500 dark:text-neutral-400 mb-4">
          Pass your API key as a Bearer token in the <code className="text-xs bg-neutral-100 dark:bg-neutral-800 px-1 py-0.5 rounded">Authorization</code> header on every request.
        </p>
        <div className="rounded-lg bg-neutral-900 dark:bg-neutral-950 p-4 text-xs font-mono text-neutral-100 space-y-1 overflow-x-auto">
          <div><span className="text-neutral-400"># Base URL</span></div>
          <div className="text-green-400">{baseUrl}/api</div>
          <div className="mt-3"><span className="text-neutral-400"># Example request</span></div>
          <div><span className="text-blue-400">curl</span> {baseUrl}/api/volunteers \</div>
          <div className="pl-4"><span className="text-yellow-400">-H</span> <span className="text-amber-300">&quot;Authorization: Bearer vf_live_...&quot;</span></div>
        </div>
      </Card>
    </div>
  );
}
