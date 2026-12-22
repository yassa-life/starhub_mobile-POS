"use client";

export default function Error({ retry }: { error: unknown; retry: () => void }) {
  return (
    <main className="min-h-[60dvh] grid place-items-center p-4">
      <div role="alert" className="card max-w-sm w-full space-y-3">
        <h1>This page could not load</h1>
        <p className="text-muted">Check your connection, then try again.</p>
        <button className="btn" onClick={() => retry()}>Try again</button>
      </div>
    </main>
  );
}
