/** Shown when this deployment has no published metagame. This is not an empty result set. */
export function MissingSnapshot({ reason }: { reason: string }) {
  return (
    <section className="max-w-2xl space-y-3 rounded-xl border border-amber-900/60 bg-amber-950/30 p-5">
      <h1 className="text-xl font-semibold text-amber-200">Metagame data has not been published</h1>
      <p className="text-sm leading-6 text-neutral-300">
        We’re not showing an empty metagame. Check back when tournament results are available.
      </p>
      <p className="text-xs text-neutral-500">{reason}</p>
    </section>
  );
}
