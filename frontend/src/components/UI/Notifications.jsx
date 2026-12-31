import { useNotif } from '../../context/NotifContext'

const ICONS = { critique: '🔴', elevee: '🟠', faible: '🟢', info: '🔵' }
const COLORS = { critique: '#FF2D55', elevee: '#FFB800', faible: '#00FF94', info: '#00E5FF' }

export default function Notifications() {
  const { notifs, retirer } = useNotif()
  if (!notifs.length) return null
  return (
    <div style={{ position:'fixed', top:70, right:20, zIndex:9999, display:'flex', flexDirection:'column', gap:8, maxWidth:340 }}>
      {notifs.map(n => (
        <div key={n.id} className="anim-slide-right"
          style={{ background:'var(--bg-raised)', border:`1px solid ${COLORS[n.type]||'#3D5280'}30`,
            borderLeft:`3px solid ${COLORS[n.type]||'#00E5FF'}`, borderRadius:12, padding:'12px 16px',
            boxShadow:`0 8px 32px rgba(0,0,0,0.3)`, display:'flex', gap:10, alignItems:'flex-start' }}>
          <span style={{ fontSize:18, flexShrink:0 }}>{n.icon || ICONS[n.type] || '📌'}</span>
          <div style={{ flex:1, minWidth:0 }}>
            <div className="font-semibold text-sm" style={{ color:'var(--text-primary)' }}>{n.titre}</div>
            {n.message && <div className="text-xs mt-0.5 line-clamp-2" style={{ color:'var(--text-muted)' }}>{n.message}</div>}
          </div>
          <button onClick={() => retirer(n.id)} style={{ color:'var(--text-muted)', background:'none', border:'none', cursor:'pointer', fontSize:16, lineHeight:1, flexShrink:0 }}>✕</button>
        </div>
      ))}
    </div>
  )
}
