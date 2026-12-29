export function ManifoldBrand({ onAwaken }: { onAwaken: () => void }) {
  return (
    <button
      type="button"
      className="brand row"
      aria-label="Manifold · Replay awakening"
      title="Replay awakening"
      onClick={onAwaken}
    >
      <img src="./mark.svg" alt="" width="35" height="35" />
      MANIFOLD
    </button>
  )
}
