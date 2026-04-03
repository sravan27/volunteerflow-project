import { useState, useRef, useCallback, KeyboardEvent } from 'react';
import { SendHorizonal } from 'lucide-react';

interface ChatInputProps {
  onSend:    (content: string) => void;
  onTyping?: (isTyping: boolean) => void;
  disabled?: boolean;
  placeholder?: string;
}

const MAX_LENGTH = 2000;

export default function ChatInput({ onSend, onTyping, disabled, placeholder = 'Type a message…' }: ChatInputProps) {
  const [text, setText]       = useState('');
  const typingTimerRef        = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isTypingRef           = useRef(false);

  const triggerTyping = useCallback((active: boolean) => {
    if (isTypingRef.current === active) return;
    isTypingRef.current = active;
    onTyping?.(active);
  }, [onTyping]);

  const handleChange = useCallback((value: string) => {
    if (value.length > MAX_LENGTH) return;
    setText(value);

    if (value.trim()) {
      triggerTyping(true);
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
      typingTimerRef.current = setTimeout(() => triggerTyping(false), 2500);
    } else {
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
      triggerTyping(false);
    }
  }, [triggerTyping]);

  const submit = useCallback(() => {
    const trimmed = text.trim();
    if (!trimmed || disabled) return;
    onSend(trimmed);
    setText('');
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    triggerTyping(false);
  }, [text, disabled, onSend, triggerTyping]);

  const handleKeyDown = useCallback((e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  }, [submit]);

  const remaining = MAX_LENGTH - text.length;

  return (
    <div className="border-t border-neutral-200 dark:border-neutral-700 px-3 py-2.5 bg-white dark:bg-neutral-900">
      <div className="flex items-end gap-2">
        <textarea
          value={text}
          onChange={(e) => handleChange(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={disabled}
          placeholder={disabled ? 'Connecting…' : placeholder}
          rows={1}
          className="flex-1 resize-none rounded-xl border border-neutral-200 dark:border-neutral-600 bg-neutral-50 dark:bg-neutral-800 px-3 py-2 text-sm text-neutral-800 dark:text-neutral-100 placeholder-neutral-400 dark:placeholder-neutral-500 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent disabled:opacity-50 disabled:cursor-not-allowed leading-snug"
          style={{ maxHeight: '120px', overflowY: 'auto' }}
        />
        <button
          onClick={submit}
          disabled={!text.trim() || disabled}
          title="Send (Enter)"
          className="shrink-0 w-9 h-9 flex items-center justify-center rounded-xl bg-primary-600 hover:bg-primary-700 text-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          <SendHorizonal className="w-4 h-4" />
        </button>
      </div>
      {remaining < 200 && (
        <p className={`text-right text-[10px] mt-1 ${remaining < 50 ? 'text-red-500' : 'text-neutral-400 dark:text-neutral-500'}`}>
          {remaining} left
        </p>
      )}
    </div>
  );
}
