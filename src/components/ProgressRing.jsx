export default function ProgressRing({ value, size = 196, stroke = 12, busy = false, children }) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const known = Number.isFinite(value)
  const v = known ? Math.max(0, Math.min(1, value)) : 0.12
  const inner = r - stroke - 8
  return (
    <div className={`meter ${known ? '' : 'meter-unknown'}`} style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle className="meter-track" cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} />
        {busy && (
          <circle className="meter-orbit" cx={size / 2} cy={size / 2} r={inner} strokeWidth="2"
            strokeDasharray={`2 ${((2 * Math.PI * inner) / 48 - 2).toFixed(2)}`} />
        )}
        <circle
          className="meter-value"
          cx={size / 2} cy={size / 2} r={r}
          strokeWidth={stroke}
          strokeDasharray={c}
          strokeDashoffset={c * (1 - v)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <div className="meter-center">{children}</div>
    </div>
  )
}
