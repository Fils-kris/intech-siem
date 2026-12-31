const LEVELS = {
  1:  { label:'Info',     color:'#3D5280', bg:'rgba(61,82,128,0.12)' },
  2:  { label:'Info',     color:'#3D5280', bg:'rgba(61,82,128,0.12)' },
  3:  { label:'Info',     color:'#3D5280', bg:'rgba(61,82,128,0.12)' },
  4:  { label:'Faible',   color:'#8B9DC3', bg:'rgba(139,157,195,0.10)' },
  5:  { label:'Faible',   color:'#8B9DC3', bg:'rgba(139,157,195,0.10)' },
  6:  { label:'Moyen',    color:'#00E5FF', bg:'rgba(0,229,255,0.08)' },
  7:  { label:'Moyen',    color:'#00E5FF', bg:'rgba(0,229,255,0.08)' },
  8:  { label:'Élevé',    color:'#FFB800', bg:'rgba(255,184,0,0.10)' },
  9:  { label:'Élevé',    color:'#FFB800', bg:'rgba(255,184,0,0.10)' },
  10: { label:'Critique', color:'#FF6B35', bg:'rgba(255,107,53,0.10)' },
  11: { label:'Critique', color:'#FF2D55', bg:'rgba(255,45,85,0.10)' },
  12: { label:'Critique', color:'#FF2D55', bg:'rgba(255,45,85,0.10)' },
}
export default function LevelBadge({ level, badge }) {
  const cfg = LEVELS[parseInt(level)] || LEVELS[4]
  const txt = badge || cfg.label
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold font-mono whitespace-nowrap"
      style={{ color: cfg.color, background: cfg.bg, border: `1px solid ${cfg.color}25` }}>
      <span className="w-1.5 h-1.5 rounded-full" style={{ background: cfg.color, flexShrink: 0 }}/>
      {txt}
    </span>
  )
}
