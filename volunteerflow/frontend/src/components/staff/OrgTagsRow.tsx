import React, { useState } from 'react';

export interface OrgTag {
  id: string;
  name: string;
  color: string;
  auto?: boolean;
}

interface Props {
  orgId: string;
  tags: OrgTag[];
  managedTags: OrgTag[];
  canManage: boolean;
  onTagAdded: (tag: OrgTag) => void;
  onTagRemoved: (tagId: string) => void;
}

export function OrgTagsRow({ orgId, tags, managedTags, canManage, onTagAdded, onTagRemoved }: Props) {
  const [showDropdown, setShowDropdown] = useState(false);
  const [adding, setAdding] = useState(false);

  const assignedIds = new Set(tags.filter(t => !t.auto).map(t => t.id));
  const available = managedTags.filter(t => !assignedIds.has(t.id));

  async function handleAdd(tag: OrgTag) {
    if (adding) return;
    setAdding(true);
    setShowDropdown(false);
    try {
      const { staffApi } = await import('@/lib/staffApi');
      await staffApi.post(`/crm/${orgId}/tags`, { tagId: tag.id });
      onTagAdded(tag);
    } catch {
      // non-critical
    } finally {
      setAdding(false);
    }
  }

  async function handleRemove(tagId: string) {
    try {
      const { staffApi } = await import('@/lib/staffApi');
      await staffApi.delete(`/crm/${orgId}/tags/${tagId}`);
      onTagRemoved(tagId);
    } catch {
      // non-critical
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {tags.map(tag => (
        <span
          key={tag.id}
          className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium text-white"
          style={{ backgroundColor: tag.color }}
        >
          {tag.name}
          {tag.auto && (
            <span className="text-[10px] opacity-70 font-normal">auto</span>
          )}
          {!tag.auto && canManage && (
            <button
              onClick={() => handleRemove(tag.id)}
              className="ml-0.5 hover:opacity-70 transition-opacity leading-none"
              aria-label={`Remove ${tag.name} tag`}
            >
              ✕
            </button>
          )}
        </span>
      ))}

      {canManage && available.length > 0 && (
        <div className="relative">
          <button
            onClick={() => setShowDropdown(prev => !prev)}
            disabled={adding}
            className="inline-flex items-center gap-1 rounded-full border border-dashed border-gray-600 px-2.5 py-0.5 text-xs text-gray-400 hover:border-amber-500 hover:text-amber-400 transition-colors disabled:opacity-50"
          >
            {adding ? 'Adding…' : '+ Add tag'}
          </button>

          {showDropdown && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setShowDropdown(false)} />
              <div className="absolute left-0 top-7 z-20 min-w-[160px] rounded-lg border border-gray-700 bg-gray-900 shadow-xl py-1">
                {available.map(tag => (
                  <button
                    key={tag.id}
                    onClick={() => handleAdd(tag)}
                    className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-gray-300 hover:bg-gray-800 transition-colors text-left"
                  >
                    <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: tag.color }} />
                    {tag.name}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {tags.length === 0 && !canManage && (
        <span className="text-xs text-gray-600 italic">No tags</span>
      )}
    </div>
  );
}
