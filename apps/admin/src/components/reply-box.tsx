'use client';

import { useState } from 'react';

/** Reply textarea with canned replies (support SLA: one click inserts a prepared answer). */
export function ReplyBox({ replies }: { replies: { id: string; title: string; body: string }[] }) {
  const [text, setText] = useState('');
  return (
    <div className="grid gap-2">
      {replies.length ? (
        <div className="flex flex-wrap gap-1.5" aria-label="Gotowe odpowiedzi">
          {replies.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => {
                setText((t) => (t ? `${t}\n\n${r.body}` : r.body));
              }}
              className="border-line hover:bg-tile rounded-pill h-7 border px-3 text-xs"
            >
              {r.title}
            </button>
          ))}
          <a
            href="/tickets/replies"
            className="text-ink-muted hover:text-ink px-2 text-xs leading-7"
          >
            Zarządzaj →
          </a>
        </div>
      ) : null}
      <textarea
        name="body"
        required
        maxLength={5000}
        rows={7}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
        }}
        className="border-line bg-bg text-ink focus:border-ink min-h-24 w-full rounded-sm border px-3 py-2 text-sm outline-none"
      />
    </div>
  );
}
