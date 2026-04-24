import { useState } from 'react';
import { X, Flag } from 'lucide-react';
import { api } from '@/lib/api';
import toast from 'react-hot-toast';

const REASONS = [
  { value: 'spam',         label: 'Spam or scam' },
  { value: 'harassment',   label: 'Harassment or bullying' },
  { value: 'hate_speech',  label: 'Hate speech' },
  { value: 'misinformation', label: 'Misinformation' },
  { value: 'doxxing',      label: 'Sharing personal information' },
  { value: 'off_topic',    label: 'Off-topic or irrelevant' },
  { value: 'other',        label: 'Other' },
];

interface Props {
  postId?   : string;
  commentId?: string;
  onClose   : () => void;
}

export default function ReportModal({ postId, commentId, onClose }: Props) {
  const [reason,  setReason]  = useState('');
  const [details, setDetails] = useState('');
  const [busy,    setBusy]    = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!reason) return;
    setBusy(true);
    try {
      await api.post('/forum/reports', {
        ...(postId    ? { post_id: postId }       : {}),
        ...(commentId ? { comment_id: commentId } : {}),
        reason,
        details: details.trim() || undefined,
      });
      toast.success('Report submitted. Our team will review it.');
      onClose();
    } catch (err: unknown) {
      const msg = (err as { message?: string })?.message ?? 'Failed to submit report.';
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-xl w-full max-w-md">
        <div className="flex items-center justify-between px-5 pt-5 pb-4 border-b border-neutral-100 dark:border-neutral-800">
          <div className="flex items-center gap-2">
            <Flag className="w-4 h-4 text-danger-500" />
            <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">Report content</h2>
          </div>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-400">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={submit} className="p-5 space-y-4">
          <div>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-3">
              Why are you reporting this content? Your report is anonymous.
            </p>
            <div className="space-y-2">
              {REASONS.map((r) => (
                <label key={r.value} className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="radio"
                    name="reason"
                    value={r.value}
                    checked={reason === r.value}
                    onChange={() => setReason(r.value)}
                    className="accent-primary-600"
                  />
                  <span className="text-sm text-neutral-700 dark:text-neutral-300">{r.label}</span>
                </label>
              ))}
            </div>
          </div>

          {reason === 'other' && (
            <div>
              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                Additional details
              </label>
              <textarea
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                rows={3}
                maxLength={500}
                placeholder="Please describe the issue..."
                className="w-full text-sm rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-3 py-2 text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-primary-500 resize-none"
              />
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!reason || busy}
              className="px-4 py-2 text-sm font-medium bg-danger-600 hover:bg-danger-700 text-white rounded-lg transition-colors disabled:opacity-50"
            >
              {busy ? 'Submitting…' : 'Submit report'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
