export default function ScoreRing({ score = 0, size = 44, strokeWidth = 3 }) {
  const r = (size - strokeWidth * 2) / 2
  const circ = 2 * Math.PI * r
  const offset = circ - (score / 100) * circ
  const color = score >= 80 ? '#00FF94' : score >= 60 ? '#FFB800' : score >= 40 ? '#FF6B35' : '#FF2D55'
  return (
    <svg width={size} height={size} style={{ flexShrink: 0 }}>
      <circle cx={size/2} cy={size/2} r={r} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth={strokeWidth}/>
      <circle cx={size/2} cy={size/2} r={r} fill="none" stroke={color} strokeWidth={strokeWidth}
        strokeLinecap="round" strokeDasharray={circ} strokeDashoffset={offset}
        transform={`rotate(-90 ${size/2} ${size/2})`}
        style={{ filter: `drop-shadow(0 0 4px ${color}80)`, transition: 'stroke-dashoffset 0.8s cubic-bezier(0.16,1,0.3,1)' }}/>
      <text x="50%" y="50%" dominantBaseline="central" textAnchor="middle"
        fill={color} fontSize={size < 40 ? 9 : 11} fontWeight="700" fontFamily="'Fira Code', monospace">
        {score}
      </text>
    </svg>
  )
}
