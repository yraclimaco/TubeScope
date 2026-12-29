"use client";

/** Last resort: one failing page keeps the navigation and offers a retry. */
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="mx-auto max-w-md py-24 text-center">
      <h1 className="text-xl font-bold text-ink">This page didn&apos;t load</h1>
      <p className="mt-2 text-sm text-ink-3">The rest of the site still works. Try again, or pick another page.</p>
      <button type="button" onClick={reset}
        className="mt-6 rounded-full bg-ink px-5 py-2 text-sm font-medium text-bg transition-opacity hover:opacity-90">
        Try again
      </button>
    </div>
  );
}
