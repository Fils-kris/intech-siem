import { NavLink, useLocation } from 'react-router-dom'
import { useTheme } from '../../context/ThemeContext'
import { useAuth } from '../../context/AuthContext'
import logoLight from '../../assets/logo-light.png'

const LOGO_STYLES = `
  @keyframes sidebarScan {
    0%   { top:-2px; opacity:0; }
    8%   { opacity:1; }
    92%  { opacity:1; }
    100% { top:calc(100% + 2px); opacity:0; }
  }
  @keyframes ringPulse {
    0%,100% { box-shadow:0 0 0 0 rgba(0,229,255,0), inset 0 0 10px rgba(0,229,255,0.08); }
    50%     { box-shadow:0 0 0 5px rgba(0,229,255,0.06), inset 0 0 16px rgba(0,229,255,0.15); }
  }
  @keyframes dotBlink {
    0%,100% { opacity:1; }
    45%,55% { opacity:0.2; }
  }
  @keyframes logoBadgeIn {
    from { opacity:0; transform:scale(0.88) translateY(-6px); }
    to   { opacity:1; transform:scale(1) translateY(0); }
  }
  @keyframes cornerFlicker {
    0%,93%,100% { opacity:0.35; }
    95%,98%     { opacity:0.9; }
  }
`

const NAV = [
  { to:'/dashboard', icon:'⬡', label:'Tableau de bord', badge:null },
  { to:'/menaces',   icon:'◈', label:'Menaces',         badge:'hot' },
  { to:'/alertes',   icon:'⊗', label:'Alertes',         badge:null },
  { to:'/agents',    icon:'⬢', label:'Machines',        badge:null },
  { to:'/incidents', icon:'⊕', label:'Incidents',       badge:null },
  { to:'/rapport',   icon:'⊞', label:'Rapport IA',      badge:null },
  { to:'/logs',      icon:'≡', label:'Journaux',        badge:null },
]

