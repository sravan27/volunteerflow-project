import { useState, useEffect } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { ChevronLeft, X } from 'lucide-react';
import Layout from '@/components/Layout';
import { api } from '@/lib/api';
import toast from 'react-hot-toast';
import type { Community, ForumPost, PostType } from '@/lib/forum.types';

const POST_TYPES: { value: PostType; label: string; description: string }[] = [
  { value: 'discussion',   label: 'Discussion',   description: 'Open-ended conversation' },
  { value: 'question',     label: 'Question',     description: 'Ask the community' },
  { value: 'announcement', label: 'Announcement', description: 'Share news or updates' },
  { value: 'resource',     label: 'Resource',     description: 'Share a link or document' },
];

export default function NewPostPage() {
  const router = useRouter();
  const preselectedSlug = (router.query.community as string) ?? '';

  const [communities, setCommunities] = useState<Community[]>([]);
  const [communityId, setCommunityId] = useState('');
  const [postType,    setPostType]    = useState<PostType>('discussion');
  const [title,       setTitle]       = useState('');
  const [body,        setBody]        = useState('');
  const [externalLink, setExternalLink] = useState('');
  const [tagInput,    setTagInput]    = useState('');
  const [tags,        setTags]        = useState<string[]>([]);
  const [busy,        setBusy]        = useState(false);
  const [loadingComm, setLoadingComm] = useState(true);

  useEffect(() => {
    api.get<Community[]>('/forum/communities')
      .then((list) => {
        setCommunities(list);
        if (preselectedSlug) {
          const found = list.find((c) => c.slug === preselectedSlug);
          if (found) setCommunityId(found.id);
        }
      })
      .catch(() => {})
      .finally(() => setLoadingComm(false));
  }, [preselectedSlug]);

  function addTag() {
    const t = tagInput.trim().toLowerCase().replace(/[^a-z0-9-_]/g, '');
    if (t && !tags.includes(t) && tags.length < 5) {
      setTags((prev) => [...prev, t]);
    }
    setTagInput('');
  }

  function removeTag(t: string) {
    setTags((prev) => prev.filter((x) => x !== t));
  }

  function handleTagKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addTag();
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!communityId || !title.trim() || !body.trim() || busy) return;
    setBusy(true);

    try {
      const post = await api.post<ForumPost>('/forum/posts', {
        community_id : communityId,
        post_type    : postType,
        title        : title.trim(),
        body         : body.trim(),
        external_link: externalLink.trim() || undefined,
        tags         : tags.length ? tags : undefined,
      });

      toast.success('Post submitted! It will appear once approved.');
      const comm = communities.find((c) => c.id === communityId);
      const slug = comm?.slug ?? preselectedSlug;
      router.push(slug ? `/community/${slug}` : '/community');
    } catch (err: unknown) {
      toast.error((err as { message?: string })?.message ?? 'Failed to create post.');
    } finally {
      setBusy(false);
    }
  }

  const selectedComm = communities.find((c) => c.id === communityId);

  return (
    <Layout>
      <Head><title>New Post · Community · VolunteerFlow</title></Head>

      <div className="max-w-2xl mx-auto px-4 py-8">
        <Link
          href={selectedComm ? `/community/${selectedComm.slug}` : '/community'}
          className="inline-flex items-center gap-1 text-xs text-neutral-400 dark:text-neutral-500 hover:text-neutral-600 dark:hover:text-neutral-300 mb-5 transition-colors"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
          {selectedComm ? selectedComm.name : 'Community'}
        </Link>

        <h1 className="text-xl font-bold text-neutral-900 dark:text-neutral-100 mb-6">Create a post</h1>

        <form onSubmit={submit} className="space-y-5">
          {/* Community selector */}
          <div>
            <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">
              Community <span className="text-danger-500">*</span>
            </label>
            {loadingComm ? (
              <div className="h-10 rounded-xl bg-neutral-100 dark:bg-neutral-800 animate-pulse" />
            ) : (
              <select
                value={communityId}
                onChange={(e) => setCommunityId(e.target.value)}
                required
                className="w-full text-sm rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-3 py-2.5 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500"
              >
                <option value="">Select a community…</option>
                {communities.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            )}
          </div>

          {/* Post type */}
          <div>
            <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">
              Post type
            </label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {POST_TYPES.map((t) => (
                <button
                  key={t.value}
                  type="button"
                  onClick={() => setPostType(t.value)}
                  className={`p-3 rounded-xl border text-left transition-colors ${
                    postType === t.value
                      ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/30'
                      : 'border-neutral-200 dark:border-neutral-700 hover:border-neutral-300 dark:hover:border-neutral-600'
                  }`}
                >
                  <p className={`text-xs font-semibold ${postType === t.value ? 'text-primary-700 dark:text-primary-300' : 'text-neutral-700 dark:text-neutral-300'}`}>
                    {t.label}
                  </p>
                  <p className="text-[11px] text-neutral-400 dark:text-neutral-500 mt-0.5">{t.description}</p>
                </button>
              ))}
            </div>
          </div>

          {/* Title */}
          <div>
            <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">
              Title <span className="text-danger-500">*</span>
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              maxLength={300}
              placeholder="What's this post about?"
              className="w-full text-sm rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-4 py-2.5 text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-primary-500"
            />
            <p className="text-[11px] text-neutral-400 dark:text-neutral-500 mt-1 text-right">{title.length}/300</p>
          </div>

          {/* Body */}
          <div>
            <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">
              Body <span className="text-danger-500">*</span>
            </label>
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              required
              rows={8}
              maxLength={10000}
              placeholder="Share your thoughts, ask your question, or describe the resource…"
              className="w-full text-sm rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-4 py-3 text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-primary-500 resize-none"
            />
            <p className="text-[11px] text-neutral-400 dark:text-neutral-500 mt-1 text-right">{body.length}/10,000</p>
          </div>

          {/* External link */}
          {(postType === 'resource' || postType === 'announcement') && (
            <div>
              <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">
                External link <span className="text-neutral-400 dark:text-neutral-500 font-normal">(optional)</span>
              </label>
              <input
                type="url"
                value={externalLink}
                onChange={(e) => setExternalLink(e.target.value)}
                placeholder="https://…"
                className="w-full text-sm rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-4 py-2.5 text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-primary-500"
              />
            </div>
          )}

          {/* Tags */}
          <div>
            <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">
              Tags <span className="text-neutral-400 dark:text-neutral-500 font-normal">(up to 5)</span>
            </label>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {tags.map((t) => (
                <span key={t} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-primary-100 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300 text-xs font-medium">
                  #{t}
                  <button type="button" onClick={() => removeTag(t)} className="hover:text-primary-900 dark:hover:text-primary-100">
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
            {tags.length < 5 && (
              <div className="flex gap-2">
                <input
                  type="text"
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  onKeyDown={handleTagKeyDown}
                  onBlur={addTag}
                  placeholder="Add tag, press Enter"
                  maxLength={30}
                  className="flex-1 text-sm rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-3 py-2 text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
              </div>
            )}
          </div>

          {/* Submit */}
          <div className="flex items-center justify-between pt-2">
            <p className="text-xs text-neutral-400 dark:text-neutral-500">
              Posts are reviewed before appearing publicly.
            </p>
            <button
              type="submit"
              disabled={!communityId || !title.trim() || !body.trim() || busy}
              className="px-6 py-2.5 text-sm font-semibold bg-primary-600 hover:bg-primary-700 text-white rounded-xl transition-colors disabled:opacity-50"
            >
              {busy ? 'Submitting…' : 'Submit post'}
            </button>
          </div>
        </form>
      </div>
    </Layout>
  );
}
