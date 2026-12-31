import { useState, useEffect, useCallback } from 'react'
import { useNotif } from '../../context/NotifContext'
import { useAuth } from '../../context/AuthContext'
import api from '../../services/api'
import { useRealtimeSync } from '../../hooks/useRealtimeSync'

const INC_STYLES = `
  @keyframes caseIn {
    from { opacity:0; transform:translateY(12px); }
    to   { opacity:1; transform:translateY(0); }
  }
  @keyframes alertPulse {
    0%,100% { opacity:1; transform:scale(1); }
    50%     { opacity:0.6; transform:scale(0.85); }
  }
  @keyframes phaseBarGrow {
    from { width:0; }
    to   { width:var(--phase-w, 0%); }
  }
  @keyframes modalIn {
    from { opacity:0; transform:translateY(16px) scale(0.98); }
    to   { opacity:1; transform:translateY(0) scale(1); }
  }
  @keyframes commentIn {
    from { opacity:0; transform:translateX(-6px); }
    to   { opacity:1; transform:translateX(0); }
  }
  .inc-card { transition: transform 0.15s ease, box-shadow 0.18s ease; cursor:pointer; }
  .inc-card:hover { transform:translateY(-2px); }
  .phase-btn { transition: all 0.14s ease; }
  .phase-btn:hover { opacity:0.85; transform:translateY(-1px); }
`

const STATUTS = {
  ouvert:     { label:'Ouvert',      color:'#FF2D55', bg:'rgba(255,45,85,0.10)',  border:'rgba(255,45,85,0.28)'  },
  en_cours:   { label:'En cours',    color:'#FFB800', bg:'rgba(255,184,0,0.10)',  border:'rgba(255,184,0,0.28)'  },
  en_attente: { label:'En attente',  color:'#00E5FF', bg:'rgba(0,229,255,0.10)',  border:'rgba(0,229,255,0.28)'  },
  resolu:     { label:'Résolu',      color:'#00FF94', bg:'rgba(0,255,148,0.10)',  border:'rgba(0,255,148,0.28)'  },
  ferme:      { label:'Fermé',       color:'#3D5280', bg:'rgba(61,82,128,0.12)',  border:'rgba(61,82,128,0.25)'  },
}
const NIVEAUX = {
  critique: { color:'#FF2D55', label:'CRITIQUE', rank:0 },
  eleve:    { color:'#FFB800', label:'ÉLEVÉ',    rank:1 },
  moyen:    { color:'#00E5FF', label:'MOYEN',    rank:2 },
  faible:   { color:'#8B9DC3', label:'FAIBLE',   rank:3 },
}
const PHASES = [
  { key:'detection',     label:'Détection',   icon:'🔍', short:'DÉTECT.' },
  { key:'triage',        label:'Triage',      icon:'📋', short:'TRIAGE' },
  { key:'investigation', label:'Invest.',     icon:'🔬', short:'INVEST.' },
  { key:'confinement',   label:'Confinement', icon:'🔒', short:'CONFIN.' },
  { key:'eradication',   label:'Éradication', icon:'🧹', short:'ÉRAD.' },
  { key:'recuperation',  label:'Récupération',icon:'♻️', short:'RÉCUP.' },
  { key:'cloture',       label:'Clôture',     icon:'✅', short:'CLÔTURE' },
]