export default function Sidebar() {
  const { theme, toggle } = useTheme()
  const { user, logout } = useAuth()
  const loc = useLocation()

  return (
    <aside style={{ width:220, flexShrink:0, background:'var(--bg-deep)', borderRight:'1px solid var(--border-dim)', display:'flex', flexDirection:'column', height:'100vh', position:'sticky', top:0 }}>
      <style>{LOGO_STYLES}</style>

      {/* ── Logo ── */}
      <div style={{ padding:'16px 14px 13px', borderBottom:'1px solid var(--border-dim)', position:'relative', overflow:'hidden' }}>
        {/* Scan line */}
        <div style={{
          position:'absolute', left:0, right:0, height:'1px', pointerEvents:'none', zIndex:3,
          background:'linear-gradient(90deg, transparent 0%, rgba(0,229,255,0.5) 40%, rgba(0,229,255,0.7) 50%, rgba(0,229,255,0.5) 60%, transparent 100%)',
          animation:'sidebarScan 5s linear infinite',
        }}/>

        {/* Badge container */}
        <div style={{ display:'flex', flexDirection:'column', alignItems:'center', gap:0, animation:'logoBadgeIn 0.7s cubic-bezier(0.16,1,0.3,1) 0.1s both' }}>

          {/* Top bracket row */}
          <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', width:'100%', padding:'0 4px', marginBottom:7 }}>
            <div style={{ display:'flex', flexDirection:'column', animation:'cornerFlicker 8s ease infinite' }}>
              <span style={{ fontFamily:'Fira Code', fontSize:10, color:'rgba(0,229,255,0.45)', lineHeight:1, display:'block', letterSpacing:'-0.1em' }}>┌─</span>
            </div>
            <span style={{ fontFamily:'Fira Code', fontSize:7.5, fontWeight:700, color:'rgba(0,229,255,0.3)', letterSpacing:'0.2em', textTransform:'uppercase' }}>SEC/CLASS</span>
            <div style={{ animation:'cornerFlicker 8s ease infinite 0.5s' }}>
              <span style={{ fontFamily:'Fira Code', fontSize:10, color:'rgba(0,229,255,0.45)', lineHeight:1, display:'block', letterSpacing:'-0.1em' }}>─┐</span>
            </div>
          </div>

          {/* Logo image ring */}
          <div style={{
            width:62, height:62, borderRadius:15,
            background:'#ffffff',
            border:'1px solid rgba(0,229,255,0.22)',
            display:'flex', alignItems:'center', justifyContent:'center',
            position:'relative', flexShrink:0,
            animation:'ringPulse 3.5s ease infinite',
            boxShadow:'0 2px 16px rgba(0,0,0,0.35)',
          }}>
            {/* Corner accents */}
            <span style={{ position:'absolute', top:3, left:4, fontFamily:'Fira Code', fontSize:7, color:'rgba(0,180,200,0.55)', lineHeight:1 }}>◆</span>
            <span style={{ position:'absolute', top:3, right:4, fontFamily:'Fira Code', fontSize:7, color:'rgba(0,180,200,0.55)', lineHeight:1 }}>◆</span>
            <span style={{ position:'absolute', bottom:3, left:4, fontFamily:'Fira Code', fontSize:7, color:'rgba(0,180,200,0.55)', lineHeight:1 }}>◆</span>
            <span style={{ position:'absolute', bottom:3, right:4, fontFamily:'Fira Code', fontSize:7, color:'rgba(0,180,200,0.55)', lineHeight:1 }}>◆</span>
            <img
              src={logoLight}
              alt="INTECH SIEM"
              style={{ width:44, height:44, objectFit:'contain', display:'block' }}
            />
          </div>

          {/* INTECH wordmark */}
          <div style={{ marginTop:9, textAlign:'center' }}>
            <div style={{
              fontFamily:'Outfit', fontWeight:900, fontSize:19, letterSpacing:'0.24em',
              background:'linear-gradient(120deg, #ffffff 0%, #c8f0ff 45%, var(--cyan) 100%)',
              WebkitBackgroundClip:'text', WebkitTextFillColor:'transparent',
              textTransform:'uppercase', lineHeight:1,
            }}>INTECH</div>
            <div style={{
              fontFamily:'Fira Code', fontSize:9, letterSpacing:'0.28em',
              color:'var(--cyan)', marginTop:2, opacity:0.75,
            }}>── SIEM ──</div>
          </div>

          {/* Bottom bracket row + status */}
          <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', width:'100%', padding:'0 4px', marginTop:7 }}>
            <div style={{ animation:'cornerFlicker 8s ease infinite 1s' }}>
              <span style={{ fontFamily:'Fira Code', fontSize:10, color:'rgba(0,229,255,0.45)', lineHeight:1, display:'block', letterSpacing:'-0.1em' }}>└─</span>
            </div>
            <div style={{ display:'flex', alignItems:'center', gap:5 }}>
              <div style={{ width:5, height:5, borderRadius:'50%', background:'var(--green)', boxShadow:'0 0 5px rgba(0,255,148,0.7)', animation:'dotBlink 2.5s ease-in-out infinite', flexShrink:0 }}/>
              <span style={{ fontFamily:'Fira Code', fontSize:7.5, fontWeight:700, color:'var(--green)', letterSpacing:'0.1em' }}>ONLINE</span>
              <span style={{ fontFamily:'Fira Code', fontSize:7.5, color:'rgba(0,229,255,0.3)', letterSpacing:'0.05em' }}>v3.0</span>
            </div>
            <div style={{ animation:'cornerFlicker 8s ease infinite 1.5s' }}>
              <span style={{ fontFamily:'Fira Code', fontSize:10, color:'rgba(0,229,255,0.45)', lineHeight:1, display:'block', letterSpacing:'-0.1em' }}>─┘</span>
            </div>
          </div>
        </div>
      </div>

      {/* Nav */}
      <nav style={{ flex:1, padding:'12px 8px', overflowY:'auto', display:'flex', flexDirection:'column', gap:2 }}>
        {NAV.map(item => (
          <NavLink key={item.to} to={item.to}
            style={({ isActive }) => ({
              display:'flex', alignItems:'center', gap:10, padding:'10px 12px', borderRadius:10,
              textDecoration:'none', fontWeight: isActive ? 700 : 500, fontSize:14,
              background: isActive ? 'var(--cyan-20)' : 'transparent',
              color: isActive ? 'var(--cyan)' : 'var(--text-secondary)',
              borderLeft: isActive ? '3px solid var(--cyan)' : '3px solid transparent',
              boxShadow: isActive ? 'inset 0 0 16px rgba(0,229,255,0.08)' : 'none',
              paddingLeft: isActive ? '10px' : '12px',
              transition:'all 0.15s ease'
            })}>
            <span style={{ fontSize:16, fontFamily:'monospace' }}>{item.icon}</span>
            <span style={{ flex:1 }}>{item.label}</span>
            {item.badge === 'hot' && (
              <span className="anim-blink" style={{ fontSize:8, background:'var(--red)', color:'white', borderRadius:4, padding:'1px 4px', fontWeight:700, letterSpacing:'0.05em' }}>LIVE</span>
            )}
          </NavLink>
        ))}
      </nav>

      {/* Footer */}
      <div style={{ padding:'12px 8px', borderTop:'1px solid var(--border-dim)', display:'flex', flexDirection:'column', gap:6 }}>
        {/* Theme toggle */}
        <button onClick={toggle}
          style={{ display:'flex', alignItems:'center', gap:10, padding:'10px 12px', borderRadius:10, border:'none', cursor:'pointer', background:'transparent', color:'var(--text-muted)', fontSize:13, fontFamily:'Outfit', fontWeight:500, transition:'all 0.15s' }}
          className="row">
          <span style={{ fontSize:16 }}>{theme === 'dark' ? '☀️' : '🌙'}</span>
          <span>{theme === 'dark' ? 'Mode clair' : 'Mode sombre'}</span>
        </button>

        {/* User */}
        <div style={{ display:'flex', alignItems:'center', gap:10, padding:'10px 12px', borderRadius:10, background:'var(--border-dim)' }}>
          <div style={{ width:32, height:32, borderRadius:'50%', background:'var(--cyan-10)', border:'1px solid var(--cyan)', display:'flex', alignItems:'center', justifyContent:'center', fontSize:13, fontWeight:700, color:'var(--cyan)', flexShrink:0 }}>
            {user?.prenom?.[0] || 'A'}
          </div>
          <div style={{ flex:1, minWidth:0 }}>
            <div className="font-semibold text-xs truncate" style={{ color:'var(--text-primary)' }}>{user?.prenom} {user?.nom}</div>
            <div className="text-xs truncate" style={{ color:'var(--text-muted)', fontSize:10 }}>{user?.role || 'Analyste SOC'}</div>
          </div>
          <button onClick={logout} title="Déconnexion"
            style={{ background:'none', border:'none', cursor:'pointer', color:'var(--text-muted)', fontSize:14, flexShrink:0, padding:4, borderRadius:6 }}
            className="hover:text-red-400">⏻</button>
        </div>
      </div>
    </aside>
  )
}
