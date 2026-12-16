export default function Loading() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading">
      {[0, 1, 2].map((i) => <div key={i} className="h-28 animate-pulse rounded-xl2 bg-white/70" />)}
    </div>
  );
}