function PhaseTimeline({ phase, onSelect }) {
  const cur = PHASES.findIndex(p => p.key === phase)
  const pct = cur >= 0 ? ((cur + 1) / PHASES.length) * 100 : 0

  return (
    <div>
      {/* Labels row */}
      <div style={{ display:'flex', gap:0, marginBottom:10, overflowX:'auto', paddingBottom:2 }}>
        {PHASES.map((p, i) => {
          const done = i < cur; const active = i === cur
          return (
            <div key={p.key} style={{ display:'flex', alignItems:'center', flexShrink:0 }}>
              {onSelect ? (
                <button
                  className="phase-btn"
                  onClick={() => onSelect(p.key)}
                  style={{
                    display:'flex', flexDirection:'column', alignItems:'center', gap:5, padding:'6px 8px',
                    background: active ? 'rgba(0,229,255,0.1)' : 'transparent',
                    border: active ? '1px solid rgba(0,229,255,0.3)' : '1px solid transparent',
                    borderRadius:10, cursor:'pointer',
                  }}>
                  <div style={{
                    width:34, height:34, borderRadius:'50%',
                    background: done ? 'rgba(0,229,255,0.1)' : active ? 'rgba(0,229,255,0.2)' : 'transparent',
                    border:`2px solid ${i<=cur?'var(--cyan)':'var(--border-mid)'}`,
                    display:'flex', alignItems:'center', justifyContent:'center', fontSize:15,
                    boxShadow: active ? '0 0 12px rgba(0,229,255,0.3)' : 'none',
                  }}>{p.icon}</div>
                  <span style={{ fontSize:9, fontFamily:'Fira Code', color: i<=cur?'var(--cyan)':'var(--text-muted)', whiteSpace:'nowrap', fontWeight: active?700:400, letterSpacing:'0.04em' }}>{p.short}</span>
                </button>
              ) : (
                <div style={{ display:'flex', flexDirection:'column', alignItems:'center', gap:4 }}>
                  <div style={{ width:26, height:26, borderRadius:'50%', border:`2px solid ${i<=cur?'var(--cyan)':'var(--border-mid)'}`, background: active?'rgba(0,229,255,0.2)':done?'rgba(0,229,255,0.08)':'transparent', display:'flex', alignItems:'center', justifyContent:'center', fontSize:12 }}>{p.icon}</div>
                  <span style={{ fontSize:8, color:i<=cur?'var(--cyan)':'var(--text-muted)', fontFamily:'Fira Code', whiteSpace:'nowrap' }}>{p.short}</span>
                </div>
              )}
              {i < PHASES.length-1 && (
                <div style={{ width: onSelect ? 12 : 10, height:2, background: i<cur?'var(--cyan)':'var(--border-dim)', marginBottom: onSelect ? 12 : 14, flexShrink:0 }}/>
              )}
            </div>
          )
        })}
      </div>
      {/* Progress bar */}
      <div style={{ height:3, borderRadius:3, background:'var(--bg-hover)', overflow:'hidden' }}>
        <div style={{
          height:'100%', borderRadius:3,
          background:'linear-gradient(90deg, rgba(0,229,255,0.6), var(--cyan))',
          '--phase-w':`${pct}%`,
          animation:'phaseBarGrow 0.8s cubic-bezier(0.4,0,0.2,1) 0.2s both',
        }}/>
      </div>
    </div>
  )
}

