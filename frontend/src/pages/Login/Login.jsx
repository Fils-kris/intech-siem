import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import logoLight from '../../assets/logo-light.png'

const LOGIN_STYLES = `
  @keyframes radarSpin {
    from { transform: rotate(0deg); }
    to   { transform: rotate(360deg); }
  }
  @keyframes radarPing {
    0%   { transform: scale(0.6); opacity: 0.8; }
    100% { transform: scale(3.5); opacity: 0; }
  }
  @keyframes nodePulse {
    0%, 100% { opacity: 0.45; transform: scale(1); }
    50%       { opacity: 1;    transform: scale(1.25); }
  }
  @keyframes scanFull {
    0%   { top: -2px; opacity: 0; }
    6%   { opacity: 1; }
    94%  { opacity: 1; }
    100% { top: 100vh; opacity: 0; }
  }
  @keyframes cardRise {
    from { opacity: 0; transform: translateY(22px) scale(0.97); }
    to   { opacity: 1; transform: translateY(0) scale(1); }
  }
  @keyframes ringPulse {
    0%,100% { box-shadow: 0 4px 24px rgba(0,0,0,0.6), 0 0 0 0 rgba(0,229,255,0); }
    50%     { box-shadow: 0 4px 24px rgba(0,0,0,0.6), 0 0 0 6px rgba(0,229,255,0.07); }
  }
  @keyframes dotBlink {
    0%,100% { opacity:1; }
    45%,55% { opacity:0.15; }
  }
  @keyframes badgeIn {
    from { opacity:0; transform:scale(0.88) translateY(-8px); }
    to   { opacity:1; transform:scale(1) translateY(0); }
  }
  @keyframes hudIn {
    from { opacity:0; }
    to   { opacity:1; }
  }
  @keyframes cornerStamp {
    0%   { opacity:0; transform:rotate(45deg) scale(0.7); }
    100% { opacity:1; transform:rotate(45deg) scale(1); }
  }
  @keyframes logoScan {
    0%   { top: -3px; opacity: 0; }
    7%   { opacity: 1; }
    88%  { opacity: 1; }
    100% { top: 71px; opacity: 0; }
  }
  @keyframes logoScanFill {
    0%   { height: 0px; opacity: 0; }
    7%   { opacity: 1; }
    88%  { height: 68px; opacity: 1; }
    100% { height: 68px; opacity: 0; }
  }
  .login-field:focus-within label { color: var(--cyan) !important; }
`

const NODES = [
  { top:'12%', left:'6%',  col:'#FF2D55', d:'0s',   r:'2.6s', sz:8 },
  { top:'72%', left:'9%',  col:'#FFB800', d:'0.9s', r:'3.1s', sz:7 },
  { top:'20%', left:'84%', col:'#00E5FF', d:'1.5s', r:'2.3s', sz:9 },
  { top:'78%', left:'80%', col:'#B36EFF', d:'0.4s', r:'2.9s', sz:7 },
  { top:'48%', left:'2%',  col:'#00FF94', d:'2.1s', r:'3.3s', sz:6 },
  { top:'90%', left:'52%', col:'#FF2D55', d:'1.2s', r:'2.1s', sz:6 },
  { top:'35%', left:'93%', col:'#FFB800', d:'1.8s', r:'2.7s', sz:5 },
]

