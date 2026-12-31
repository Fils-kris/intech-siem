import { useState, useEffect, useCallback } from 'react'
import { useNotif } from '../../context/NotifContext'
import { useAuth } from '../../context/AuthContext'
import api from '../../services/api'
import ScoreRing from '../../components/UI/ScoreRing'
import LevelBadge from '../../components/UI/LevelBadge'
import { useRealtimeSync } from '../../hooks/useRealtimeSync'

const MENACES_STYLES = `
  @keyframes panelSlide {
    from { opacity:0; transform:translateX(16px); }
    to   { opacity:1; transform:translateX(0); }
  }
  @keyframes rowIn {
    from { opacity:0; transform:translateX(-8px); }
    to   { opacity:1; transform:translateX(0); }
  }
  @keyframes stepDone {
    0%   { transform:scale(0); opacity:0; }
    60%  { transform:scale(1.2); }
    100% { transform:scale(1); opacity:1; }
  }
  @keyframes arPulse {
    0%,100% { box-shadow:0 0 0 0 rgba(0,229,255,0.5); }
    50%      { box-shadow:0 0 0 5px rgba(0,229,255,0); }
  }
  .threat-row {
    transition: background 0.12s ease, border-color 0.12s ease;
  }
  .threat-row:hover { background: var(--bg-hover) !important; }
  .panel-anim { animation: panelSlide 0.25s cubic-bezier(0.16,1,0.3,1) both; }
  .step-dot   { animation: stepDone 0.3s cubic-bezier(0.34,1.56,0.64,1) both; }
  .ar-live    { animation: arPulse 1.5s ease infinite; }
`

function tempsRelatif(ts) {
  if (!ts) return '—'
  const diff = Date.now() - new Date(ts).getTime()
  if (diff < 60000)     return 'à l\'instant'
  if (diff < 3600000)   return `${Math.floor(diff/60000)} min`
  if (diff < 86400000)  return `${Math.floor(diff/3600000)}h`
  if (diff < 604800000) return `${Math.floor(diff/86400000)} j`
  return new Date(ts).toLocaleDateString('fr-FR', { day:'2-digit', month:'2-digit', year:'2-digit' })
}

const TYPES = {
  brute_force:          { icon:'🔑', label:'Brute Force',          color:'#FFB800' },
  rootkit:              { icon:'🦠', label:'Rootkit',              color:'#FF2D55' },
  malware:              { icon:'☣️',  label:'Malware',              color:'#FF2D55' },
  intrusion:            { icon:'🚨', label:'Intrusion',            color:'#FF2D55' },
  privilege_escalation: { icon:'⬆️', label:'Escalade privilèges',  color:'#FFB800' },
  integrity_violation:  { icon:'🔓', label:'Intégrité compromise', color:'#FFB800' },
  port_scan:            { icon:'🔍', label:'Scan de ports',        color:'#FFB800' },
  ddos:                 { icon:'💥', label:'DDoS / Flood',         color:'#FF2D55' },
  attaque_web:          { icon:'🌐', label:'Attaque Web',          color:'#FFB800' },
  firewall_block:       { icon:'🛡️', label:'Blocage pare-feu',     color:'#00E5FF' },
  suppression_fichier:  { icon:'🗑️', label:'Fichier supprimé',     color:'#8B9DC3' },
  connexion_reussie:    { icon:'✅', label:'Connexion réussie',    color:'#00FF94' },
  general:              { icon:'📋', label:'Général',              color:'#8B9DC3' },
}
const STATUTS   = ['tous','nouvelle','en_cours','resolue','ignoree']
const SEVERITES = ['tous','critique','elevee','moyenne','faible']

const ETAPES = {
  brute_force: ['🔍 Analyse IA en cours…','🔒 Blocage IP via Wazuh…','🔎 Scan d\'intégrité lancé…','✅ Résolution complète'],
  rootkit:     ['🔍 Analyse IA…','🦠 Scan Rootcheck lancé…','🔎 Scan Syscheck lancé…','✅ Résolution complète'],
  malware:     ['🔍 Analyse IA…','🦠 Scan Rootcheck lancé…','🔎 Scan Syscheck lancé…','✅ Résolution complète'],
  intrusion:   ['🔍 Analyse IA…','🔒 Blocage IP source…','🔎 Vérification intégrité…','✅ Résolution complète'],
  ddos:        ['🔍 Analyse IA…','🔒 Blocage IPs DDoS…','✅ Résolution complète'],
  default:     ['🔍 Analyse IA…','🔎 Scan de sécurité lancé…','✅ Résolution complète'],
}