/* ─────────────────────────────────────────────────────────────────────────────
   MODAL INCIDENT
───────────────────────────────────────────────────────────────────────────── */
function IncidentModal({ incident, onClose, onUpdate }) {
  const [statut, setStatut]         = useState(incident.statut || 'ouvert')
  const [phase, setPhase]           = useState(incident.phase || 'detection')
  const [assignee, setAssignee]     = useState(incident.assigne_texte || incident.assignee_display || '')
  const [commentaire, setCommentaire] = useState('')
  const [commentaires, setCommentaires] = useState(incident.commentaires || [])
  const [saving, setSaving]         = useState(false)
  const { ajouter } = useNotif()
  const { user } = useAuth()
  const niv = NIVEAUX[incident.niveau_risque] || NIVEAUX.moyen
  const st  = STATUTS[statut] || STATUTS.ouvert

  const sauvegarder = async () => {
    setSaving(true)
    try {
      const auteur = user ? `${user.prenom||''} ${user.nom||''}`.trim() || user.email : 'Analyste'
      const com = commentaire.trim() ? [...commentaires, { texte:commentaire, date:new Date().toISOString(), auteur }] : commentaires
      await api.put(`/incidents/${incident.id}`, { statut, phase, assignee, commentaires:com })
      setCommentaires(com); setCommentaire('')
      ajouter({ type:'faible', titre:'Incident mis à jour', icon:'✅' })
      onUpdate()
    } catch (e) { ajouter({ type:'critique', titre:'Erreur', message:e.response?.data?.erreur||e.message }) }
    finally { setSaving(false) }
  }

  return (
    <div
      onClick={e => e.target === e.currentTarget && onClose()}
      style={{
        position:'fixed', inset:0, background:'rgba(3,5,8,0.88)', zIndex:1000,
        display:'flex', alignItems:'center', justifyContent:'center', padding:20,
        animation:'backdropFadeIn 0.2s ease',
      }}
    >
      <div style={{
        background:'var(--bg-surface)',
        border:`1px solid ${niv.color}25`,
        borderRadius:16, width:'100%', maxWidth:780, maxHeight:'92vh',
        overflow:'hidden', display:'flex', flexDirection:'column',
        boxShadow:`0 0 50px ${niv.color}08, 0 32px 80px rgba(0,0,0,0.9)`,
        animation:'modalIn 0.25s cubic-bezier(0.16,1,0.3,1) both',
      }}>
        {/* Top severity bar */}
        <div style={{ height:3, background:`linear-gradient(90deg, ${niv.color}, ${niv.color}44)` }}/>

        {/* Header */}
        <div style={{
          padding:'18px 24px',
          borderBottom:'1px solid var(--border-dim)',
          background:`linear-gradient(180deg, ${niv.color}08, transparent)`,
        }}>
          <div style={{ display:'flex', alignItems:'flex-start', justifyContent:'space-between', gap:12 }}>
            <div style={{ flex:1, minWidth:0 }}>
              <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:7, flexWrap:'wrap' }}>
                <span style={{ fontFamily:'Fira Code', fontSize:11, color:'var(--text-muted)', fontWeight:600, letterSpacing:'0.06em' }}>
                  INC-{String(incident.id).padStart(4,'0')}
                </span>
                <span style={{
                  padding:'2px 9px', borderRadius:6, fontSize:10, fontWeight:700, fontFamily:'Fira Code', letterSpacing:'0.06em',
                  background:`${niv.color}14`, color:niv.color, border:`1px solid ${niv.color}30`,
                }}>{niv.label}</span>
                <span style={{
                  padding:'2px 9px', borderRadius:6, fontSize:10, fontWeight:700, fontFamily:'Fira Code',
                  background:st.bg, color:st.color, border:`1px solid ${st.border}`,
                }}>{st.label}</span>
              </div>
              <h2 style={{ fontWeight:800, fontSize:18, color:'var(--text-primary)', lineHeight:1.3 }}>{incident.titre}</h2>
            </div>
            <button
              onClick={onClose}
              style={{
                width:30, height:30, borderRadius:8, flexShrink:0,
                background:'rgba(255,255,255,0.05)', border:'1px solid rgba(255,255,255,0.08)',
                cursor:'pointer', color:'var(--text-muted)', fontSize:14,
                display:'flex', alignItems:'center', justifyContent:'center', transition:'all 0.15s',
              }}
              onMouseEnter={e => { e.currentTarget.style.background='rgba(255,255,255,0.1)'; e.currentTarget.style.color='var(--text-primary)' }}
              onMouseLeave={e => { e.currentTarget.style.background='rgba(255,255,255,0.05)'; e.currentTarget.style.color='var(--text-muted)' }}
            >✕</button>
          </div>
        </div>

        <div style={{ flex:1, overflowY:'auto', padding:'20px 24px', display:'flex', flexDirection:'column', gap:18 }}>

          {/* Phase timeline */}
          <div style={{ padding:'14px 16px', borderRadius:12, background:'var(--bg-raised)', border:'1px solid var(--border-dim)' }}>
            <div style={{ fontFamily:'Fira Code', fontSize:9, color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.12em', marginBottom:12 }}>
              Phase de réponse — {PHASES.find(p=>p.key===phase)?.label || 'Détection'}
            </div>
            <PhaseTimeline phase={phase} onSelect={setPhase}/>
          </div>

          {/* Statut + Assigné */}
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:14 }}>
            <div>
              <label style={{ display:'block', fontFamily:'Fira Code', fontSize:9, fontWeight:700, color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.1em', marginBottom:7 }}>Statut</label>
              <select value={statut} onChange={e => setStatut(e.target.value)} className="input-field" style={{ width:'100%', padding:'10px 12px', fontSize:13, cursor:'pointer' }}>
                {Object.entries(STATUTS).map(([k,v]) => <option key={k} value={k}>{v.label}</option>)}
              </select>
            </div>
            <div>
              <label style={{ display:'block', fontFamily:'Fira Code', fontSize:9, fontWeight:700, color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.1em', marginBottom:7 }}>Assigné à</label>
              <input value={assignee} onChange={e => setAssignee(e.target.value)} className="input-field" placeholder="Analyste SOC…" style={{ width:'100%', padding:'10px 12px', fontSize:13 }}/>
            </div>
          </div>

          {/* Description */}
          <div style={{ padding:'13px 16px', borderRadius:12, background:'var(--bg-raised)', border:'1px solid var(--border-dim)', fontSize:13, color:'var(--text-secondary)', lineHeight:1.7, whiteSpace:'pre-wrap' }}>
            {incident.description}
          </div>

          {/* Commentaires */}
          <div>
            <div style={{ fontFamily:'Fira Code', fontSize:9, color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.12em', marginBottom:12 }}>
              Journal d'opérations ({commentaires.length})
            </div>
            {commentaires.length === 0 && (
              <div style={{ padding:'18px', textAlign:'center', color:'var(--text-muted)', fontSize:12, fontStyle:'italic' }}>
                Aucune note pour cet incident
              </div>
            )}
            <div style={{ display:'flex', flexDirection:'column', gap:9 }}>
              {commentaires.map((c, i) => (
                <div key={i} style={{ display:'flex', gap:11, animation:`commentIn 0.25s ease both`, animationDelay:`${i*0.04}s` }}>
                  <div style={{
                    width:32, height:32, borderRadius:9, flexShrink:0,
                    background:'rgba(179,110,255,0.1)', border:'1px solid rgba(179,110,255,0.25)',
                    display:'flex', alignItems:'center', justifyContent:'center',
                    fontSize:12, fontWeight:800, color:'var(--violet)', fontFamily:'Fira Code',
                  }}>
                    {c.auteur?.[0]?.toUpperCase() || 'A'}
                  </div>
                  <div style={{ flex:1, padding:'10px 13px', borderRadius:10, background:'var(--bg-raised)', border:'1px solid var(--border-dim)' }}>
                    <div style={{ display:'flex', justifyContent:'space-between', marginBottom:5, flexWrap:'wrap', gap:4 }}>
                      <span style={{ fontSize:12, fontWeight:700, color:'var(--text-primary)' }}>{c.auteur || 'Analyste'}</span>
                      <span style={{ fontSize:10, color:'var(--text-muted)', fontFamily:'Fira Code' }}>
                        {c.date ? new Date(c.date).toLocaleString('fr-FR') : ''}
                      </span>
                    </div>
                    <p style={{ fontSize:12, color:'var(--text-secondary)', lineHeight:1.55, margin:0 }}>{c.texte}</p>
                  </div>
                </div>
              ))}
            </div>
            <textarea
              value={commentaire} onChange={e => setCommentaire(e.target.value)}
              placeholder="Ajouter une note, une action effectuée, une observation…"
              className="input-field" rows={3}
              style={{ width:'100%', padding:'10px 12px', fontSize:13, resize:'vertical', marginTop:10, boxSizing:'border-box' }}
            />
          </div>
        </div>

        {/* Footer */}
        <div style={{ padding:'14px 24px', borderTop:'1px solid var(--border-dim)', display:'flex', justifyContent:'space-between', alignItems:'center', background:'var(--bg-raised)' }}>
          <div style={{ fontFamily:'Fira Code', fontSize:10, color:'var(--text-muted)', letterSpacing:'0.04em' }}>
            Ouvert le {incident.created_at ? new Date(incident.created_at).toLocaleDateString('fr-FR', { day:'2-digit', month:'long', year:'numeric' }) : '—'}
          </div>
          <div style={{ display:'flex', gap:9 }}>
            <button onClick={onClose} className="btn btn-ghost" style={{ fontSize:12, padding:'8px 14px' }}>Annuler</button>
            <button onClick={sauvegarder} disabled={saving}
              style={{
                padding:'8px 18px', borderRadius:10, fontSize:13, fontFamily:'Outfit', fontWeight:800,
                border:'none', cursor:saving?'not-allowed':'pointer', display:'flex', alignItems:'center', gap:7,
                background:saving?'rgba(0,229,255,0.2)':'var(--cyan)', color:'var(--bg-void)', opacity:saving?0.65:1,
                boxShadow:saving?'none':'0 0 18px rgba(0,229,255,0.28)', transition:'all 0.18s',
              }}>
              {saving
                ? <><span className="anim-spin" style={{ display:'inline-block',width:12,height:12,borderRadius:'50%',border:'2px solid rgba(0,0,0,0.2)',borderTopColor:'var(--bg-void)',flexShrink:0 }}/> Sauvegarde…</>
                : '💾 Sauvegarder'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

/* ─────────────────────────────────────────────────────────────────────────────
   PAGE PRINCIPALE
───────────────────────────────────────────────────────────────────────────── */
export default function Incidents() {
  const [incidents, setIncidents]   = useState([])
  const [loading, setLoading]       = useState(true)
  const [sel, setSel]               = useState(null)
  const [creation, setCreation]     = useState(false)
  const [filtreStatut, setFiltreStatut] = useState('tous')
  const [filtreNiveau, setFiltreNiveau] = useState('tous')
  const [search, setSearch]         = useState('')
  const [nouvTitre, setNouvTitre]   = useState('')
  const [nouvDesc, setNouvDesc]     = useState('')
  const [nouvNiveau, setNouvNiveau] = useState('moyen')
  const [creating, setCreating]     = useState(false)
  const { ajouter } = useNotif()

  const load = useCallback(async () => {
    try { const r = await api.get('/incidents'); setIncidents(r.data) }
    catch {} finally { setLoading(false) }
  }, [])

  useEffect(() => {
    load()
    const iv = setInterval(load, 30000)
    return () => clearInterval(iv)
  }, [load])
  useRealtimeSync(load, ['SYNC_COMPLETE'])

  const creer = async () => {
    if (!nouvTitre.trim()) return
    setCreating(true)
    try {
      await api.post('/incidents', { titre:nouvTitre, description:nouvDesc, niveau_risque:nouvNiveau })
      ajouter({ type:'faible', titre:'Incident créé', message:nouvTitre, icon:'⚠️' })
      setCreation(false); setNouvTitre(''); setNouvDesc(''); setNouvNiveau('moyen'); load()
    } catch (e) { ajouter({ type:'critique', titre:'Erreur création', message:e.response?.data?.erreur||e.message }) }
    finally { setCreating(false) }
  }

  const filtered = incidents.filter(inc => {
    if (filtreStatut !== 'tous' && inc.statut !== filtreStatut) return false
    if (filtreNiveau !== 'tous' && inc.niveau_risque !== filtreNiveau) return false
    if (search && !(inc.titre||'').toLowerCase().includes(search.toLowerCase()) && !(inc.description||'').toLowerCase().includes(search.toLowerCase())) return false
    return true
  })

  const stats = {
    ouverts:  incidents.filter(i=>i.statut==='ouvert').length,
    en_cours: incidents.filter(i=>i.statut==='en_cours').length,
    resolus:  incidents.filter(i=>i.statut==='resolu').length,
    critiques:incidents.filter(i=>i.niveau_risque==='critique').length,
  }

  /* ── Skeleton ── */
  if (loading) return (
    <div className="anim-fade-in" style={{ display:'flex', flexDirection:'column', gap:16 }}>
      <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit,minmax(130px,1fr))', gap:8 }}>
        {[...Array(4)].map((_,i) => <div key={i} className="skeleton" style={{ height:70, borderRadius:12 }}/>)}
      </div>
      <div style={{ display:'flex', gap:8 }}>
        {[...Array(4)].map((_,i) => <div key={i} className="skeleton" style={{ flex:i===0?1:undefined, width:i===0?undefined:120, height:38, borderRadius:9 }}/>)}
      </div>
      <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill,minmax(340px,1fr))', gap:14 }}>
        {[...Array(4)].map((_,i) => <div key={i} className="skeleton" style={{ height:200, borderRadius:14 }}/>)}
      </div>
    </div>
  )

  return (
    <>
      <style>{INC_STYLES}</style>

      <div className="anim-fade-up" style={{ display:'flex', flexDirection:'column', gap:16 }}>

        {/* ── Header ── */}
        <div style={{ display:'flex', alignItems:'flex-start', justifyContent:'space-between', flexWrap:'wrap', gap:10 }}>
          <div>
            <div style={{ display:'flex', alignItems:'center', gap:10, marginBottom:5 }}>
              <h1 style={{ fontWeight:900, fontSize:22, color:'var(--text-primary)' }}>Gestion des incidents</h1>
              {stats.ouverts > 0 && (
                <div style={{
                  padding:'2px 9px', borderRadius:6, fontSize:11, fontWeight:800, fontFamily:'Fira Code',
                  background:'rgba(255,45,85,0.12)', color:'var(--red)', border:'1px solid rgba(255,45,85,0.3)',
                }}>
                  {stats.ouverts} OUVERTS
                </div>
              )}
            </div>
            <p style={{ fontFamily:'Fira Code', fontSize:10, color:'var(--text-muted)', letterSpacing:'0.04em' }}>
              {incidents.length} incidents · {stats.resolus} résolus · Wazuh SOC
            </p>
          </div>
          <button onClick={() => setCreation(true)} className="btn btn-primary" style={{ padding:'9px 16px', fontSize:13, fontWeight:700 }}>
            + Créer un incident
          </button>
        </div>

        {/* ── Stats ── */}
        <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(130px, 1fr))', gap:8 }}>
          {[
            { label:'Ouverts',      val:stats.ouverts,  color:'#FF2D55', bg:'rgba(255,45,85,0.08)',  border:'rgba(255,45,85,0.2)',  icon:'◉', pulse:stats.ouverts>0 },
            { label:'En cours',     val:stats.en_cours, color:'#FFB800', bg:'rgba(255,184,0,0.08)',  border:'rgba(255,184,0,0.2)',  icon:'◎', pulse:false },
            { label:'Résolus',      val:stats.resolus,  color:'#00FF94', bg:'rgba(0,255,148,0.08)',  border:'rgba(0,255,148,0.2)',  icon:'●', pulse:false },
            { label:'Critiques',    val:stats.critiques,color:'#FF2D55', bg:'rgba(255,45,85,0.05)',  border:'rgba(255,45,85,0.12)', icon:'⚡', pulse:stats.critiques>0 },
          ].map(s => (
            <div key={s.label} style={{
              padding:'12px 14px', borderRadius:12,
              background: s.val > 0 ? s.bg : 'var(--bg-surface)',
              border:`1px solid ${s.val > 0 ? s.border : 'var(--border-dim)'}`,
              display:'flex', alignItems:'center', gap:12,
            }}>
              <div style={{
                width:34, height:34, borderRadius:10, flexShrink:0,
                background: s.val > 0 ? s.bg : 'var(--bg-raised)',
                border:`1px solid ${s.val > 0 ? s.border : 'var(--border-dim)'}`,
                display:'flex', alignItems:'center', justifyContent:'center',
                fontSize:14, color: s.val > 0 ? s.color : 'var(--text-muted)',
                animation: s.pulse && s.val > 0 ? 'alertPulse 2s ease infinite' : 'none',
              }}>{s.icon}</div>
              <div>
                <div style={{ fontFamily:'Fira Code', fontWeight:900, fontSize:22, color:s.val>0?s.color:'var(--text-muted)', lineHeight:1 }}>{s.val}</div>
                <div style={{ fontSize:10, color:'var(--text-muted)', marginTop:3, textTransform:'uppercase', letterSpacing:'0.06em' }}>{s.label}</div>
              </div>
            </div>
          ))}
        </div>

        {/* ── Filters ── */}
        <div style={{ display:'flex', gap:8, alignItems:'center', flexWrap:'wrap' }}>
          <div style={{ position:'relative', flex:1, minWidth:200 }}>
            <span style={{ position:'absolute', left:11, top:'50%', transform:'translateY(-50%)', color:'var(--text-muted)', fontSize:14, pointerEvents:'none' }}>🔍</span>
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Rechercher un incident…" className="input-field" style={{ width:'100%', padding:'9px 12px 9px 34px', fontSize:13 }}/>
          </div>
          <select value={filtreStatut} onChange={e => setFiltreStatut(e.target.value)} className="input-field" style={{ padding:'9px 12px', fontSize:12, cursor:'pointer' }}>
            <option value="tous">Tous les statuts</option>
            {Object.entries(STATUTS).map(([k,v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
          <select value={filtreNiveau} onChange={e => setFiltreNiveau(e.target.value)} className="input-field" style={{ padding:'9px 12px', fontSize:12, cursor:'pointer' }}>
            <option value="tous">Tous les niveaux</option>
            {Object.entries(NIVEAUX).map(([k,v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
        </div>

        {/* ── Incident cards ── */}
        <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill, minmax(340px, 1fr))', gap:14 }}>
          {filtered.map((inc, i) => {
            const niv   = NIVEAUX[inc.niveau_risque] || NIVEAUX.moyen
            const st    = STATUTS[inc.statut] || STATUTS.ouvert
            const phase = PHASES.find(p => p.key === inc.phase)
            const phaseIdx = PHASES.findIndex(p => p.key === inc.phase)
            const phasePct = phaseIdx >= 0 ? ((phaseIdx + 1) / PHASES.length) * 100 : 0
            const isActive = inc.statut === 'ouvert' || inc.statut === 'en_cours'

            return (
              <div
                key={inc.id}
                className="inc-card"
                onClick={() => setSel(inc)}
                style={{
                  borderRadius:14, background:'var(--bg-surface)',
                  border:`1px solid ${isActive ? niv.color+'25' : 'var(--border-dim)'}`,
                  overflow:'hidden',
                  boxShadow: isActive ? `0 0 24px ${niv.color}06` : 'none',
                  animation:`caseIn 0.4s ease both`,
                  animationDelay:`${i * 0.06}s`,
                }}
              >
                {/* Severity top bar */}
                <div style={{ height:2, background:`linear-gradient(90deg, ${niv.color}, ${niv.color}44)` }}/>

                <div style={{ padding:'13px 16px 11px' }}>
                  {/* ID row */}
                  <div style={{ display:'flex', alignItems:'center', gap:7, marginBottom:8 }}>
                    <span style={{ fontFamily:'Fira Code', fontSize:10, color:'var(--text-muted)', fontWeight:600, letterSpacing:'0.06em' }}>
                      INC-{String(inc.id).padStart(4,'0')}
                    </span>
                    {isActive && (
                      <div style={{
                        width:6, height:6, borderRadius:'50%', background:niv.color,
                        animation:'alertPulse 2s ease infinite',
                        boxShadow:`0 0 6px ${niv.color}`,
                      }}/>
                    )}
                    <span style={{ flex:1 }}/>
                    <span style={{
                      padding:'2px 8px', borderRadius:6, fontSize:9, fontWeight:700, fontFamily:'Fira Code', letterSpacing:'0.06em',
                      background:`${niv.color}12`, color:niv.color, border:`1px solid ${niv.color}30`,
                    }}>{niv.label}</span>
                    <span style={{
                      padding:'2px 8px', borderRadius:6, fontSize:9, fontWeight:700, fontFamily:'Fira Code',
                      background:st.bg, color:st.color, border:`1px solid ${st.border||st.bg}`,
                    }}>{st.label}</span>
                  </div>

                  {/* Title */}
                  <h3 style={{ fontWeight:700, fontSize:14, color:'var(--text-primary)', lineHeight:1.4, marginBottom:7 }}>{inc.titre}</h3>

                  {/* Description */}
                  <p style={{
                    fontSize:12, color:'var(--text-muted)', lineHeight:1.5,
                    display:'-webkit-box', WebkitLineClamp:2, WebkitBoxOrient:'vertical', overflow:'hidden',
                    marginBottom:10,
                  }}>{inc.description}</p>

                  {/* Phase mini progress */}
                  <div style={{ marginBottom:8 }}>
                    <div style={{ height:2, borderRadius:2, background:'var(--bg-hover)', overflow:'hidden' }}>
                      <div style={{ height:'100%', borderRadius:2, background:`${niv.color}80`, width:`${phasePct}%`, transition:'width 0.4s ease' }}/>
                    </div>
                  </div>
                </div>

                {/* Footer */}
                <div style={{ padding:'8px 14px', borderTop:'1px solid var(--border-dim)', background:'var(--bg-raised)', display:'flex', alignItems:'center', justifyContent:'space-between', gap:8 }}>
                  <div style={{ display:'flex', alignItems:'center', gap:7, minWidth:0 }}>
                    {phase && (
                      <span style={{
                        display:'flex', alignItems:'center', gap:4, fontSize:10,
                        color:'var(--cyan)', fontFamily:'Fira Code', fontWeight:600,
                        background:'rgba(0,229,255,0.08)', padding:'2px 8px', borderRadius:5,
                        border:'1px solid rgba(0,229,255,0.18)', whiteSpace:'nowrap',
                      }}>
                        {phase.icon} {phase.label}
                      </span>
                    )}
                    {inc.assigne_texte && inc.assigne_texte !== 'Non assigne' && (
                      <span style={{ fontSize:10, color:'var(--text-muted)', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>
                        · {inc.assigne_texte.replace('Analyste SOC — ', '')}
                      </span>
                    )}
                  </div>
                  <div style={{ fontFamily:'Fira Code', fontSize:9, color:'var(--text-muted)', flexShrink:0, letterSpacing:'0.04em' }}>
                    {inc.created_at ? new Date(inc.created_at).toLocaleDateString('fr-FR') : ''}
                  </div>
                </div>
              </div>
            )
          })}
        </div>

        {filtered.length === 0 && !loading && (
          <div style={{ textAlign:'center', padding:'70px 0' }}>
            <div style={{ fontSize:52, marginBottom:14 }}>🛡️</div>
            <div style={{ fontSize:16, fontWeight:700, color:'var(--text-primary)', marginBottom:6 }}>Aucun incident</div>
            <div style={{ fontSize:13, color:'var(--text-muted)' }}>Aucun incident ne correspond aux filtres actuels</div>
          </div>
        )}
      </div>

      {/* ── Modal création ── */}
      {creation && (
        <div
          onClick={e => e.target === e.currentTarget && setCreation(false)}
          style={{ position:'fixed', inset:0, background:'rgba(3,5,8,0.87)', zIndex:1000, display:'flex', alignItems:'center', justifyContent:'center', padding:20, animation:'backdropFadeIn 0.2s ease' }}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              background:'var(--bg-surface)', border:'1px solid var(--border-mid)', borderRadius:16,
              width:'100%', maxWidth:520, padding:24,
              animation:'modalScaleIn 0.22s cubic-bezier(0.16,1,0.3,1)',
              boxShadow:'0 32px 80px rgba(0,0,0,0.9)',
            }}
          >
            <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:20 }}>
              <div>
                <h2 style={{ fontWeight:800, fontSize:17, color:'var(--text-primary)', marginBottom:3 }}>Créer un incident</h2>
                <p style={{ fontFamily:'Fira Code', fontSize:10, color:'var(--text-muted)', letterSpacing:'0.06em' }}>NOUVEAU DOSSIER · SOC</p>
              </div>
              <button onClick={() => setCreation(false)} style={{ width:28, height:28, borderRadius:8, background:'rgba(255,255,255,0.05)', border:'1px solid rgba(255,255,255,0.08)', cursor:'pointer', color:'var(--text-muted)', fontSize:13, display:'flex', alignItems:'center', justifyContent:'center' }}>✕</button>
            </div>

            <div style={{ display:'flex', flexDirection:'column', gap:13 }}>
              <div>
                <label style={{ display:'block', fontFamily:'Fira Code', fontSize:9, fontWeight:700, color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.1em', marginBottom:7 }}>Titre *</label>
                <input value={nouvTitre} onChange={e => setNouvTitre(e.target.value)} placeholder="Décrivez l'incident brièvement…" className="input-field" style={{ width:'100%', padding:'11px 14px', fontSize:14, boxSizing:'border-box' }}
                  onKeyDown={e => e.key === 'Enter' && nouvTitre.trim() && creer()}/>
              </div>
              <div>
                <label style={{ display:'block', fontFamily:'Fira Code', fontSize:9, fontWeight:700, color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.1em', marginBottom:7 }}>Description</label>
                <textarea value={nouvDesc} onChange={e => setNouvDesc(e.target.value)} placeholder="Décrivez l'incident en détail…" rows={4} className="input-field" style={{ width:'100%', padding:'11px 14px', fontSize:13, resize:'vertical', boxSizing:'border-box' }}/>
              </div>

              {/* Niveau buttons */}
              <div>
                <label style={{ display:'block', fontFamily:'Fira Code', fontSize:9, fontWeight:700, color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.1em', marginBottom:8 }}>Niveau de risque</label>
                <div style={{ display:'flex', gap:7 }}>
                  {Object.entries(NIVEAUX).map(([k,v]) => (
                    <button key={k} onClick={() => setNouvNiveau(k)}
                      style={{
                        flex:1, padding:'8px 6px', borderRadius:9, cursor:'pointer', fontSize:10,
                        fontFamily:'Fira Code', fontWeight:700, border:'none', letterSpacing:'0.05em',
                        background: nouvNiveau === k ? `${v.color}15` : 'var(--bg-raised)',
                        color: nouvNiveau === k ? v.color : 'var(--text-muted)',
                        border:`1px solid ${nouvNiveau === k ? `${v.color}35` : 'var(--border-dim)'}`,
                        transition:'all 0.15s',
                      }}>
                      {v.label}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ display:'flex', gap:9, justifyContent:'flex-end', marginTop:4 }}>
                <button onClick={() => setCreation(false)} className="btn btn-ghost" style={{ fontSize:12 }}>Annuler</button>
                <button onClick={creer} disabled={creating || !nouvTitre.trim()}
                  style={{
                    padding:'9px 18px', borderRadius:10, fontSize:13, fontFamily:'Outfit', fontWeight:800,
                    border:'none', cursor: creating||!nouvTitre.trim()?'not-allowed':'pointer',
                    background: nouvTitre.trim() && !creating ? 'var(--cyan)' : 'rgba(0,229,255,0.15)',
                    color: nouvTitre.trim() && !creating ? 'var(--bg-void)' : 'var(--cyan)',
                    opacity: creating ? 0.6 : 1, display:'flex', alignItems:'center', gap:7,
                    boxShadow: nouvTitre.trim()&&!creating ? '0 0 18px rgba(0,229,255,0.28)' : 'none', transition:'all 0.18s',
                  }}>
                  {creating ? <><span className="anim-spin" style={{ display:'inline-block',width:12,height:12,borderRadius:'50%',border:'2px solid rgba(0,0,0,0.2)',borderTopColor:'var(--bg-void)',flexShrink:0 }}/> Création…</> : '+ Créer l\'incident'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {sel && <IncidentModal incident={sel} onClose={() => setSel(null)} onUpdate={load}/>}
    </>
  )
}