export default function Login() {
  const { user, login }         = useAuth()
  const [email, setEmail]       = useState('')
  const [password, setPassword] = useState('')
  const [showPwd, setShowPwd]   = useState(false)
  const [loading, setLoading]   = useState(false)
  const [error, setError]       = useState('')
  const [focused, setFocused]   = useState(null)

  if (user) return <Navigate to="/dashboard" replace />

  const submit = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try { await login(email, password) }
    catch { setError('Identifiants incorrects. Vérifiez votre email et mot de passe.') }
    finally { setLoading(false) }
  }

  return (
    <>
      <style>{LOGIN_STYLES}</style>
      <div style={{ minHeight:'100vh', background:'var(--bg-void)', position:'relative', overflow:'hidden', display:'flex', alignItems:'center', justifyContent:'center' }}>

        {/* ─── Background: subtle grid ─── */}
        <div style={{
          position:'fixed', inset:0, pointerEvents:'none',
          backgroundImage:`linear-gradient(rgba(0,229,255,0.016) 1px, transparent 1px), linear-gradient(90deg, rgba(0,229,255,0.016) 1px, transparent 1px)`,
          backgroundSize:'58px 58px',
        }}/>

        {/* ─── Background: ambient glows ─── */}
        <div style={{ position:'fixed', top:'8%',   left:'18%', width:640, height:640, borderRadius:'50%', background:'rgba(0,229,255,0.022)', filter:'blur(140px)', pointerEvents:'none' }}/>
        <div style={{ position:'fixed', bottom:'8%', right:'14%', width:520, height:520, borderRadius:'50%', background:'rgba(179,110,255,0.024)', filter:'blur(130px)', pointerEvents:'none' }}/>
        <div style={{ position:'fixed', top:'4%',   right:'3%',  width:280, height:280, borderRadius:'50%', background:'rgba(255,45,85,0.018)',   filter:'blur(90px)',  pointerEvents:'none' }}/>

        {/* ─── Background: large radar (faint) ─── */}
        <div style={{ position:'fixed', top:'50%', left:'50%', transform:'translate(-50%,-50%)', width:720, height:720, borderRadius:'50%', pointerEvents:'none', zIndex:0 }}>
          {[1, 0.75, 0.5, 0.28].map((s, i) => (
            <div key={i} style={{ position:'absolute', borderRadius:'50%', inset:`${(1-s)*50}%`, border:`1px solid rgba(0,229,255,${0.022 + i*0.012})` }}/>
          ))}
          <div style={{ position:'absolute', inset:0, borderRadius:'50%', background:'conic-gradient(from 0deg, transparent 265deg, rgba(0,229,255,0.045) 360deg)', animation:'radarSpin 20s linear infinite' }}/>
          <div style={{ position:'absolute', top:'50%', left:0, right:0, height:1, background:'rgba(0,229,255,0.025)', transform:'translateY(-50%)' }}/>
          <div style={{ position:'absolute', left:'50%', top:0, bottom:0, width:1, background:'rgba(0,229,255,0.025)', transform:'translateX(-50%)' }}/>
        </div>

        {/* ─── Background: scan line ─── */}
        <div style={{ position:'fixed', left:0, right:0, height:2, zIndex:2, pointerEvents:'none', background:'linear-gradient(90deg, transparent 0%, rgba(0,229,255,0.1) 30%, rgba(0,229,255,0.18) 50%, rgba(0,229,255,0.1) 70%, transparent 100%)', animation:'scanFull 9s ease-in-out infinite' }}/>

        {/* ─── Background: threat nodes ─── */}
        {NODES.map((n, i) => (
          <div key={i} style={{ position:'fixed', top:n.top, left:n.left, width:n.sz, height:n.sz, borderRadius:'50%', background:n.col, boxShadow:`0 0 ${n.sz+4}px ${n.col}`, animation:`nodePulse ${n.r} ease infinite`, animationDelay:n.d, zIndex:1, pointerEvents:'none' }}>
            <div style={{ position:'absolute', inset:-6, borderRadius:'50%', border:`1px solid ${n.col}`, animation:`radarPing ${n.r} ease-out infinite`, animationDelay:n.d }}/>
          </div>
        ))}

        {/* ─── HUD: top-left ─── */}
        <div style={{ position:'fixed', top:22, left:26, zIndex:5, pointerEvents:'none', animation:'hudIn 1.2s ease 0.9s both' }}>
          <div style={{ display:'flex', alignItems:'center', gap:6, marginBottom:4 }}>
            <span style={{ width:6, height:6, borderRadius:'50%', background:'var(--red)', boxShadow:'0 0 5px var(--red)', display:'inline-block', flexShrink:0 }}/>
            <span style={{ fontFamily:'Fira Code', fontWeight:900, fontSize:13, color:'var(--red)' }}>3</span>
            <span style={{ fontFamily:'Fira Code', fontSize:8, color:'var(--text-muted)', letterSpacing:'0.14em', textTransform:'uppercase' }}>MENACES ACTIVES</span>
          </div>
          <div style={{ display:'flex', alignItems:'center', gap:6 }}>
            <span style={{ width:6, height:6, borderRadius:'50%', background:'var(--amber)', display:'inline-block', flexShrink:0 }}/>
            <span style={{ fontFamily:'Fira Code', fontWeight:900, fontSize:13, color:'var(--amber)' }}>847</span>
            <span style={{ fontFamily:'Fira Code', fontSize:8, color:'var(--text-muted)', letterSpacing:'0.14em', textTransform:'uppercase' }}>EVENTS/MIN</span>
          </div>
        </div>

        {/* ─── HUD: top-right ─── */}
        <div style={{ position:'fixed', top:22, right:26, zIndex:5, pointerEvents:'none', textAlign:'right', animation:'hudIn 1.2s ease 1.0s both' }}>
          <div style={{ display:'flex', alignItems:'center', justifyContent:'flex-end', gap:6, marginBottom:4 }}>
            <span style={{ fontFamily:'Fira Code', fontSize:8, color:'var(--text-muted)', letterSpacing:'0.14em', textTransform:'uppercase' }}>WAZUH AGENT</span>
            <span style={{ fontFamily:'Fira Code', fontWeight:900, fontSize:13, color:'var(--green)' }}>ACTIF</span>
            <span style={{ width:6, height:6, borderRadius:'50%', background:'var(--green)', boxShadow:'0 0 5px var(--green)', display:'inline-block', flexShrink:0 }}/>
          </div>
          <div style={{ display:'flex', alignItems:'center', justifyContent:'flex-end', gap:6 }}>
            <span style={{ fontFamily:'Fira Code', fontSize:8, color:'var(--text-muted)', letterSpacing:'0.14em', textTransform:'uppercase' }}>SOC MONITORING</span>
            <span style={{ fontFamily:'Fira Code', fontWeight:900, fontSize:13, color:'var(--cyan)' }}>24/7</span>
            <span style={{ width:6, height:6, borderRadius:'50%', background:'var(--cyan)', display:'inline-block', flexShrink:0 }}/>
          </div>
        </div>

        {/* ─── HUD: bottom-left ─── */}
        <div style={{ position:'fixed', bottom:22, left:26, zIndex:5, pointerEvents:'none', animation:'hudIn 1.2s ease 1.1s both' }}>
          <div style={{ display:'flex', alignItems:'center', gap:6, marginBottom:4 }}>
            <span style={{ width:6, height:6, borderRadius:'50%', background:'var(--green)', display:'inline-block', flexShrink:0 }}/>
            <span style={{ fontFamily:'Fira Code', fontWeight:900, fontSize:13, color:'var(--green)' }}>99.9%</span>
            <span style={{ fontFamily:'Fira Code', fontSize:8, color:'var(--text-muted)', letterSpacing:'0.14em', textTransform:'uppercase' }}>UPTIME</span>
          </div>
          <div style={{ display:'flex', alignItems:'center', gap:6 }}>
            <span style={{ width:6, height:6, borderRadius:'50%', background:'var(--cyan)', display:'inline-block', flexShrink:0 }}/>
            <span style={{ fontFamily:'Fira Code', fontWeight:900, fontSize:13, color:'var(--cyan)' }}>TLS 1.3</span>
            <span style={{ fontFamily:'Fira Code', fontSize:8, color:'var(--text-muted)', letterSpacing:'0.14em', textTransform:'uppercase' }}>CHIFFREMENT</span>
          </div>
        </div>

        {/* ─── HUD: bottom-right ─── */}
        <div style={{ position:'fixed', bottom:22, right:26, zIndex:5, pointerEvents:'none', textAlign:'right', animation:'hudIn 1.2s ease 1.2s both' }}>
          <div style={{ display:'flex', alignItems:'center', justifyContent:'flex-end', gap:6, marginBottom:4 }}>
            <span style={{ fontFamily:'Fira Code', fontSize:8, color:'var(--text-muted)', letterSpacing:'0.14em', textTransform:'uppercase' }}>INTECH SIEM</span>
            <span style={{ fontFamily:'Fira Code', fontWeight:900, fontSize:13, color:'var(--cyan)' }}>v3.0</span>
            <span style={{ width:6, height:6, borderRadius:'50%', background:'var(--cyan)', display:'inline-block', flexShrink:0 }}/>
          </div>
          <div style={{ display:'flex', alignItems:'center', justifyContent:'flex-end', gap:6 }}>
            <span style={{ fontFamily:'Fira Code', fontSize:8, color:'var(--text-muted)', letterSpacing:'0.14em', textTransform:'uppercase' }}>ACTIVE RESPONSE</span>
            <span style={{ fontFamily:'Fira Code', fontWeight:900, fontSize:13, color:'var(--green)' }}>ON</span>
            <span style={{ width:6, height:6, borderRadius:'50%', background:'var(--green)', boxShadow:'0 0 5px var(--green)', display:'inline-block', flexShrink:0 }}/>
          </div>
        </div>

        {/* ════════════════════════════════════════
            FLOATING LOGIN CARD
        ════════════════════════════════════════ */}
        <div style={{
          position:'relative', zIndex:10,
          width:'100%', maxWidth:400,
          margin:'0 16px',
          background:'rgba(12,21,40,0.9)',
          backdropFilter:'blur(28px)',
          WebkitBackdropFilter:'blur(28px)',
          border:'1px solid rgba(0,229,255,0.12)',
          borderRadius:22,
          boxShadow:'0 0 0 1px rgba(0,229,255,0.04), 0 40px 100px rgba(0,0,0,0.9), 0 0 70px rgba(0,229,255,0.04)',
          overflow:'hidden',
          animation:'cardRise 0.75s cubic-bezier(0.16,1,0.3,1) both',
        }}>
          {/* Top accent line */}
          <div style={{ height:1, background:'linear-gradient(90deg, transparent, rgba(0,229,255,0.5) 30%, rgba(0,229,255,0.7) 50%, rgba(0,229,255,0.5) 70%, transparent)' }}/>

          {/* RESTRICTED stamp */}
          <div style={{ position:'absolute', top:0, right:0, width:84, height:84, overflow:'hidden', pointerEvents:'none' }}>
            <div style={{ position:'absolute', top:20, right:-28, width:114, padding:'2px 0', textAlign:'center', fontSize:7.5, fontFamily:'Fira Code', fontWeight:800, color:'rgba(255,45,85,0.42)', letterSpacing:'0.2em', background:'rgba(255,45,85,0.06)', transform:'rotate(45deg)', animation:'cornerStamp 0.5s cubic-bezier(0.16,1,0.3,1) 0.6s both' }}>RESTRICTED</div>
          </div>

          <div style={{ padding:'30px 34px 34px' }}>

            {/* ── Tactical badge ── */}
            <div style={{ display:'flex', flexDirection:'column', alignItems:'center', marginBottom:22, animation:'badgeIn 0.6s cubic-bezier(0.16,1,0.3,1) 0.2s both' }}>
              {/* Top brackets */}
              <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', width:204, marginBottom:9 }}>
                <span style={{ fontFamily:'Fira Code', fontSize:11, color:'rgba(0,229,255,0.35)', letterSpacing:'-0.1em', lineHeight:1 }}>┌─</span>
                <span style={{ fontFamily:'Fira Code', fontSize:7.5, fontWeight:700, color:'rgba(0,229,255,0.25)', letterSpacing:'0.22em' }}>SEC/CLASS</span>
                <span style={{ fontFamily:'Fira Code', fontSize:11, color:'rgba(0,229,255,0.35)', letterSpacing:'-0.1em', lineHeight:1 }}>─┐</span>
              </div>

              {/* Logo ring */}
              <div style={{ width:68, height:68, borderRadius:17, background:'#ffffff', border:'1px solid rgba(0,229,255,0.2)', display:'flex', alignItems:'center', justifyContent:'center', position:'relative', animation:'ringPulse 4s ease infinite', boxShadow:'0 4px 22px rgba(0,0,0,0.55)', overflow:'hidden' }}>
                <span style={{ position:'absolute', top:3, left:4,  fontFamily:'Fira Code', fontSize:7, color:'rgba(0,155,180,0.5)', lineHeight:1, zIndex:4 }}>◆</span>
                <span style={{ position:'absolute', top:3, right:4, fontFamily:'Fira Code', fontSize:7, color:'rgba(0,155,180,0.5)', lineHeight:1, zIndex:4 }}>◆</span>
                <span style={{ position:'absolute', bottom:3, left:4,  fontFamily:'Fira Code', fontSize:7, color:'rgba(0,155,180,0.5)', lineHeight:1, zIndex:4 }}>◆</span>
                <span style={{ position:'absolute', bottom:3, right:4, fontFamily:'Fira Code', fontSize:7, color:'rgba(0,155,180,0.5)', lineHeight:1, zIndex:4 }}>◆</span>

                {/* Scanned-area fill (grows behind the line) */}
                <div style={{
                  position:'absolute', left:0, right:0, top:0,
                  background:'linear-gradient(180deg, rgba(0,229,255,0.07) 0%, rgba(0,229,255,0.04) 100%)',
                  pointerEvents:'none', zIndex:2,
                  animation:'logoScanFill 3s ease-in-out infinite',
                  animationDelay:'0.8s',
                }}/>

                {/* Scan line */}
                <div style={{
                  position:'absolute', left:0, right:0, height:2,
                  background:'linear-gradient(90deg, transparent 0%, rgba(0,200,225,0.7) 15%, rgba(0,229,255,1) 50%, rgba(0,200,225,0.7) 85%, transparent 100%)',
                  boxShadow:'0 0 6px rgba(0,229,255,0.9), 0 0 14px rgba(0,229,255,0.45)',
                  pointerEvents:'none', zIndex:3,
                  animation:'logoScan 3s ease-in-out infinite',
                  animationDelay:'0.8s',
                }}/>

                <img src={logoLight} alt="INTECH SIEM" style={{ width:48, height:48, objectFit:'contain', display:'block', position:'relative', zIndex:1 }}/>
              </div>

              {/* Wordmark */}
              <div style={{ textAlign:'center', marginTop:11 }}>
                <div style={{ fontFamily:'Outfit', fontWeight:900, fontSize:22, letterSpacing:'0.24em', background:'linear-gradient(120deg, #ffffff 0%, #c8f0ff 45%, var(--cyan) 100%)', WebkitBackgroundClip:'text', WebkitTextFillColor:'transparent', textTransform:'uppercase', lineHeight:1 }}>INTECH</div>
                <div style={{ fontFamily:'Fira Code', fontSize:9.5, letterSpacing:'0.28em', color:'var(--cyan)', marginTop:2, opacity:0.72 }}>── SIEM ──</div>
              </div>

              {/* Bottom brackets + status */}
              <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', width:204, marginTop:9 }}>
                <span style={{ fontFamily:'Fira Code', fontSize:11, color:'rgba(0,229,255,0.35)', letterSpacing:'-0.1em', lineHeight:1 }}>└─</span>
                <div style={{ display:'flex', alignItems:'center', gap:5 }}>
                  <div style={{ width:5, height:5, borderRadius:'50%', background:'var(--green)', boxShadow:'0 0 5px rgba(0,255,148,0.7)', animation:'dotBlink 2.8s ease-in-out infinite', flexShrink:0 }}/>
                  <span style={{ fontFamily:'Fira Code', fontSize:7.5, fontWeight:700, color:'var(--green)', letterSpacing:'0.1em' }}>ONLINE</span>
                  <span style={{ fontFamily:'Fira Code', fontSize:7.5, color:'rgba(0,229,255,0.28)', letterSpacing:'0.05em' }}>v3.0</span>
                </div>
                <span style={{ fontFamily:'Fira Code', fontSize:11, color:'rgba(0,229,255,0.35)', letterSpacing:'-0.1em', lineHeight:1 }}>─┘</span>
              </div>
            </div>

            {/* Separator */}
            <div style={{ display:'flex', alignItems:'center', gap:10, marginBottom:20 }}>
              <div style={{ height:1, flex:1, background:'linear-gradient(90deg, rgba(0,229,255,0.15), transparent)' }}/>
              <span style={{ fontSize:8.5, fontFamily:'Fira Code', color:'var(--text-muted)', letterSpacing:'0.18em', textTransform:'uppercase', flexShrink:0 }}>VÉRIFICATION D'ACCÈS</span>
              <div style={{ height:1, flex:1, background:'linear-gradient(90deg, transparent, rgba(0,229,255,0.15))' }}/>
            </div>

            {/* ── Form ── */}
            <form onSubmit={submit} style={{ display:'flex', flexDirection:'column', gap:14 }}>

              {/* Email */}
              <div className="login-field">
                <label htmlFor="login-email" style={{ display:'block', fontSize:9.5, fontWeight:700, fontFamily:'Fira Code', color:focused==='email'?'var(--cyan)':'var(--text-muted)', letterSpacing:'0.14em', textTransform:'uppercase', marginBottom:6, transition:'color 0.15s' }}>
                  Identifiant opérateur
                </label>
                <div style={{ position:'relative' }}>
                  <span style={{ position:'absolute', left:13, top:'50%', transform:'translateY(-50%)', fontSize:13, color:focused==='email'?'var(--cyan)':'var(--text-muted)', fontFamily:'Fira Code', lineHeight:1, pointerEvents:'none', transition:'color 0.15s' }}>@</span>
                  <input
                    id="login-email" type="email" value={email}
                    onChange={e => setEmail(e.target.value)}
                    onFocus={() => setFocused('email')} onBlur={() => setFocused(null)}
                    required className="input-field"
                    style={{ width:'100%', padding:'11px 13px 11px 34px', fontSize:13, borderRadius:10, boxSizing:'border-box' }}
                    placeholder="operateur@intech-siem.local"
                    autoComplete="username"
                  />
                </div>
              </div>

              {/* Password */}
              <div className="login-field">
                <label htmlFor="login-password" style={{ display:'block', fontSize:9.5, fontWeight:700, fontFamily:'Fira Code', color:focused==='password'?'var(--cyan)':'var(--text-muted)', letterSpacing:'0.14em', textTransform:'uppercase', marginBottom:6, transition:'color 0.15s' }}>
                  Code d'accès
                </label>
                <div style={{ position:'relative' }}>
                  <span style={{ position:'absolute', left:12, top:'50%', transform:'translateY(-50%)', fontSize:13, color:focused==='password'?'var(--cyan)':'var(--text-muted)', fontFamily:'Fira Code', lineHeight:1, pointerEvents:'none', transition:'color 0.15s' }}>◈</span>
                  <input
                    id="login-password" type={showPwd?'text':'password'} value={password}
                    onChange={e => setPassword(e.target.value)}
                    onFocus={() => setFocused('password')} onBlur={() => setFocused(null)}
                    required className="input-field"
                    style={{ width:'100%', padding:'11px 40px 11px 34px', fontSize:13, borderRadius:10, boxSizing:'border-box' }}
                    placeholder="••••••••••••"
                    autoComplete="current-password"
                  />
                  <button type="button" onClick={() => setShowPwd(v => !v)} tabIndex={-1}
                    aria-label={showPwd ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                    style={{ position:'absolute', right:11, top:'50%', transform:'translateY(-50%)', background:'none', border:'none', cursor:'pointer', color:'var(--text-muted)', fontSize:14, padding:4, lineHeight:1, transition:'color 0.15s' }}
                    onMouseEnter={e => e.currentTarget.style.color='var(--cyan)'}
                    onMouseLeave={e => e.currentTarget.style.color='var(--text-muted)'}
                  >{showPwd ? '◉' : '○'}</button>
                </div>
              </div>

              {/* Error */}
              {error && (
                <div style={{ padding:'9px 12px', borderRadius:9, background:'rgba(255,45,85,0.07)', border:'1px solid rgba(255,45,85,0.25)', fontSize:12, color:'var(--red)', display:'flex', alignItems:'center', gap:8 }}>
                  <span style={{ fontSize:15, flexShrink:0, lineHeight:1 }}>⊗</span>
                  <span style={{ lineHeight:1.4 }}>{error}</span>
                </div>
              )}

              {/* Submit */}
              <button type="submit" disabled={loading} className="btn btn-primary"
                style={{ padding:'13px', fontSize:13, marginTop:6, justifyContent:'center', width:'100%', borderRadius:11, fontWeight:800, letterSpacing:'0.1em', textTransform:'uppercase', opacity:loading?0.75:1, transition:'all 0.2s', gap:10, display:'flex', alignItems:'center' }}>
                {loading ? (
                  <><span className="anim-spin" style={{ display:'inline-block', width:13, height:13, flexShrink:0, borderRadius:'50%', border:'2px solid rgba(0,0,0,0.2)', borderTopColor:'var(--bg-void)' }}/> Vérification en cours…</>
                ) : <>Accéder au SOC →</>}
              </button>
            </form>

            {/* Footer */}
            <div style={{ marginTop:20, display:'flex', alignItems:'center', justifyContent:'center', gap:0 }}>
              {[
                { icon:'■', label:'TLS 1.3',        col:'var(--green)' },
                { icon:'◈', label:'INTECH SIEM v3',  col:'var(--text-dim)' },
                { icon:'■', label:'SOC 24/7',         col:'var(--green)' },
              ].map((b, i) => (
                <span key={i} style={{ display:'flex', alignItems:'center', gap:5 }}>
                  {i > 0 && <span style={{ margin:'0 10px', color:'var(--border-mid)', fontSize:10 }}>·</span>}
                  <span style={{ display:'flex', alignItems:'center', gap:4, fontSize:8.5, fontFamily:'Fira Code', color:'var(--text-dim)' }}>
                    <span style={{ color:b.col, fontSize:7 }}>{b.icon}</span>
                    {b.label}
                  </span>
                </span>
              ))}
            </div>
          </div>

          {/* Bottom accent line */}
          <div style={{ height:1, background:'linear-gradient(90deg, transparent, rgba(0,229,255,0.2) 40%, rgba(0,229,255,0.2) 60%, transparent)' }}/>
        </div>
      </div>
    </>
  )
}
