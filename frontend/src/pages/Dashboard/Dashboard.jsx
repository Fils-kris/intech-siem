import { useState, useEffect, useCallback } from 'react'
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from 'recharts'
import api from '../../services/api'
import ScoreRing from '../../components/UI/ScoreRing'
import { useRealtimeSync } from '../../hooks/useRealtimeSync'

const DASH_STYLES = `
  @keyframes barGrow {
    from { width: 0; }
    to   { width: var(--bar-w, 0%); }
  }
  @keyframes numPop {
    0%   { opacity: 0; transform: scale(0.7) translateY(8px); }
    65%  { transform: scale(1.05) translateY(-2px); }
    100% { opacity: 1; transform: scale(1) translateY(0); }
  }
  @keyframes livePulse {
    0%, 100% { box-shadow: 0 0 0 0 rgba(0,229,255,0.4); }
    50%       { box-shadow: 0 0 0 6px rgba(0,229,255,0); }
  }
  @keyframes scoreReveal {
    from { opacity: 0; transform: scale(0.8); }
    to   { opacity: 1; transform: scale(1); }
  }
  .bar-fill  { animation: barGrow 0.9s cubic-bezier(0.34,1.56,0.64,1) both; }
  .stat-num  { animation: numPop 0.5s cubic-bezier(0.34,1.56,0.64,1) both; }
  .score-rev { animation: scoreReveal 0.55s cubic-bezier(0.16,1,0.3,1) both; }
  .stat-card {
    transition: border-color 0.2s, box-shadow 0.2s, transform 0.15s;
  }
  .stat-card:hover {
    transform: translateY(-2px);
  }
`

const TYPE_COLORS = {
  ssh_brute_force:'#FF2D55', port_scan:'#FFB800', malware:'#B36EFF',
  ddos:'#FF6B35', phishing:'#FFB800', ransomware:'#FF2D55',
  intrusion:'#FF2D55', anomalie:'#00E5FF', general:'#8B9DC3',
}

function typeColor(type) {
  return TYPE_COLORS[type] || '#8B9DC3'
}

function buildGraph(evolution) {
  const byHour = {}
  ;(evolution || []).forEach(row => {
    const h = new Date(row.heure).getHours()
    byHour[h] = { alertes: parseInt(row.count) || 0, critiques: parseInt(row.critiques) || 0 }
  })
  return Array.from({ length: 24 }, (_, i) => ({
    h: `${String(i).padStart(2, '0')}h`,
    alertes:   byHour[i]?.alertes   ?? 0,
    critiques: byHour[i]?.critiques ?? 0,
  }))
}

/* ── Stat Card ────────────────────────────────────────────────────── */
function StatCard({ label, val, sub, color, icon, delay = '0s', borderColor }) {
  const bc = borderColor || color
  return (
    <div className="anim-fade-up stat-card" style={{
      background: 'var(--bg-surface)',
      border: `1px solid var(--border-dim)`,
      borderRadius: 14,
      padding: '20px',
      position: 'relative', overflow: 'hidden',
      animationDelay: delay,
    }}
    onMouseEnter={e => {
      e.currentTarget.style.borderColor = `${bc}50`
      e.currentTarget.style.boxShadow = `0 0 24px ${bc}12, 0 6px 16px rgba(0,0,0,0.4)`
    }}
    onMouseLeave={e => {
      e.currentTarget.style.borderColor = 'var(--border-dim)'
      e.currentTarget.style.boxShadow = 'none'
    }}>
      {/* Gradient top bar */}
      <div style={{ position:'absolute', top:0, left:0, right:0, height:2, background:`linear-gradient(90deg, ${color}, ${color}00)`, borderRadius:'2px 2px 0 0' }}/>

      {/* Icon */}
      <div style={{ fontSize:18, color, opacity:0.45, marginBottom:12, fontFamily:'monospace', lineHeight:1 }}>{icon}</div>

      {/* Value */}
      <div className="stat-num" style={{
        fontFamily:'Fira Code', fontSize:34, fontWeight:900, color, lineHeight:1,
        animationDelay: delay,
        letterSpacing:'-0.01em',
      }}>{val}</div>

      <div style={{ fontSize:12, fontWeight:600, color:'var(--text-secondary)', marginTop:9 }}>{label}</div>
      {sub && <div style={{ fontSize:10, fontFamily:'Fira Code', color:'var(--text-muted)', marginTop:3, letterSpacing:'0.03em' }}>{sub}</div>}

      {/* Watermark bg number */}
      <div style={{
        position:'absolute', bottom:-12, right:6,
        fontSize:58, fontFamily:'Fira Code', fontWeight:900,
        color, opacity:0.04, lineHeight:1,
        userSelect:'none', pointerEvents:'none',
      }}>{val}</div>
    </div>
  )
}

