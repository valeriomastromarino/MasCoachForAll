"use client";

// The outline of a page while its data loads (1 December 2026): three cards with lines in place of the text, so nothing
// jumps when the numbers arrive. The text for screen readers says what is happening.

function Line({ w = "100%", h = 10 }: { w?: string; h?: number }) {
  return <span className="skeleton-line" style={{ width: w, height: h }} />;
}

export function PageSkeleton({ label = "Carico i dati…" }: { label?: string }) {
  return (
    <div className="space-y-3" role="status" aria-live="polite">
      <span className="sr-only">{label}</span>
      <div className="card space-y-2.5 p-5" aria-hidden>
        <Line w="38%" />
        <Line w="62%" h={22} />
        <Line w="80%" />
      </div>
      <div className="card space-y-2.5 p-5" aria-hidden>
        <Line w="45%" />
        <Line h={90} />
        <Line w="70%" />
      </div>
      <div className="card grid grid-cols-3 gap-3 p-5" aria-hidden>
        {[0, 1, 2].map((i) => (
          <div key={i} className="space-y-2">
            <Line w="60%" />
            <Line w="80%" h={20} />
          </div>
        ))}
      </div>
    </div>
  );
}