/* ─────────────────────────────────────────────────────────────────────────────
   PANEL — Incident Brief
───────────────────────────────────────────────────────────────────────────── */
function Panel({ sel, onClose, onResoudre, resolving, arSteps, arResult, peutResoudre }) {
  const cfg       = TYPES[sel.type_menace||'general'] || TYPES.general
  const estResolue = sel.statut === 'resolue' || sel.statut === 'ignoree'
  const stepsOk   = arResult?.active_response?.steps?.length || 0
  const stepsErr  = arResult?.active_response?.errors?.length || 0
  const estComplet = stepsOk > 0 && stepsErr === 0
  const estPartiel = stepsOk > 0 && stepsErr > 0

  return (
    <div className="panel-anim" style={{
      background: 'var(--bg-surface)',
      border: `1px solid ${cfg.color}35`,
      borderRadius: 14, overflow: 'hidden',
      boxShadow: `0 0 40px ${cfg.color}0a, 0 8px 32px rgba(0,0,0,0.4)`,
    }}>

      {/* ── Colored header ── */}
      <div style={{
        padding: '16px 18px',
        background: `linear-gradient(135deg, ${cfg.color}18, ${cfg.color}08)`,
        borderBottom: `1px solid ${cfg.color}25`,
        position: 'relative',
        overflow: 'hidden',
      }}>
        {/* Watermark icon */}
        <div style={{
          position: 'absolute', right: -10, top: -10,
          fontSize: 80, opacity: 0.06, lineHeight: 1,
          userSelect: 'none', pointerEvents: 'none',
        }}>{cfg.icon}</div>

        <div style={{ display:'flex', alignItems:'flex-start', justifyContent:'space-between', position:'relative', zIndex:1 }}>
          <div style={{ display:'flex', alignItems:'center', gap:10 }}>
            <div style={{
              width: 38, height: 38, borderRadius: 10, flexShrink: 0,
              background: `${cfg.color}18`, border: `1px solid ${cfg.color}40`,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 18,
            }}>{cfg.icon}</div>
            <div>
              <div style={{ fontSize:13, fontWeight:800, color:cfg.color, letterSpacing:'0.04em' }}>
                {cfg.label.toUpperCase()}
              </div>
              <div style={{ fontSize:10, fontFamily:'Fira Code', color:'var(--text-muted)', marginTop:2, letterSpacing:'0.08em' }}>
                {estResolue ? '✅ INCIDENT RÉSOLU' : '⬡ WAZUH ACTIVE RESPONSE'}
              </div>
            </div>
          </div>
          <button onClick={onClose} style={{
            background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.08)',
            cursor: 'pointer', color: 'var(--text-muted)', fontSize: 14,
            width: 28, height: 28, borderRadius: 7,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            flexShrink: 0, transition: 'all 0.15s',
          }}
          onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.1)'; e.currentTarget.style.color = 'var(--text-primary)' }}
          onMouseLeave={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.05)'; e.currentTarget.style.color = 'var(--text-muted)' }}
          >✕</button>
        </div>
      </div>

      <div style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 12, maxHeight: 'calc(100vh - 200px)', overflowY: 'auto' }}>

        {/* ── Message humain ── */}
        <div style={{
          padding: '11px 13px', borderRadius: 10,
          background: 'var(--bg-raised)', border: '1px solid var(--border-mid)',
          fontSize: 13, color: 'var(--text-primary)', lineHeight: 1.55,
          fontWeight: 500,
        }}>
          {sel.message_humain}
        </div>

        {/* ── Data grid ── */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <DataField label="Machine" value={sel.agent_nom_humain || sel.agent_name} color="var(--cyan)"/>
          {sel.src_ip && <DataField label="IP Source" value={sel.src_ip} color="var(--red)"/>}
          <DataField label="Score IA" value={`${parseInt(sel.score_risque)||0}/100`} color={cfg.color}/>
          <DataField label="Horodatage" value={tempsRelatif(sel.timestamp)} color="var(--text-muted)"/>
        </div>

        {/* ── Score ring ── */}
        <div style={{ display:'flex', justifyContent:'center' }}>
          <ScoreRing score={parseInt(sel.score_risque)||0} size={56}/>
        </div>

        {/* ── Recommandation ── */}
        {sel.recommandation && (
          <div style={{
            padding:'10px 12px', borderRadius:9,
            background:'rgba(179,110,255,0.08)', border:'1px solid rgba(179,110,255,0.2)',
            fontSize:12, color:'var(--violet)', lineHeight:1.5,
          }}>
            💡 {sel.recommandation}
          </div>
        )}

        {/* ── Resolved badge ── */}
        {estResolue && (
          <div style={{
            display:'flex', alignItems:'center', gap:10, padding:'10px 13px',
            borderRadius:10, background:'rgba(0,255,148,0.07)',
            border:'1px solid rgba(0,255,148,0.22)',
          }}>
            <span style={{ fontSize:20 }}>✅</span>
            <div>
              <div style={{ fontSize:13, fontWeight:700, color:'var(--green)' }}>
                {sel.statut === 'resolue' ? 'Menace résolue' : 'Alerte ignorée'}
              </div>
              <div style={{ fontSize:10, fontFamily:'Fira Code', color:'var(--text-muted)', marginTop:2 }}>
                Wazuh Active Response · traité
              </div>
            </div>
          </div>
        )}

        {/* ── AR Timeline steps ── */}
        {arSteps.length > 0 && (
          <div style={{
            padding:'12px', borderRadius:10,
            background:'var(--bg-raised)', border:'1px solid var(--border-dim)',
          }}>
            <div style={{
              fontFamily:'Fira Code', fontSize:9, color:'var(--text-muted)',
              textTransform:'uppercase', letterSpacing:'0.12em', marginBottom:10,
            }}>Actions Wazuh en cours</div>
            <div style={{ display:'flex', flexDirection:'column', gap:0 }}>
              {arSteps.map((s, i) => (
                <div key={i} style={{ display:'flex', gap:10, alignItems:'flex-start' }}>
                  {/* Timeline track */}
                  <div style={{ display:'flex', flexDirection:'column', alignItems:'center', flexShrink:0 }}>
                    <div className="step-dot" style={{
                      width:10, height:10, borderRadius:'50%', flexShrink:0,
                      background: s.err ? 'var(--red)' : s.ok ? cfg.color : 'var(--bg-hover)',
                      border: `1px solid ${s.err ? 'var(--red)' : s.ok ? cfg.color : 'var(--border-mid)'}`,
                      boxShadow: s.ok && !s.err ? `0 0 6px ${cfg.color}60` : 'none',
                      animationDelay: `${i * 0.07}s`,
                      marginTop:3,
                    }}/>
                    {i < arSteps.length - 1 && (
                      <div style={{
                        width:1, height:18, flexShrink:0,
                        background: s.ok ? `${cfg.color}40` : 'var(--border-dim)',
                        marginTop:2, marginBottom:2,
                      }}/>
                    )}
                  </div>
                  <div style={{
                    fontSize:11, color: s.err ? 'var(--red)' : s.ok ? 'var(--text-secondary)' : 'var(--text-muted)',
                    lineHeight:1.4, paddingBottom:6,
                  }}>{s.label}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── AR Result banner ── */}
        {arResult?.active_response && (() => {
          const steps = arResult.active_response.steps || []
          const errors = arResult.active_response.errors || []
          const isOk = steps.length > 0 && errors.filter(e => !e.includes('indisponible')).length === 0
          const label = isOk ? '✅ Résolution complète' : steps.length > 0 ? '⚠️ Résolution partielle' : '⚠️ Wazuh AR indisponible'
          const col   = isOk ? '#00FF94' : '#FFB800'
          return (
            <div style={{
              padding:'11px 13px', borderRadius:10,
              background:`${col}08`, border:`1px solid ${col}28`,
            }}>
              <div style={{ fontSize:11, fontFamily:'Fira Code', fontWeight:700, color:col, letterSpacing:'0.06em', marginBottom:6 }}>{label}</div>
              {steps.map((s,i) => (
                <div key={i} style={{ fontSize:11, color:'rgba(0,255,148,0.85)', marginTop:2 }}>{s.action || s.label}</div>
              ))}
              {errors.map((e,i) => (
                <div key={i} style={{ fontSize:10, color:'var(--amber)', marginTop:2, fontFamily:'Fira Code' }}>⚠️ {e}</div>
              ))}
            </div>
          )
        })()}

        {/* ── Resolve / Detail button ── */}
        {!estResolue ? (
          <button
            onClick={() => peutResoudre && onResoudre(sel)}
            disabled={!peutResoudre || resolving === sel.id}
            title={!peutResoudre ? 'Droits insuffisants — rôle superviseur requis' : ''}
            style={{
              width:'100%', padding:'13px', borderRadius:10,
              fontWeight:800, fontSize:13, border:'none', cursor: peutResoudre ? 'pointer' : 'not-allowed',
              display:'flex', alignItems:'center', justifyContent:'center', gap:8,
              transition:'all 0.2s', letterSpacing:'0.04em',
              background: !peutResoudre ? 'rgba(255,255,255,0.04)' : resolving===sel.id ? 'rgba(0,229,255,0.2)' : 'var(--cyan)',
              color: peutResoudre ? 'var(--bg-void)' : 'var(--text-muted)',
              boxShadow: peutResoudre && resolving!==sel.id ? '0 0 24px rgba(0,229,255,0.35)' : 'none',
              opacity: (!peutResoudre || resolving===sel.id) ? 0.55 : 1,
            }}>
            {resolving===sel.id ? (
              <><div className="anim-spin" style={{ width:14,height:14,borderRadius:'50%',border:'2px solid rgba(0,0,0,0.2)',borderTopColor:'var(--bg-void)',flexShrink:0 }}/> IA active sur la machine…</>
            ) : !peutResoudre ? '🔒 Droits insuffisants' : '🤖 RÉSOUDRE VIA WAZUH'}
          </button>
        ) : (
          <div style={{
            padding:'10px', borderRadius:10, textAlign:'center',
            background:'rgba(0,255,148,0.05)', border:'1px solid rgba(0,255,148,0.15)',
            fontSize:12, color:'var(--text-muted)',
          }}>
            ✅ Cette menace a déjà été traitée
          </div>
        )}

        <p style={{ fontSize:10, textAlign:'center', color:'var(--text-muted)', lineHeight:1.5, marginTop:-4 }}>
          {estResolue
            ? 'Wazuh Active Response a été exécuté sur cette machine.'
            : 'L\'IA analyse et déclenche les commandes Wazuh Active Response.'}
        </p>
      </div>
    </div>
  )
}

/* Petit composant champ data */
function DataField({ label, value, color }) {
  return (
    <div style={{
      padding:'8px 10px', borderRadius:8,
      background:'rgba(0,229,255,0.03)', border:'1px solid var(--border-dim)',
    }}>
      <div style={{ fontSize:9, fontFamily:'Fira Code', color:'var(--text-muted)', letterSpacing:'0.1em', textTransform:'uppercase', marginBottom:4 }}>{label}</div>
      <div style={{ fontSize:12, fontWeight:700, color: color || 'var(--text-primary)', fontFamily:'Fira Code', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{value || '—'}</div>
    </div>
  )
}

/* ─────────────────────────────────────────────────────────────────────────────
   PAGE PRINCIPALE
───────────────────────────────────────────────────────────────────────────── */
export default function Menaces() {
  const [alertes, setAlertes]           = useState([])
  const [loading, setLoading]           = useState(true)
  const [sel, setSel]                   = useState(null)
  const [resolving, setResolving]       = useState(null)
  const [arSteps, setArSteps]           = useState([])
  const [arResult, setArResult]         = useState(null)
  const [search, setSearch]             = useState('')
  const [filtreType, setFiltreType]     = useState('tous')
  const [filtreStatut, setFiltreStatut] = useState('tous')
  const [filtreSev, setFiltreSev]       = useState('tous')
  const [page, setPage]                 = useState(1)
  const { ajouter } = useNotif()
  const { user } = useAuth()
  const peutResoudre = user?.role === 'admin' || user?.role === 'superviseur'
  const PER_PAGE = 20

  const load = useCallback(async () => {
    try {
      const r = await api.get('/alertes?limit=300&include_fp=false')
      setAlertes(r.data.alertes || [])
    } catch {} finally { setLoading(false) }
  }, [])

  useEffect(() => {
    load()
    const iv = setInterval(load, 20000)
    return () => clearInterval(iv)
  }, [load])
  useRealtimeSync(load, ['SYNC_COMPLETE', 'ALERTE_CRITIQUE'])

  const filtered = alertes.filter(a => {
    const type = a.type_menace || 'general'
    if (filtreType !== 'tous' && type !== filtreType) return false
    if (filtreStatut !== 'tous' && a.statut !== filtreStatut) return false
    if (filtreSev !== 'tous' && a.severite !== filtreSev) return false
    if (search) {
      const q = search.toLowerCase()
      return (a.message_humain||'').toLowerCase().includes(q) ||
             (a.agent_name||'').toLowerCase().includes(q) ||
             (a.src_ip||'').includes(q) ||
             type.includes(q)
    }
    return true
  })

  const parType    = alertes.reduce((a, al) => { const t=al.type_menace||'general'; a[t]=(a[t]||0)+1; return a }, {})
  const paginated  = filtered.slice((page-1)*PER_PAGE, page*PER_PAGE)
  const totalPages = Math.ceil(filtered.length / PER_PAGE)

  const resoudre = async (al) => {
    if (al.statut === 'resolue') { setSel(al); setArSteps([]); setArResult(null); return }
    setResolving(al.id); setArSteps([]); setArResult(null)
    setSel(al)
    const steps = ETAPES[al.type_menace] || ETAPES.default
    for (let i = 0; i < steps.length - 1; i++) {
      await new Promise(r => setTimeout(r, 700))
      setArSteps(p => [...p, { label: steps[i], ok: true }])
    }
    try {
      const res = await api.post(`/alertes/${al.id}/resoudre-complet`)
      setArSteps(p => [...p, { label: steps[steps.length-1], ok: true }])
      setArResult(res.data)
      const nbActions = res.data?.active_response?.steps?.length || 0
      ajouter({ type:'faible', titre:`✅ Menace résolue — ${nbActions} action(s) Wazuh`, message:al.message_humain?.slice(0,60), icon:'✅' })
      setAlertes(prev => prev.map(a => a.id === al.id ? { ...a, statut:'resolue' } : a))
      setSel(prev => prev?.id === al.id ? { ...prev, statut:'resolue' } : prev)
    } catch (e) {
      setArSteps(p => [...p, { label:`⚠️ ${e.response?.data?.erreur||e.message}`, ok:false, err:true }])
      ajouter({ type:'critique', titre:'Erreur résolution', message: e.response?.data?.erreur||e.message })
    } finally { setResolving(null) }
  }

  const ignorerTout = async () => {
    const nonResolues = filtered.filter(a => a.statut !== 'resolue')
    for (const al of nonResolues) {
      try { await api.put(`/alertes/${al.id}/statut`, { statut:'ignoree' }) } catch {}
    }
    ajouter({ type:'faible', titre:`${nonResolues.length} menaces ignorées`, icon:'🔕' })
    load()
  }

  const nonResolues = alertes.filter(a => a.statut !== 'resolue' && a.statut !== 'ignoree').length

  /* ── Skeleton ── */
  if (loading) return (
    <div className="anim-fade-in" style={{ display:'flex', flexDirection:'column', gap:16 }}>
      <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between' }}>
        <div>
          <div className="skeleton skeleton-title" style={{ width:280, marginBottom:8 }}/>
          <div className="skeleton skeleton-text"  style={{ width:200 }}/>
        </div>
      </div>
      <div style={{ display:'flex', gap:8 }}>
        {[...Array(6)].map((_,i) => <div key={i} className="skeleton" style={{ width:100, height:32, borderRadius:8 }}/>)}
      </div>
      <div className="skeleton" style={{ height:42, borderRadius:10 }}/>
      <div style={{ borderRadius:14, background:'var(--bg-surface)', border:'1px solid var(--border-dim)', overflow:'hidden' }}>
        {[...Array(8)].map((_,i) => (
          <div key={i} style={{ display:'flex', gap:14, padding:'14px 16px', borderBottom:'1px solid var(--border-dim)', borderLeft:`3px solid ${i%3===0?'rgba(255,45,85,0.3)':i%3===1?'rgba(255,184,0,0.3)':'rgba(0,229,255,0.3)'}` }}>
            <div className="skeleton skeleton-circle" style={{ width:38, height:38, flexShrink:0 }}/>
            <div style={{ flex:1 }}>
              <div className="skeleton skeleton-text" style={{ width:'75%', marginBottom:7 }}/>
              <div className="skeleton skeleton-text" style={{ width:'50%' }}/>
            </div>
            <div className="skeleton" style={{ width:80, height:28, borderRadius:8, alignSelf:'center' }}/>
          </div>
        ))}
      </div>
    </div>
  )

  return (
    <>
      <style>{MENACES_STYLES}</style>
      <div className="anim-fade-up" style={{ display:'flex', flexDirection:'column', gap:16 }}>

        {/* ── Header ── */}
        <div style={{ display:'flex', alignItems:'flex-start', justifyContent:'space-between', flexWrap:'wrap', gap:10 }}>
          <div>
            <div style={{ display:'flex', alignItems:'center', gap:10, marginBottom:5 }}>
              <h1 style={{ fontWeight:900, fontSize:22, color:'var(--text-primary)' }}>Centre des menaces</h1>
              {nonResolues > 0 && (
                <div style={{
                  padding:'3px 10px', borderRadius:6,
                  background:'rgba(255,45,85,0.12)', border:'1px solid rgba(255,45,85,0.3)',
                  fontSize:12, fontWeight:800, fontFamily:'Fira Code', color:'var(--red)',
                }}>
                  {nonResolues} ACTIVES
                </div>
              )}
            </div>
            <p style={{ fontSize:11, fontFamily:'Fira Code', color:'var(--text-muted)', letterSpacing:'0.04em' }}>
              <span style={{ color:'var(--red)', fontWeight:700 }}>{nonResolues}</span> actives ·{' '}
              <span style={{ color:'var(--green)' }}>{alertes.length - nonResolues}</span> résolues ·{' '}
              Active Response Wazuh activé
            </p>
          </div>

          <div style={{ display:'flex', gap:8, alignItems:'center', flexWrap:'wrap' }}>
            <div style={{
              display:'flex', alignItems:'center', gap:6, padding:'5px 11px', borderRadius:8,
              background:'var(--green-10)', border:'1px solid rgba(0,255,148,0.2)',
              fontSize:11, fontFamily:'Fira Code', color:'var(--green)',
            }}>
              <span className="anim-blink" style={{ width:6,height:6,borderRadius:'50%',background:'var(--green)',display:'inline-block' }}/>
              Wazuh AR
            </div>
            <button onClick={load} className="btn btn-ghost" style={{ padding:'6px 12px', fontSize:12 }}>↻ Actualiser</button>
          </div>
        </div>

        {/* ── Type chips ── */}
        <div style={{ display:'flex', gap:7, flexWrap:'wrap' }}>
          <button onClick={() => setFiltreType('tous')} style={{
            padding:'5px 12px', fontSize:11, borderRadius:8, cursor:'pointer', fontFamily:'Outfit', fontWeight:600,
            background:filtreType==='tous'?'var(--cyan-20)':'var(--bg-raised)',
            color:filtreType==='tous'?'var(--cyan)':'var(--text-muted)',
            border:`1px solid ${filtreType==='tous'?'rgba(0,229,255,0.4)':'var(--border-dim)'}`,
            transition:'all 0.15s',
          }}>
            Tous ({alertes.length})
          </button>
          {Object.entries(parType).sort(([,a],[,b])=>b-a).slice(0,9).map(([type,count]) => {
            const cfg = TYPES[type]||TYPES.general
            const isA = filtreType===type
            return (
              <button key={type} onClick={() => setFiltreType(isA?'tous':type)} style={{
                padding:'5px 11px', fontSize:11, borderRadius:8, cursor:'pointer', fontFamily:'Outfit', fontWeight:600,
                background:isA?`${cfg.color}18`:'var(--bg-raised)',
                color:isA?cfg.color:'var(--text-muted)',
                border:`1px solid ${isA?cfg.color+'50':'var(--border-dim)'}`,
                transition:'all 0.15s',
              }}>
                <span style={{ marginRight:4 }}>{cfg.icon}</span>
                {cfg.label} <span style={{ fontFamily:'Fira Code', marginLeft:4, opacity:0.75 }}>({count})</span>
              </button>
            )
          })}
        </div>

        {/* ── Search + filters ── */}
        <div style={{ display:'flex', gap:8, alignItems:'center', flexWrap:'wrap' }}>
          <div style={{ position:'relative', flex:1, minWidth:200 }}>
            <span style={{ position:'absolute', left:12, top:'50%', transform:'translateY(-50%)', color:'var(--text-muted)', fontSize:14, pointerEvents:'none' }}>🔍</span>
            <input
              value={search} onChange={e => { setSearch(e.target.value); setPage(1) }}
              placeholder="Rechercher une menace, IP, machine…"
              className="input-field"
              style={{ width:'100%', padding:'9px 12px 9px 36px', fontSize:13 }}
            />
          </div>
          <select value={filtreStatut} onChange={e => { setFiltreStatut(e.target.value); setPage(1) }}
            className="input-field" style={{ padding:'9px 12px', fontSize:12, cursor:'pointer' }}>
            {STATUTS.map(s => <option key={s} value={s}>{s==='tous'?'Tous les statuts':s.replace('_',' ')}</option>)}
          </select>
          <select value={filtreSev} onChange={e => { setFiltreSev(e.target.value); setPage(1) }}
            className="input-field" style={{ padding:'9px 12px', fontSize:12, cursor:'pointer' }}>
            {SEVERITES.map(s => <option key={s} value={s}>{s==='tous'?'Toutes sévérités':s}</option>)}
          </select>
          {filtered.some(a => a.statut !== 'resolue') && (
            <button onClick={ignorerTout} className="btn btn-ghost" style={{ fontSize:11, padding:'8px 12px', whiteSpace:'nowrap' }}>
              🔕 Ignorer actives ({filtered.filter(a=>a.statut!=='resolue'&&a.statut!=='ignoree').length})
            </button>
          )}
        </div>

        {/* ── Table + Panel ── */}
        <div style={{ display:'flex', gap:16, alignItems:'flex-start' }}>

          {/* ── Threat list ── */}
          <div style={{ flex:1, minWidth:0, borderRadius:14, background:'var(--bg-surface)', border:'1px solid var(--border-dim)', overflow:'hidden' }}>

            {/* List header */}
            <div style={{
              display:'grid', gridTemplateColumns:'44px 1fr 140px 100px 110px',
              gap:12, padding:'9px 16px',
              borderBottom:'1px solid var(--border-dim)',
              fontSize:9, fontFamily:'Fira Code', color:'var(--text-muted)',
              textTransform:'uppercase', letterSpacing:'0.1em',
              minWidth:640,
            }}>
              <span>Score</span><span>Menace</span><span>Machine</span><span>Sévérité</span><span>Action</span>
            </div>

            {paginated.length === 0 ? (
              <div style={{ padding:'60px 0', textAlign:'center', color:'var(--text-muted)', fontSize:13 }}>
                Aucune menace correspondante
              </div>
            ) : paginated.map((a, i) => {
              const cfg     = TYPES[a.type_menace||'general'] || TYPES.general
              const isS     = sel?.id === a.id
              const isR     = resolving === a.id
              const resolue = a.statut === 'resolue' || a.statut === 'ignoree'

              return (
                <div
                  key={a.id}
                  onClick={() => setSel(isS ? null : a)}
                  className="threat-row"
                  style={{
                    display:'grid', gridTemplateColumns:'44px 1fr 140px 100px 110px', gap:12,
                    padding:'12px 16px',
                    borderBottom: i < paginated.length-1 ? '1px solid var(--border-dim)' : 'none',
                    borderLeft: `3px solid ${isS ? cfg.color : resolue ? 'rgba(0,255,148,0.35)' : cfg.color+'55'}`,
                    cursor:'pointer',
                    background: isS ? `${cfg.color}06` : resolue ? 'rgba(0,255,148,0.02)' : '',
                    opacity: resolue ? 0.7 : 1,
                    animation: `rowIn 0.3s ease both`,
                    animationDelay:`${i * 0.04}s`,
                    minWidth: 640,
                  }}>

                  {/* Score */}
                  <div style={{ display:'flex', alignItems:'center' }}>
                    <ScoreRing score={parseInt(a.score_risque)||0} size={34}/>
                  </div>

                  {/* Menace text */}
                  <div style={{ minWidth:0 }}>
                    <div style={{ display:'flex', alignItems:'center', gap:6, marginBottom:3 }}>
                      <span style={{ fontSize:11, color:cfg.color }}>{cfg.icon}</span>
                      <span style={{
                        fontSize:13, fontWeight:600, color:'var(--text-primary)',
                        overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap',
                        textDecoration: resolue ? 'line-through' : 'none',
                      }}>
                        {a.message_humain || a.rule_description}
                      </span>
                    </div>
                    <div style={{ fontSize:10, fontFamily:'Fira Code', color:'var(--text-muted)', display:'flex', gap:8, alignItems:'center' }}>
                      {a.src_ip && <span style={{ color:'var(--red)', fontWeight:600 }}>{a.src_ip}</span>}
                      <span>{tempsRelatif(a.timestamp)}</span>
                      {resolue && <span style={{ color:'var(--green)', fontWeight:600 }}>· {a.statut==='resolue'?'Résolu':'Ignoré'}</span>}
                    </div>
                  </div>

                  {/* Machine */}
                  <div style={{
                    alignSelf:'center',
                    fontSize:11, fontFamily:'Fira Code',
                    color:'var(--text-secondary)',
                    overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap',
                  }}>
                    {a.agent_nom_humain || a.agent_name}
                  </div>

                  {/* Sévérité */}
                  <div style={{ alignSelf:'center' }}>
                    <LevelBadge level={a.rule_level} badge={a.niveau_badge}/>
                  </div>

                  {/* Action */}
                  <div style={{ alignSelf:'center' }} onClick={e => e.stopPropagation()}>
                    {resolue ? (
                      <button onClick={() => { setSel(a); setArSteps([]); setArResult(null) }}
                        style={{
                          padding:'5px 11px', fontSize:11, borderRadius:7, cursor:'pointer', fontFamily:'Outfit', fontWeight:600, border:'none',
                          background:'rgba(0,255,148,0.1)', color:'var(--green)',
                          border:'1px solid rgba(0,255,148,0.25)',
                        }}>📋 Détail</button>
                    ) : (
                      <button onClick={() => peutResoudre && resoudre(a)}
                        disabled={!peutResoudre || isR}
                        title={!peutResoudre ? 'Droits insuffisants' : ''}
                        style={{
                          padding:'5px 11px', fontSize:11, borderRadius:7, cursor: peutResoudre?'pointer':'not-allowed', fontFamily:'Outfit', fontWeight:700, border:'none',
                          background: peutResoudre ? `${cfg.color}18` : 'rgba(255,255,255,0.04)',
                          color: peutResoudre ? cfg.color : 'var(--text-muted)',
                          border:`1px solid ${peutResoudre?cfg.color+'40':'var(--border-dim)'}`,
                          opacity: (!peutResoudre||isR) ? 0.5 : 1,
                          transition:'all 0.15s',
                        }}
                        onMouseEnter={e => peutResoudre && (e.currentTarget.style.background = `${cfg.color}28`)}
                        onMouseLeave={e => peutResoudre && (e.currentTarget.style.background = `${cfg.color}18`)}
                      >
                        {isR ? '⏳' : !peutResoudre ? '🔒' : '🤖 Résoudre'}
                      </button>
                    )}
                  </div>
                </div>
              )
            })}

            {/* Pagination */}
            {totalPages > 1 && (
              <div style={{
                display:'flex', alignItems:'center', justifyContent:'space-between',
                padding:'12px 16px', borderTop:'1px solid var(--border-dim)',
              }}>
                <span style={{ fontSize:11, fontFamily:'Fira Code', color:'var(--text-muted)' }}>
                  {filtered.length} menaces · Page {page}/{totalPages}
                </span>
                <div style={{ display:'flex', gap:6 }}>
                  <button onClick={() => setPage(p=>Math.max(1,p-1))} disabled={page===1} className="btn btn-ghost" style={{ padding:'5px 10px', fontSize:12 }}>‹ Préc.</button>
                  <button onClick={() => setPage(p=>Math.min(totalPages,p+1))} disabled={page===totalPages} className="btn btn-ghost" style={{ padding:'5px 10px', fontSize:12 }}>Suiv. ›</button>
                </div>
              </div>
            )}
          </div>

          {/* ── Side panel ── */}
          {sel && (
            <div className="panel-fixed" style={{ width:310, flexShrink:0 }}>
              <Panel
                sel={sel}
                onClose={() => { setSel(null); setArSteps([]); setArResult(null) }}
                onResoudre={resoudre}
                resolving={resolving}
                arSteps={arSteps}
                arResult={arResult}
                peutResoudre={peutResoudre}
              />
            </div>
          )}
        </div>
      </div>
    </>
  )
}