/* ── Custom tooltip ────────────────────────────────────────────────── */
function ChartTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null
  return (
    <div style={{
      background:'var(--bg-raised)', border:'1px solid var(--border-mid)',
      borderRadius:10, padding:'10px 14px', fontSize:12,
      boxShadow:'0 8px 24px rgba(0,0,0,0.5)',
    }}>
      <div style={{ fontFamily:'Fira Code', fontSize:10, color:'var(--text-muted)', marginBottom:6, letterSpacing:'0.1em' }}>{label}</div>
      {payload.map((p, i) => (
        <div key={i} style={{ display:'flex', alignItems:'center', gap:8, marginTop:4 }}>
          <div style={{ width:8, height:8, borderRadius:'50%', background:p.color, flexShrink:0 }}/>
          <span style={{ color:'var(--text-secondary)' }}>{p.name}: </span>
          <span style={{ fontFamily:'Fira Code', fontWeight:700, color:p.color }}>{p.value}</span>
        </div>
      ))}
    </div>
  )
}

/* ── Dashboard ─────────────────────────────────────────────────────── */
export default function Dashboard() {
  const [data, setData]       = useState(null)
  const [loading, setLoading] = useState(true)
  const [graph, setGraph]     = useState([])
  const [now, setNow]         = useState(new Date())

  const load = useCallback(async () => {
    try {
      const [ov, st] = await Promise.all([
        api.get('/dashboard/overview'),
        api.get('/alertes/stats'),
      ])
      setData({ ...ov.data, stats: st.data })
      setGraph(buildGraph(ov.data?.evolution))
      setNow(new Date())
    } catch (e) { console.error('Dashboard load error:', e) }
    finally { setLoading(false) }
  }, [])

  useEffect(() => {
    load()
    const iv = setInterval(load, 30000)
    return () => clearInterval(iv)
  }, [load])

  // Rafraîchissement immédiat dès qu'un événement WS arrive
  useRealtimeSync(load, ['SYNC_COMPLETE', 'ALERTE_CRITIQUE'])

  /* ── Skeleton ── */
  if (loading) return (
    <div className="anim-fade-in" style={{ display:'flex', flexDirection:'column', gap:20 }}>
      <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between' }}>
        <div>
          <div className="skeleton skeleton-title" style={{ width:260, marginBottom:8 }}/>
          <div className="skeleton skeleton-text"  style={{ width:180 }}/>
        </div>
        <div className="skeleton" style={{ width:90, height:34, borderRadius:10 }}/>
      </div>
      <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(150px,1fr))', gap:14 }}>
        {[...Array(6)].map((_, i) => (
          <div key={i} className="skeleton" style={{ height:100, borderRadius:14 }}/>
        ))}
      </div>
      <div style={{ display:'grid', gridTemplateColumns:'1fr 220px', gap:20 }}>
        <div className="skeleton" style={{ height:240, borderRadius:14 }}/>
        <div className="skeleton" style={{ height:240, borderRadius:14 }}/>
      </div>
      <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:20 }}>
        <div className="skeleton" style={{ height:180, borderRadius:14 }}/>
        <div className="skeleton" style={{ height:180, borderRadius:14 }}/>
      </div>
    </div>
  )

  const alertes    = data?.alertes     || {}
  const agentsInfo = data?.agents      || {}
  const parType    = data?.stats?.parType?.slice(0, 8) || []
  const parSev     = data?.stats?.parSeverite || []
  const critiques  = parseInt(alertes.critiques) || 0
  const elevees    = parSev.find(s => s.severite === 'elevee')?.count || 0
  const score      = Math.max(0, Math.min(100, 100 - critiques * 2 - parseInt(elevees)))
  const scoreColor = score >= 80 ? 'var(--green)' : score >= 60 ? 'var(--amber)' : 'var(--red)'
  const scoreLabel = score >= 80 ? 'Satisfaisant' : score >= 60 ? 'Attention requise' : 'Critique — action urgente'

  const maxTypeCount = Math.max(...parType.map(t => parseInt(t.count) || 0), 1)

  return (
    <>
      <style>{DASH_STYLES}</style>
      <div className="anim-fade-up" style={{ display:'flex', flexDirection:'column', gap:20 }}>

        {/* ── Header ── */}
        <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', flexWrap:'wrap', gap:10 }}>
          <div>
            <div style={{ display:'flex', alignItems:'center', gap:10, marginBottom:4 }}>
              <h1 style={{ fontSize:22, fontWeight:900, color:'var(--text-primary)', letterSpacing:'0.01em' }}>
                Tableau de bord SOC
              </h1>
              <div style={{
                display:'flex', alignItems:'center', gap:6,
                padding:'3px 10px', borderRadius:6,
                background:'rgba(0,229,255,0.08)', border:'1px solid rgba(0,229,255,0.18)',
              }}>
                <span className="anim-blink" style={{ width:6, height:6, borderRadius:'50%', background:'var(--cyan)', display:'inline-block', flexShrink:0 }}/>
                <span style={{ fontSize:9, fontFamily:'Fira Code', color:'var(--cyan)', letterSpacing:'0.14em', fontWeight:700 }}>LIVE</span>
              </div>
            </div>
            <p style={{ fontSize:11, fontFamily:'Fira Code', color:'var(--text-muted)', letterSpacing:'0.04em' }}>
              Dernière mise à jour · {now.toLocaleTimeString('fr-FR')} · Rafraîchissement auto 30s
            </p>
          </div>
          <button onClick={load} className="btn btn-ghost" style={{ fontSize:12, padding:'8px 14px' }}>↻ Actualiser</button>
        </div>

        {/* ── Stat cards ── */}
        <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(155px, 1fr))', gap:14 }}>
          <StatCard label="Total alertes"    val={alertes.total         || 0} sub="toutes sévérités"   color="var(--cyan)"   icon="⬡" delay="0.05s"/>
          <StatCard label="Critiques"        val={critiques                 } sub="action requise"     color="var(--red)"    icon="◈" delay="0.10s"/>
          <StatCard label="Élevées"          val={parseInt(elevees)  || 0   } sub="à surveiller"       color="var(--amber)"  icon="⊗" delay="0.15s"/>
          <StatCard label="Dernières 24h"    val={alertes.dernieres_24h || 0} sub="nouvelles alertes"  color="var(--violet)" icon="⬢" delay="0.20s"/>
          <StatCard label="Faux positifs"    val={alertes.faux_positifs || 0} sub="filtrés par l'IA"   color="var(--green)"  icon="⊕" delay="0.25s"/>
          <StatCard label="Machines actives" val={agentsInfo.actifs     || 0} sub={`sur ${agentsInfo.total || '?'} agents`} color="var(--cyan)" icon="⊞" delay="0.30s"/>
        </div>

        {/* ── Chart + Score ── */}
        <div style={{ display:'grid', gridTemplateColumns:'1fr 220px', gap:20 }}>

          {/* Area chart */}
          <div className="anim-fade-up" style={{
            background:'var(--bg-surface)', border:'1px solid var(--border-dim)',
            borderRadius:14, padding:'20px',
            animationDelay:'0.2s',
          }}>
            <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:18 }}>
              <div>
                <div style={{ fontWeight:800, fontSize:14, color:'var(--text-primary)' }}>Activité des 24 dernières heures</div>
                <div style={{ fontSize:11, fontFamily:'Fira Code', color:'var(--text-muted)', marginTop:3 }}>
                  Alertes totales vs Critiques
                </div>
              </div>
              <div style={{ display:'flex', gap:14 }}>
                {[
                  { col:'var(--cyan)', label:'Alertes' },
                  { col:'var(--red)',  label:'Critiques' },
                ].map((l, i) => (
                  <div key={i} style={{ display:'flex', alignItems:'center', gap:6 }}>
                    <div style={{ width:20, height:2, background:l.col, borderRadius:2 }}/>
                    <span style={{ fontSize:10, fontFamily:'Fira Code', color:'var(--text-muted)', letterSpacing:'0.06em' }}>{l.label}</span>
                  </div>
                ))}
              </div>
            </div>

            <ResponsiveContainer width="100%" height={200}>
              <AreaChart data={graph} margin={{ top:5, right:8, left:-22, bottom:0 }}>
                <defs>
                  <linearGradient id="gradAlerte" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%"  stopColor="var(--cyan)" stopOpacity={0.18}/>
                    <stop offset="95%" stopColor="var(--cyan)" stopOpacity={0}/>
                  </linearGradient>
                  <linearGradient id="gradCrit" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%"  stopColor="#FF2D55" stopOpacity={0.2}/>
                    <stop offset="95%" stopColor="#FF2D55" stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.035)" vertical={false}/>
                <XAxis
                  dataKey="h"
                  tick={{ fontSize:9, fill:'var(--text-muted)', fontFamily:'Fira Code' }}
                  tickLine={false} axisLine={false}
                  interval={2}
                />
                <YAxis
                  tick={{ fontSize:9, fill:'var(--text-muted)', fontFamily:'Fira Code' }}
                  tickLine={false} axisLine={false}
                />
                <Tooltip content={<ChartTooltip/>}/>
                <Area
                  type="monotone" dataKey="alertes" name="Alertes"
                  stroke="var(--cyan)" strokeWidth={2}
                  fill="url(#gradAlerte)" dot={false}
                />
                <Area
                  type="monotone" dataKey="critiques" name="Critiques"
                  stroke="#FF2D55" strokeWidth={2}
                  fill="url(#gradCrit)" dot={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          {/* Score health */}
          <div className="anim-fade-up score-rev" style={{
            background:'var(--bg-surface)', border:'1px solid var(--border-dim)',
            borderRadius:14, padding:'22px 18px',
            display:'flex', flexDirection:'column', alignItems:'center',
            justifyContent:'center', gap:14,
            animationDelay:'0.25s',
            position:'relative', overflow:'hidden',
            borderTop:`2px solid ${scoreColor}`,
          }}>
            {/* Background score watermark */}
            <div style={{
              position:'absolute', bottom:-30, right:-10,
              fontSize:140, fontFamily:'Fira Code', fontWeight:900,
              color:scoreColor, opacity:0.035, lineHeight:1,
              userSelect:'none', pointerEvents:'none',
            }}>{score}</div>

            <div style={{ fontSize:10, fontFamily:'Fira Code', color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.14em', textAlign:'center' }}>
              Santé système
            </div>

            <ScoreRing score={score} size={110} strokeWidth={8}/>

            <div style={{ textAlign:'center' }}>
              <div style={{ fontSize:13, fontWeight:800, color:scoreColor, letterSpacing:'0.02em' }}>{scoreLabel}</div>
              <div style={{ fontSize:10, fontFamily:'Fira Code', color:'var(--text-muted)', marginTop:4 }}>Score IA global</div>
            </div>

            {/* Mini stats */}
            <div style={{ display:'flex', gap:8, width:'100%' }}>
              {[
                { label:'Crit.', val:critiques,          col:'var(--red)' },
                { label:'Élev.', val:parseInt(elevees)||0, col:'var(--amber)' },
                { label:'Rés.',  val:alertes.resolues||0, col:'var(--green)' },
              ].map((s, i) => (
                <div key={i} style={{
                  flex:1, textAlign:'center', padding:'6px 4px', borderRadius:8,
                  background:'var(--bg-raised)', border:'1px solid var(--border-dim)',
                }}>
                  <div style={{ fontFamily:'Fira Code', fontWeight:900, fontSize:14, color:s.col, lineHeight:1 }}>{s.val}</div>
                  <div style={{ fontSize:9, color:'var(--text-muted)', fontFamily:'Fira Code', marginTop:3 }}>{s.label}</div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* ── Bottom row ── */}
        <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:20 }}>

          {/* Threat type breakdown */}
          {parType.length > 0 && (
            <div className="anim-fade-up" style={{
              background:'var(--bg-surface)', border:'1px solid var(--border-dim)',
              borderRadius:14, padding:'20px',
              animationDelay:'0.3s',
            }}>
              <div style={{ fontWeight:800, fontSize:14, color:'var(--text-primary)', marginBottom:16 }}>
                Répartition par type de menace
              </div>
              <div style={{ display:'flex', flexDirection:'column', gap:10 }}>
                {parType.map((t, i) => {
                  const pct = Math.round((parseInt(t.count) / maxTypeCount) * 100)
                  const col = typeColor(t.type_menace)
                  return (
                    <div key={t.type_menace}>
                      <div style={{ display:'flex', justifyContent:'space-between', marginBottom:5 }}>
                        <span style={{ fontSize:12, color:'var(--text-secondary)', textTransform:'capitalize' }}>
                          {(t.type_menace || 'général').replace(/_/g, ' ')}
                        </span>
                        <span style={{ fontSize:12, fontFamily:'Fira Code', fontWeight:700, color:col }}>{t.count}</span>
                      </div>
                      <div style={{ height:5, background:'var(--bg-raised)', borderRadius:4, overflow:'hidden' }}>
                        <div
                          className="bar-fill"
                          style={{
                            '--bar-w': `${pct}%`,
                            height:'100%', background:col,
                            borderRadius:4, opacity:0.75,
                            animationDelay:`${0.35 + i*0.07}s`,
                          }}
                        />
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* Agents overview */}
          <div className="anim-fade-up" style={{
            background:'var(--bg-surface)', border:'1px solid var(--border-dim)',
            borderRadius:14, padding:'20px',
            animationDelay:'0.35s',
          }}>
            <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:16 }}>
              <div style={{ fontWeight:800, fontSize:14, color:'var(--text-primary)' }}>Infrastructure agents</div>
              <div style={{
                display:'flex', alignItems:'center', gap:5,
                padding:'3px 9px', borderRadius:6,
                background:'rgba(0,255,148,0.08)', border:'1px solid rgba(0,255,148,0.2)',
              }}>
                <span className="anim-blink" style={{ width:5, height:5, borderRadius:'50%', background:'var(--green)', display:'inline-block' }}/>
                <span style={{ fontSize:9, fontFamily:'Fira Code', color:'var(--green)', letterSpacing:'0.1em' }}>WAZUH</span>
              </div>
            </div>

            {/* Big total */}
            <div style={{ display:'flex', alignItems:'baseline', gap:6, marginBottom:18 }}>
              <span style={{ fontFamily:'Fira Code', fontSize:40, fontWeight:900, color:'var(--cyan)', lineHeight:1 }}>
                {agentsInfo.actifs || 0}
              </span>
              <span style={{ fontSize:14, color:'var(--text-muted)', fontFamily:'Fira Code' }}>
                / {agentsInfo.total || 0} actives
              </span>
            </div>

            {/* Status breakdown */}
            <div style={{ display:'flex', flexDirection:'column', gap:10 }}>
              {[
                { label:'Machines actives',    val:agentsInfo.actifs      || 0, col:'var(--green)',  bg:'rgba(0,255,148,0.07)',   border:'rgba(0,255,148,0.2)',   icon:'●' },
                { label:'En surveillance',     val:agentsInfo.surveillance|| 0, col:'var(--amber)',  bg:'rgba(255,184,0,0.07)',   border:'rgba(255,184,0,0.2)',   icon:'◉' },
                { label:'Isolées',             val:agentsInfo.isoles      || 0, col:'var(--red)',    bg:'rgba(255,45,85,0.07)',   border:'rgba(255,45,85,0.2)',   icon:'⊗' },
                { label:'Total inventoriées',  val:agentsInfo.total       || 0, col:'var(--text-secondary)', bg:'transparent', border:'var(--border-dim)', icon:'⬡' },
              ].map((row, i) => (
                <div key={i} style={{
                  display:'flex', alignItems:'center', justifyContent:'space-between',
                  padding:'10px 12px', borderRadius:9,
                  background:row.bg, border:`1px solid ${row.border}`,
                }}>
                  <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                    <span style={{ fontSize:12, color:row.col, fontFamily:'monospace' }}>{row.icon}</span>
                    <span style={{ fontSize:12, color:'var(--text-secondary)' }}>{row.label}</span>
                  </div>
                  <span style={{ fontFamily:'Fira Code', fontWeight:900, fontSize:16, color:row.col }}>{row.val}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

      </div>
    </>
  )
}
