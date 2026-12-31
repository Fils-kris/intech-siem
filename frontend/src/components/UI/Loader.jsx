export default function Loader({ text = 'Chargement...', full = false }) {
  const inner = (
    <div className="flex flex-col items-center gap-4">
      <div style={{ position: 'relative', width: 48, height: 48 }}>
        <div style={{ position:'absolute', inset:0, borderRadius:'50%', border:'2px solid var(--border-dim)', borderTopColor:'var(--cyan)' }} className="anim-spin"/>
        <div style={{ position:'absolute', inset:6, borderRadius:'50%', border:'2px solid var(--border-dim)', borderBottomColor:'var(--violet)' }} className="anim-spin"/>
      </div>
      {text && <span className="font-mono text-xs" style={{ color: 'var(--text-muted)' }}>{text}</span>}
    </div>
  )
  if (full) return (
    <div style={{ position:'fixed', inset:0, background:'var(--bg-void)', display:'flex', alignItems:'center', justifyContent:'center', zIndex:9999 }}>
      {inner}
    </div>
  )
  return <div style={{ display:'flex', alignItems:'center', justifyContent:'center', padding:'60px 0' }}>{inner}</div>
}
