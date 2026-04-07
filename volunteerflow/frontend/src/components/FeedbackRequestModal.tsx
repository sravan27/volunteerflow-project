import { useState } from 'react';
import { api } from '@/lib/api';

interface Props {
  onClose: () => void;
}

function StarSelector({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const [hovered, setHovered] = useState(0);
  return (
    <div className="flex gap-1" role="group" aria-label="Star rating">
      {[1, 2, 3, 4, 5].map((star) => (
        <button
          key={star}
          type="button"
          aria-label={`${star} star${star > 1 ? 's' : ''}`}
          className={`text-3xl transition-colors ${
            star <= (hovered || value) ? 'text-yellow-400' : 'text-neutral-300 dark:text-neutral-600'
          }`}
          onMouseEnter={() => setHovered(star)}
          onMouseLeave={() => setHovered(0)}
          onClick={() => onChange(star)}
        >
          ★
        </button>
      ))}
    </div>
  );
}

export default function FeedbackRequestModal({ onClose }: Props) {
  const [rating,     setRating]     = useState(0);
  const [message,    setMessage]    = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error,      setError]      = useState('');

  function dismiss() {
    sessionStorage.setItem('vf_feedback_dismissed', '1');
    onClose();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (rating === 0) { setError('Please select a star rating.'); return; }
    setSubmitting(true);
    setError('');
    try {
      await api.post('/onboarding/testimonial', { rating, message: message.trim() || '(no comment)' });
      sessionStorage.setItem('vf_feedback_dismissed', '1');
      onClose();
    } catch {
      setError('Something went wrong. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-xl w-full max-w-md p-6">
        <h2 className="text-xl font-bold text-neutral-900 dark:text-neutral-100 mb-1">
          How&apos;s VolunteerFlow working for you?
        </h2>
        <p className="text-sm text-neutral-500 mb-5">
          Your feedback helps us improve. Takes 30 seconds.
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-neutral-500 mb-2">
              Overall rating
            </label>
            <StarSelector value={rating} onChange={setRating} />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-neutral-500 mb-1">
              Tell us more <span className="font-normal normal-case">(optional)</span>
            </label>
            <textarea
              value={message}
              onChange={e => setMessage(e.target.value)}
              rows={3}
              placeholder="What's working well? What could be better?"
              className="w-full px-3 py-2 text-sm border border-neutral-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none resize-none"
            />
          </div>

          {error && <p className="text-sm text-red-500">{error}</p>}

          <div className="flex gap-3 pt-1">
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white text-sm font-semibold rounded-lg transition-colors"
            >
              {submitting ? 'Sending…' : 'Submit Feedback'}
            </button>
            <button
              type="button"
              onClick={dismiss}
              className="px-4 py-2 text-sm text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300 transition-colors"
            >
              Maybe Later
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
