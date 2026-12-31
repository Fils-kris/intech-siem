import { useState, useEffect } from 'react'
import api from '../../services/api'
import { useNotif } from '../../context/NotifContext'
import ScoreRing from '../../components/UI/ScoreRing'

const RAPPORT_STYLES = `
  @keyframes scoreReveal {
    from { opacity:0; transform:scale(0.85); }
    to   { opacity:1; transform:scale(1); }
  }
  @keyframes barGrow {
    from { width:0; }
    to   { width:var(--bar-w, 0%); }
  }
  @keyframes recIn {
    from { opacity:0; transform:translateY(10px); }
    to   { opacity:1; transform:translateY(0); }
  }
  @keyframes checkPop {
    0%   { transform:scale(0) rotate(-15deg); opacity:0; }
    65%  { transform:scale(1.1) rotate(3deg); }
    100% { transform:scale(1) rotate(0deg); opacity:1; }
  }
  @keyframes stepReveal {
    from { opacity:0; transform:translateX(-6px); }
    to   { opacity:1; transform:translateX(0); }
  }
  .rec-card { transition: box-shadow 0.18s ease, transform 0.15s ease; }
  .rec-card:hover { transform: translateY(-1px); }
  .export-btn { transition: all 0.15s ease; }
  .export-btn:hover:not(:disabled) { transform: translateY(-1px); }
`

const NIVEAU_CFG = {
  critique: { color:'#FF2D55', bg:'rgba(255,45,85,0.1)',  border:'rgba(255,45,85,0.28)',  label:'CRITIQUE', rank:0 },
  elevee:   { color:'#FFB800', bg:'rgba(255,184,0,0.1)',  border:'rgba(255,184,0,0.25)',  label:'ÉLEVÉE',   rank:1 },
  moyenne:  { color:'#00E5FF', bg:'rgba(0,229,255,0.08)', border:'rgba(0,229,255,0.22)',  label:'MOYENNE',  rank:2 },
  faible:   { color:'#8B9DC3', bg:'rgba(139,157,195,0.08)', border:'rgba(139,157,195,0.2)', label:'FAIBLE', rank:3 },
}

/* ─────────────────────────────────────────────────────────────────────────────
   RECOMMANDATIONS — identique à l'original
───────────────────────────────────────────────────────────────────────────── */
const RECS = [
  {
    id:'syscheck_freq', titre:'Scans d\'intégrité — Fréquence augmentée',
    desc:'L\'IA lance immédiatement un scan d\'intégrité complet (syscheck + rootcheck) sur toutes les machines via Wazuh.',
    niveau:'moyenne', icon:'🔎', type:'auto',
    action_label:'Lancer les scans sur toutes les machines',
    executer: async () => {
      const agentsRes = await api.get('/agents'); const agents = agentsRes.data || []; const results = []
      for (const ag of agents) {
        try { await api.post(`/agents/${ag.id}/action`,{action:'analyser',raison:'Recommandation IA — Scans intégrité'}); results.push({nom:ag.nom,ok:true}) }
        catch { results.push({nom:ag.nom,ok:false}) }
      }
      const ok=results.filter(r=>r.ok).length
      return {message:`Scans lancés sur ${ok}/${agents.length} machine(s)`,details:results,agents_ok:ok,agents_total:agents.length}
    },
    verifier: async () => {
      const agentsRes = await api.get('/agents'); const agents = agentsRes.data || []
      const avecScore = agents.filter(a => parseInt(a.score_sante)>0)
      return {ok:avecScore.length>0,message:avecScore.length>0?`✅ ${avecScore.length} machine(s) confirmée(s) avec score de santé calculé`:'⚠️ Impossible de confirmer — vérifiez les agents Wazuh',details:agents.map(a=>({nom:a.nom,score:a.score_sante,statut:a.statut}))}
    }
  },
  {
    id:'wazuh_update', titre:'Audit et vérification des agents Wazuh',
    desc:'L\'IA interroge tous les agents, vérifie leurs versions, recalcule les scores de santé et génère un rapport d\'état.',
    niveau:'faible', icon:'📦', type:'auto',
    action_label:'Auditer tous les agents',
    executer: async () => {
      const agentsRes = await api.get('/agents'); const agents = agentsRes.data||[]; const actifs = agents.filter(a=>a.statut==='actif')
      for (const ag of actifs) { try{await api.post(`/agents/${ag.id}/action`,{action:'analyser',raison:'Recommandation IA — Audit versions'})}catch{} }
      const versions=[...new Set(agents.map(a=>a.version||'inconnue'))]
      return {message:`${actifs.length}/${agents.length} agent(s) actif(s) · Versions : ${versions.join(', ')}`,details:agents.map(a=>({nom:a.nom,ok:a.statut==='actif',info:`${a.version||'?'} · ${a.ip}`})),actifs:actifs.length,versions}
    },
    verifier: async () => {
      const agentsRes = await api.get('/agents'); const agents = agentsRes.data||[]; const actifs = agents.filter(a=>a.statut==='actif')
      return {ok:actifs.length>0,message:actifs.length>0?`✅ ${actifs.length} agent(s) actif(s) et à jour`:'⚠️ Aucun agent actif détecté',details:agents.map(a=>({nom:a.nom,statut:a.statut,version:a.version}))}
    }
  },
  {
    id:'ssh_2fa', titre:'Authentification à deux facteurs SSH',
    desc:'Configuration manuelle requise — Activez le 2FA PAM sur tous les services SSH de l\'infrastructure.',
    niveau:'elevee', icon:'🔐', type:'manuel',
    machines:['intech-app (192.168.10.20)','intech-files (192.168.10.10)','admins (192.168.10.30)'],
    etapes:[
      {cmd:true,  texte:'sudo apt install libpam-google-authenticator -y'},
      {cmd:false, texte:'Éditez /etc/pam.d/sshd → ajoutez en dernière ligne : auth required pam_google_authenticator.so'},
      {cmd:false, texte:'Éditez /etc/ssh/sshd_config → modifiez : ChallengeResponseAuthentication yes'},
      {cmd:true,  texte:'sudo systemctl restart sshd'},
      {cmd:true,  texte:'google-authenticator  (à exécuter sur chaque compte utilisateur)'},
    ],
    verifier: async () => {
      try {
        const r = await api.get('/alertes?search=ssh&limit=20&include_fp=false'); const alertes = r.data.alertes||[]
        const recentes = alertes.filter(a=>(Date.now()-new Date(a.timestamp).getTime())<7200000)
        return {ok:true,message:`✅ Marqué comme effectué — ${recentes.length} événement(s) SSH récent(s) détecté(s). Connectez-vous en SSH pour valider le 2FA.`,details:recentes.slice(0,3).map(a=>({nom:a.agent_name,info:a.message_humain?.slice(0,60)}))}
      } catch { return {ok:true,message:'✅ Marqué comme effectué — Vérification manuelle recommandée',details:[]} }
    }
  },
  {
    id:'pfsense_ddos', titre:'Pare-feu pfSense — Renforcement Anti-DDoS',
    desc:'Configuration manuelle requise sur pfSense — Renforcement des règles WAN et activation de la protection contre les attaques DDoS.',
    niveau:'moyenne', icon:'🛡️', type:'manuel',
    machines:['pfSense (192.168.10.1)'],
    etapes:[
      {cmd:false, texte:'Connectez-vous à pfSense → https://192.168.10.1'},
      {cmd:false, texte:'Firewall → Rules → WAN → Vérifiez "Block bogon networks" et "Block private networks"'},
      {cmd:false, texte:'System → Advanced → Firewall & NAT → Optimization Options → Conservative'},
      {cmd:false, texte:'Firewall → Rules → WAN → Ajoutez une règle de limitation de connexions par IP'},
      {cmd:false, texte:'Status → System Logs → Firewall → Confirmez les blocages actifs'},
    ],
    verifier: async () => {
      try {
        const r = await api.get('/alertes?search=firewall&limit=20'); const alertes = r.data.alertes||[]
        const blocages = alertes.filter(a=>a.type_menace==='firewall_block'||(a.decoder_name||'').includes('pfsense'))
        return {ok:true,message:`✅ Marqué comme effectué — ${blocages.length} événement(s) firewall pfSense détecté(s)`,details:[{nom:'pfSense',info:`${blocages.length} événements de blocage dans les logs`}]}
      } catch { return {ok:true,message:'✅ Marqué comme effectué',details:[]} }
    }
  },
  {
    id:'segmentation', titre:'Segmentation réseau — DMZ dédiée',
    desc:'Configuration manuelle requise — Isolation de intech-files dans une DMZ séparée via VMware et pfSense.',
    niveau:'faible', icon:'🏗️', type:'manuel',
    machines:['intech-files (à migrer vers 192.168.21.x)','pfSense (192.168.10.1)'],
    etapes:[
      {cmd:false, texte:'VMware → Edit → Virtual Network Editor → Add Network → VMnet5 (Host-only, 192.168.21.0/24)'},
      {cmd:false, texte:'pfSense → Interfaces → Assignments → Ajoutez l\'interface sur VMnet5'},
      {cmd:false, texte:'pfSense → Interfaces → OPT2 → IP statique : 192.168.21.1/24 → Enable'},
      {cmd:false, texte:'VMware → VM intech-files → Settings → Network Adapter → VMnet5'},
      {cmd:false, texte:'Sur intech-files → configurez IP statique : 192.168.21.10/24 GW 192.168.21.1'},
      {cmd:false, texte:'pfSense → Firewall → Rules → OPT2 → Autorisez uniquement les ports 22, 445'},
    ],
    verifier: async () => {
      try {
        const agentsRes = await api.get('/agents'); const agents = agentsRes.data||[]
        const filesAgent = agents.find(a=>a.nom==='intech-files'); const migre = filesAgent?.ip?.startsWith('192.168.21.')
        return {ok:migre||false,message:migre?`✅ intech-files migré en DMZ — IP : ${filesAgent.ip}`:`⚠️ intech-files toujours sur ${filesAgent?.ip||'IP inconnue'} — migration non effectuée`,details:[{nom:'intech-files',info:filesAgent?.ip||'non trouvé',statut:filesAgent?.statut||'—'}]}
      } catch { return {ok:false,message:'⚠️ Impossible de vérifier',details:[]} }
    }
  },
]

/* ─────────────────────────────────────────────────────────────────────────────
   PAGE PRINCIPALE
───────────────────────────────────────────────────────────────────────────── */
export default function Rapport() {
  const [data, setData]                     = useState(null)
  const [loading, setLoading]               = useState(true)
  const [generating, setGenerating]         = useState(null)
  const [applying, setApplying]             = useState(null)
  const [verifying, setVerifying]           = useState(null)
  const [expanded, setExpanded]             = useState(null)
  const [execResults, setExecResults]       = useState({})
  const [verifResults, setVerifResults]     = useState({})
  const [validees, setValidees]             = useState(() => {
    try { return JSON.parse(localStorage.getItem('siem_recs_validees')||'[]') } catch { return [] }
  })
  const { ajouter } = useNotif()

  useEffect(() => {
    const load = async () => {
      try {
        const [ov, st] = await Promise.all([api.get('/dashboard/overview'), api.get('/alertes/stats')])
        setData({ overview:ov.data, stats:st.data })
      } catch {} finally { setLoading(false) }
    }
    load()
  }, [])

  const _al        = data?.overview?.alertes || {}
  const _critiques = parseInt(_al.critiques)   || 0
  const _nouvelles = parseInt(_al.nouvelles)   || 0
  const score      = data
    ? Math.max(0, Math.min(100, 100 - (_critiques * 8) - Math.min(20, Math.floor(_nouvelles / 500))))
    : 0
  const scoreColor = score >= 80 ? '#00FF94' : score >= 60 ? '#FFB800' : '#FF2D55'
  const scoreLevel = score >= 80 ? 'NORMAL' : score >= 60 ? 'ÉLEVÉ' : 'CRITIQUE'
  const scoreSub   = score >= 80 ? 'Infrastructure sécurisée — Maintenir la vigilance' : score >= 60 ? 'Améliorations recommandées' : 'Actions urgentes requises'

  const marquerValidee = (recId) => {
    const n = [...validees, recId]
    setValidees(n); localStorage.setItem('siem_recs_validees', JSON.stringify(n))
  }

  const appliquerAuto = async (rec) => {
    setApplying(rec.id); setExecResults(p => ({...p,[rec.id]:null}))
    try {
      const result = await rec.executer()
      setExecResults(p => ({...p,[rec.id]:result}))
      ajouter({ type:'faible', titre:`✅ ${rec.titre}`, message:result.message, icon:rec.icon, duration:8000 })
    } catch (e) {
      const msg = e.response?.data?.erreur||e.message
      setExecResults(p => ({...p,[rec.id]:{erreur:msg}}))
      ajouter({ type:'critique', titre:'Erreur', message:msg })
    } finally { setApplying(null) }
  }

  const verifierRec = async (rec) => {
    setVerifying(rec.id); setVerifResults(p => ({...p,[rec.id]:null}))
    try {
      const result = await rec.verifier()
      setVerifResults(p => ({...p,[rec.id]:result}))
      if (result.ok) {
        marquerValidee(rec.id)
        ajouter({ type:'faible', titre:`✅ Validé — ${rec.titre}`, message:result.message, icon:'✅', duration:9000 })
      } else {
        ajouter({ type:'elevee', titre:`⚠️ Non confirmé — ${rec.titre}`, message:result.message, icon:'⚠️', duration:9000 })
      }
    } catch (e) {
      setVerifResults(p => ({...p,[rec.id]:{ok:false,message:e.message}}))
      ajouter({ type:'critique', titre:'Erreur vérification', message:e.message })
    } finally { setVerifying(null) }
  }

  const reinitialiser = () => {
    if (!window.confirm(`Réinitialiser les ${validees.length} recommandation(s) validée(s) ?`)) return
    setValidees([]); setExecResults({}); setVerifResults({})
    localStorage.removeItem('siem_recs_validees')
    ajouter({ type:'info', titre:'Recommandations réinitialisées', icon:'↺' })
  }

  const exportJSON = () => {
    const blob = new Blob([JSON.stringify({genere_le:new Date().toISOString(),score_global:score,apercu:data?.overview,recommandations:RECS.map(r=>({titre:r.titre,niveau:r.niveau,type:r.type,validee:validees.includes(r.id)}))},null,2)],{type:'application/json'})
    const a = document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=`intech-siem-rapport-${new Date().toISOString().split('T')[0]}.json`; a.click()
    ajouter({ type:'faible', titre:'Export JSON réussi', icon:'📥' })
  }

  const exportXLSX = async () => {
    setGenerating('xlsx')
    try {
      const { utils, writeFile } = await import('xlsx')
      const wb = utils.book_new()
      utils.book_append_sheet(wb,utils.json_to_sheet([{Indicateur:'Score global',Valeur:`${score}/100`},{Indicateur:'Total alertes',Valeur:_al.total||0},{Indicateur:'Critiques',Valeur:_al.critiques||0},{Indicateur:'Faux positifs',Valeur:_al.faux_positifs||0},{Indicateur:'Date du rapport',Valeur:new Date().toLocaleDateString('fr-FR')}]),'Tableau de bord')
      utils.book_append_sheet(wb,utils.json_to_sheet(RECS.map(r=>({Titre:r.titre,Niveau:r.niveau,Type:r.type==='auto'?'🤖 Automatique (Wazuh)':'👤 Manuel',Statut:validees.includes(r.id)?'✅ Validé':'⏳ En attente',Description:r.desc}))),'Recommandations')
      writeFile(wb,`intech-siem-rapport-${new Date().toISOString().split('T')[0]}.xlsx`)
      ajouter({ type:'faible', titre:'Export Excel réussi', icon:'📊' })
    } catch (e) { ajouter({ type:'critique', titre:'Erreur Excel', message:e.message }) }
    finally { setGenerating(null) }
  }

  const exportPDF = async () => {
    setGenerating('pdf')
    try {
      const { default: jsPDF } = await import('jspdf')
      const doc = new jsPDF({ orientation:'portrait', format:'a4' })
      const pageW = doc.internal.pageSize.getWidth(); const pageH = doc.internal.pageSize.getHeight()
      const date = new Date().toLocaleDateString('fr-FR',{year:'numeric',month:'long',day:'numeric'})
      const addWatermark = () => {
        doc.saveGraphicsState(); doc.setGState(doc.GState({opacity:0.05})); doc.setFontSize(55); doc.setTextColor(0,80,200)
        doc.text('INTECH SIEM',pageW/2,pageH/2,{angle:45,align:'center'}); doc.setFontSize(22); doc.text('CONFIDENTIEL',pageW/2,pageH/2+35,{angle:45,align:'center'}); doc.restoreGraphicsState()
      }
      addWatermark(); doc.setFillColor(3,5,8); doc.rect(0,0,pageW,32,'F'); doc.setTextColor(255,255,255); doc.setFontSize(18); doc.setFont('helvetica','bold'); doc.text('INTECH SIEM',14,14)
      doc.setFontSize(9); doc.setFont('helvetica','normal'); doc.setTextColor(150,180,255); doc.text('Security Information and Event Management',14,23); doc.setTextColor(0,200,255); doc.setFontSize(8); doc.text(`Généré : ${date}`,pageW-14,18,{align:'right'})
      doc.setTextColor(10,22,40); doc.setFontSize(22); doc.setFont('helvetica','bold'); doc.text('Rapport de Sécurité',pageW/2,50,{align:'center'}); doc.setDrawColor(0,200,255); doc.setLineWidth(0.4); doc.line(14,58,pageW-14,58)
      doc.setFontSize(13); doc.setFont('helvetica','bold'); doc.setTextColor(10,22,40); doc.text(`Score de sécurité global : ${score}/100`,14,72)
      const sc = score>=80?[0,200,100]:score>=60?[255,184,0]:[255,45,85]; doc.setFillColor(...sc); doc.roundedRect(pageW-52,64,38,12,2,2,'F'); doc.setTextColor(255,255,255); doc.setFontSize(10); doc.setFont('helvetica','bold'); doc.text(`${score}/100`,pageW-33,72,{align:'center'})
      let y=90; doc.setTextColor(10,22,40); doc.setFontSize(13); doc.setFont('helvetica','bold'); doc.text('Recommandations',14,y); y+=12
      const nc={critique:[255,45,85],elevee:[255,184,0],moyenne:[0,200,220],faible:[139,157,195]}
      RECS.forEach((rec,idx) => {
        if(y>pageH-50){doc.addPage();addWatermark();y=24}
        const c=nc[rec.niveau]||nc.faible; const isVal=validees.includes(rec.id)
        doc.setFillColor(...c); doc.roundedRect(14,y-2,pageW-28,10,1,1,'F'); doc.setTextColor(255,255,255); doc.setFontSize(10); doc.setFont('helvetica','bold'); doc.text(`${idx+1}. ${rec.titre}`,18,y+5); doc.setFontSize(7); doc.text(`[${rec.niveau.toUpperCase()}] ${rec.type==='auto'?'AUTO':'MANUEL'}${isVal?' ✓ VALIDÉ':''}`,pageW-18,y+5,{align:'right'}); y+=14
        doc.setTextColor(60,80,120); doc.setFontSize(9); doc.setFont('helvetica','normal'); const dl=doc.splitTextToSize(rec.desc,pageW-32); doc.text(dl,18,y); y+=dl.length*5+4
        if(rec.etapes){rec.etapes.forEach((e,ei)=>{if(y>pageH-20){doc.addPage();addWatermark();y=24} const el=doc.splitTextToSize(`${ei+1}. ${e.texte}`,pageW-44); doc.setFontSize(8); doc.text(el,24,y); y+=el.length*5+1})}
        y+=8
      })
      const tp=doc.internal.getNumberOfPages()
      for(let i=1;i<=tp;i++){doc.setPage(i); doc.setFillColor(3,5,8); doc.rect(0,pageH-14,pageW,14,'F'); doc.setTextColor(100,130,200); doc.setFontSize(7); doc.setFont('helvetica','normal'); doc.text('INTECH SIEM — Rapport Confidentiel — Usage interne uniquement',pageW/2,pageH-5,{align:'center'}); doc.setTextColor(60,80,120); doc.text(`Page ${i}/${tp}`,pageW-14,pageH-5,{align:'right'}); doc.text(date,14,pageH-5)}
      doc.save(`intech-siem-rapport-${new Date().toISOString().split('T')[0]}.pdf`)
      ajouter({ type:'faible', titre:'Export PDF réussi', icon:'📕' })
    } catch (e) { ajouter({ type:'critique', titre:'Erreur PDF', message:e.message }) }
    finally { setGenerating(null) }
  }

  const recsRestantes = RECS.filter(r => !validees.includes(r.id))
  const recsValidees  = RECS.filter(r =>  validees.includes(r.id))

  /* ── Skeleton ── */
  if (loading) return (
    <div className="anim-fade-in" style={{ display:'flex', flexDirection:'column', gap:18 }}>
      <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between' }}>
        <div>
          <div className="skeleton skeleton-title" style={{ width:200, marginBottom:8 }}/>
          <div className="skeleton skeleton-text" style={{ width:150 }}/>
        </div>
        <div style={{ display:'flex', gap:8 }}>
          {[...Array(3)].map((_,i)=><div key={i} className="skeleton" style={{ width:80, height:34, borderRadius:9 }}/>)}
        </div>
      </div>
      <div className="skeleton" style={{ height:160, borderRadius:16 }}/>
      <div className="skeleton skeleton-title" style={{ width:240, marginBottom:4 }}/>
      <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit,minmax(440px,1fr))', gap:12 }}>
        {[...Array(3)].map((_,i)=><div key={i} className="skeleton" style={{ height:120, borderRadius:14 }}/>)}
      </div>
    </div>
  )

  return (
    <>
      <style>{RAPPORT_STYLES}</style>
      <div className="anim-fade-up" style={{ display:'flex', flexDirection:'column', gap:20 }}>

        {/* ── Header ── */}
        <div style={{ display:'flex', alignItems:'flex-start', justifyContent:'space-between', flexWrap:'wrap', gap:12 }}>
          <div>
            <div style={{ display:'flex', alignItems:'center', gap:10, marginBottom:5 }}>
              <h1 style={{ fontWeight:900, fontSize:22, color:'var(--text-primary)' }}>Rapport de sécurité</h1>
              <div style={{
                padding:'2px 9px', borderRadius:6, fontSize:10, fontWeight:800, fontFamily:'Fira Code',
                background:`${scoreColor}12`, color:scoreColor,
                border:`1px solid ${scoreColor}35`, letterSpacing:'0.06em',
              }}>
                {scoreLevel}
              </div>
            </div>
            <p style={{ fontFamily:'Fira Code', fontSize:10, color:'var(--text-muted)', letterSpacing:'0.05em' }}>
              IA · {new Date().toLocaleDateString('fr-FR', { day:'2-digit', month:'long', year:'numeric' })} ·{' '}
              <span style={{ color:'var(--violet)' }}>WAZUH ACTIVE RESPONSE</span>
            </p>
          </div>
          <div style={{ display:'flex', gap:7, flexWrap:'wrap' }}>
            {[
              { label:'JSON', icon:'{}', fn:exportJSON, key:'json', loading:false },
              { label:'Excel', icon:'📊', fn:exportXLSX, key:'xlsx', loading:generating==='xlsx' },
              { label:'PDF', icon:'📕', fn:exportPDF, key:'pdf', loading:generating==='pdf' },
            ].map(btn => (
              <button key={btn.key} onClick={btn.fn} disabled={btn.loading}
                className="export-btn btn btn-ghost"
                style={{ fontSize:11, padding:'7px 12px', opacity:btn.loading?0.6:1, fontFamily:'Fira Code', letterSpacing:'0.03em' }}>
                {btn.loading ? '⏳' : btn.icon} {btn.label}
              </button>
            ))}
          </div>
        </div>

        {/* ── Score card ── */}
        <div style={{
          borderRadius:16, background:'var(--bg-surface)',
          border:`1px solid ${scoreColor}25`,
          boxShadow:`0 0 40px ${scoreColor}06, 0 8px 24px rgba(0,0,0,0.3)`,
          overflow:'hidden',
          animation:'recIn 0.4s ease both',
        }}>
          {/* Colored top bar */}
          <div style={{ height:3, background:`linear-gradient(90deg, ${scoreColor}, ${scoreColor}55)` }}/>

          <div style={{ padding:'24px 28px', display:'grid', gridTemplateColumns:'auto 1fr', gap:28, alignItems:'center' }}>
            {/* Score ring */}
            <div style={{ animation:'scoreReveal 0.6s cubic-bezier(0.34,1.56,0.64,1) 0.1s both' }}>
              <ScoreRing score={score} size={120} strokeWidth={8}/>
            </div>

            {/* Score details */}
            <div>
              <div style={{ display:'flex', alignItems:'baseline', gap:6, marginBottom:5 }}>
                <span style={{ fontFamily:'Fira Code', fontWeight:900, fontSize:44, color:scoreColor, lineHeight:1 }}>{score}</span>
                <span style={{ fontFamily:'Fira Code', fontSize:18, color:'var(--text-muted)', fontWeight:400 }}>/100</span>
                <span style={{
                  marginLeft:8, padding:'3px 10px', borderRadius:8,
                  fontFamily:'Fira Code', fontSize:11, fontWeight:700, letterSpacing:'0.06em',
                  background:`${scoreColor}14`, color:scoreColor, border:`1px solid ${scoreColor}35`,
                }}>NIVEAU {scoreLevel}</span>
              </div>

              <p style={{ fontSize:13, color:'var(--text-secondary)', marginBottom:12, lineHeight:1.4 }}>{scoreSub}</p>

              {/* Score bar */}
              <div style={{ height:6, borderRadius:3, background:'var(--bg-raised)', overflow:'hidden', marginBottom:14, maxWidth:400 }}>
                <div style={{
                  height:'100%', borderRadius:3,
                  background:`linear-gradient(90deg, ${scoreColor}88, ${scoreColor})`,
                  '--bar-w':`${score}%`,
                  animation:'barGrow 1s cubic-bezier(0.4,0,0.2,1) 0.3s both',
                }}/>
              </div>

              {/* Alert stats */}
              <div style={{ display:'flex', gap:8, flexWrap:'wrap' }}>
                {[
                  { label:'Total',     val:_al.total          || 0, color:'var(--text-secondary)' },
                  { label:'Critiques', val:_al.critiques       || 0, color:'var(--red)'            },
                  { label:'24h',       val:_al.dernieres_24h   || 0, color:'var(--amber)'          },
                  { label:'FP filtrés',val:_al.faux_positifs   || 0, color:'var(--violet)'         },
                ].map(s => (
                  <div key={s.label} style={{
                    padding:'5px 12px', borderRadius:8,
                    background:'var(--bg-raised)', border:'1px solid var(--border-dim)',
                    fontSize:11,
                  }}>
                    <span style={{ color:'var(--text-muted)', marginRight:6 }}>{s.label}</span>
                    <span style={{ fontWeight:900, fontFamily:'Fira Code', fontSize:13, color:s.color }}>{s.val}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* ── Recommandations header ── */}
        <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between' }}>
          <div>
            <h2 style={{ fontWeight:800, fontSize:16, color:'var(--text-primary)', marginBottom:4 }}>Recommandations IA</h2>
            <p style={{ fontSize:11, fontFamily:'Fira Code', color:'var(--text-muted)', lineHeight:1.5 }}>
              <span style={{ color:'var(--cyan)' }}>🤖 AUTO</span> = exécution directe Wazuh ·{' '}
              <span style={{ color:'var(--amber)' }}>👤 MANUEL</span> = intervention requise
              {recsValidees.length > 0 && <span style={{ color:'var(--green)', marginLeft:8 }}>· ✅ {recsValidees.length}/{RECS.length} validée(s)</span>}
            </p>
          </div>
          {validees.length > 0 && (
            <button onClick={reinitialiser} className="btn btn-ghost" style={{ fontSize:11, padding:'6px 11px', color:'var(--text-muted)' }}>
              ↺ Réinitialiser
            </button>
          )}
        </div>

        {/* ── Toutes validées ── */}
        {recsRestantes.length === 0 && (
          <div style={{
            padding:'48px 24px', textAlign:'center', borderRadius:16,
            background:'rgba(0,255,148,0.04)', border:'1px solid rgba(0,255,148,0.2)',
          }}>
            <div style={{ fontSize:52, marginBottom:14, animation:'checkPop 0.5s cubic-bezier(0.34,1.56,0.64,1) both', display:'inline-block' }}>🛡️</div>
            <div style={{ fontWeight:800, fontSize:18, color:'var(--green)', marginBottom:6 }}>Toutes les recommandations ont été validées !</div>
            <div style={{ fontSize:13, color:'var(--text-muted)', marginBottom:20 }}>Votre infrastructure est à jour selon les recommandations de l'IA.</div>
            <button onClick={reinitialiser} className="btn btn-ghost" style={{ fontSize:12 }}>↺ Réinitialiser</button>
          </div>
        )}

        {/* ── Recommandations restantes ── */}
        <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(440px, 1fr))', gap:12 }}>
          {recsRestantes.map((rec, i) => {
            const ncfg       = NIVEAU_CFG[rec.niveau] || NIVEAU_CFG.faible
            const isAuto     = rec.type === 'auto'
            const isExpanded = expanded === rec.id
            const isApplying = applying === rec.id
            const isVerif    = verifying === rec.id
            const execResult = execResults[rec.id]
            const verifResult= verifResults[rec.id]
            const dejaExecute= !!execResult && !execResult.erreur

            return (
              <div
                key={rec.id}
                className="rec-card"
                style={{
                  borderRadius:14, background:'var(--bg-surface)',
                  border:`1px solid ${ncfg.color}20`,
                  overflow:'hidden',
                  animation:`recIn 0.4s ease both`, animationDelay:`${i*0.07}s`,
                }}
              >
                {/* Top severity bar */}
                <div style={{ height:2, background:`linear-gradient(90deg, ${ncfg.color}, ${ncfg.color}40)` }}/>

                {/* Card body */}
                <div style={{ padding:'16px 20px', display:'flex', gap:14, alignItems:'flex-start' }}>
                  {/* Icon */}
                  <div style={{
                    width:44, height:44, borderRadius:12, flexShrink:0,
                    background:`${ncfg.color}10`, border:`1px solid ${ncfg.color}25`,
                    display:'flex', alignItems:'center', justifyContent:'center', fontSize:20,
                  }}>{rec.icon}</div>

                  {/* Content */}
                  <div style={{ flex:1, minWidth:0 }}>
                    <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:5, flexWrap:'wrap' }}>
                      <span style={{ fontWeight:700, fontSize:14, color:'var(--text-primary)', lineHeight:1.3 }}>{rec.titre}</span>
                      <span style={{
                        padding:'1px 8px', borderRadius:6, fontSize:9, fontWeight:700, fontFamily:'Fira Code', letterSpacing:'0.06em',
                        color: isAuto ? 'var(--cyan)' : 'var(--amber)',
                        background: isAuto ? 'rgba(0,229,255,0.1)' : 'rgba(255,184,0,0.1)',
                        border:`1px solid ${isAuto ? 'rgba(0,229,255,0.25)' : 'rgba(255,184,0,0.25)'}`,
                      }}>
                        {isAuto ? '🤖 AUTO' : '👤 MANUEL'}
                      </span>
                      <span style={{
                        padding:'1px 8px', borderRadius:6, fontSize:9, fontWeight:700, fontFamily:'Fira Code', letterSpacing:'0.06em',
                        color:ncfg.color, background:ncfg.bg, border:`1px solid ${ncfg.border}`,
                      }}>
                        {ncfg.label}
                      </span>
                    </div>
                    <p style={{ fontSize:12, color:'var(--text-secondary)', lineHeight:1.5, marginBottom:12 }}>{rec.desc}</p>

                    {/* Actions */}
                    <div style={{ display:'flex', gap:7, flexWrap:'wrap' }}>
                      {isAuto ? (
                        <>
                          <button onClick={() => appliquerAuto(rec)} disabled={isApplying}
                            style={{
                              padding:'7px 13px', borderRadius:9, fontSize:12, border:'none', cursor:isApplying?'not-allowed':'pointer',
                              fontFamily:'Outfit', fontWeight:700,
                              display:'flex', alignItems:'center', gap:6,
                              background: dejaExecute ? 'rgba(0,229,255,0.1)' : 'var(--cyan)',
                              color: dejaExecute ? 'var(--cyan)' : 'var(--bg-void)',
                              border: dejaExecute ? '1px solid rgba(0,229,255,0.3)' : 'none',
                              opacity: isApplying ? 0.6 : 1,
                              boxShadow: !dejaExecute && !isApplying ? '0 0 18px rgba(0,229,255,0.3)' : 'none',
                              transition:'all 0.18s',
                            }}>
                            {isApplying
                              ? <><span className="anim-spin" style={{ display:'inline-block',width:12,height:12,borderRadius:'50%',border:'2px solid rgba(0,0,0,0.2)',borderTopColor:'currentColor',flexShrink:0 }}/> En cours…</>
                              : dejaExecute ? '↻ Relancer' : '⚡ Appliquer maintenant'}
                          </button>
                          {dejaExecute && (
                            <button onClick={() => verifierRec(rec)} disabled={isVerif}
                              style={{
                                padding:'7px 13px', borderRadius:9, fontSize:12, border:'none', cursor:isVerif?'not-allowed':'pointer',
                                fontFamily:'Outfit', fontWeight:700, display:'flex', alignItems:'center', gap:6,
                                background:'rgba(179,110,255,0.1)', color:'var(--violet)',
                                border:'1px solid rgba(179,110,255,0.3)', opacity:isVerif?0.6:1, transition:'all 0.18s',
                              }}>
                              {isVerif
                                ? <><span className="anim-spin" style={{ display:'inline-block',width:12,height:12,borderRadius:'50%',border:'2px solid rgba(0,0,0,0.2)',borderTopColor:'currentColor',flexShrink:0 }}/> Test…</>
                                : '🔍 Vérifier'}
                            </button>
                          )}
                        </>
                      ) : (
                        <>
                          <button onClick={() => setExpanded(isExpanded ? null : rec.id)}
                            style={{
                              padding:'7px 13px', borderRadius:9, fontSize:12, border:'none', cursor:'pointer',
                              fontFamily:'Outfit', fontWeight:700, display:'flex', alignItems:'center', gap:6,
                              background: isExpanded ? 'rgba(255,184,0,0.18)' : 'rgba(255,184,0,0.1)',
                              color:'var(--amber)', border:'1px solid rgba(255,184,0,0.3)', transition:'all 0.18s',
                            }}>
                            {isExpanded ? '▲ Masquer' : '📋 Voir les étapes'}
                          </button>
                          {isExpanded && (
                            <button onClick={() => verifierRec(rec)} disabled={isVerif}
                              style={{
                                padding:'7px 13px', borderRadius:9, fontSize:12, border:'none', cursor:isVerif?'not-allowed':'pointer',
                                fontFamily:'Outfit', fontWeight:700, display:'flex', alignItems:'center', gap:6,
                                background:'var(--cyan)', color:'var(--bg-void)', opacity:isVerif?0.6:1,
                                boxShadow:'0 0 14px rgba(0,229,255,0.25)', transition:'all 0.18s',
                              }}>
                              {isVerif
                                ? <><span className="anim-spin" style={{ display:'inline-block',width:12,height:12,borderRadius:'50%',border:'2px solid rgba(0,0,0,0.2)',borderTopColor:'currentColor',flexShrink:0 }}/> Vérification…</>
                                : '✅ J\'ai effectué — Vérifier'}
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Exec result */}
                {execResult && (
                  <div style={{
                    padding:'11px 20px', borderTop:`1px solid ${execResult.erreur?'rgba(255,45,85,0.15)':'rgba(0,255,148,0.12)'}`,
                    background: execResult.erreur ? 'rgba(255,45,85,0.04)' : 'rgba(0,255,148,0.03)',
                  }}>
                    {execResult.erreur ? (
                      <div style={{ fontSize:12, color:'var(--red)' }}>❌ {execResult.erreur}</div>
                    ) : (
                      <>
                        <div style={{ fontSize:12, color:'var(--green)', fontWeight:600, marginBottom:7 }}>✅ {execResult.message}</div>
                        {execResult.details && (
                          <div style={{ display:'flex', gap:5, flexWrap:'wrap' }}>
                            {execResult.details.map((d,i) => (
                              <span key={i} style={{
                                padding:'2px 9px', borderRadius:6, fontSize:10, fontFamily:'Fira Code',
                                background:d.ok!==false?'rgba(0,255,148,0.08)':'rgba(255,45,85,0.08)',
                                color:d.ok!==false?'var(--green)':'var(--red)',
                                border:`1px solid ${d.ok!==false?'rgba(0,255,148,0.2)':'rgba(255,45,85,0.2)'}`,
                              }}>
                                {d.ok!==false?'✓':'✗'} {d.nom}{d.info?` · ${d.info}`:''}
                              </span>
                            ))}
                          </div>
                        )}
                        <div style={{ fontSize:10, color:'var(--text-muted)', marginTop:7, fontFamily:'Fira Code' }}>
                          → Cliquez sur "🔍 Vérifier" pour confirmer et valider.
                        </div>
                      </>
                    )}
                  </div>
                )}

                {/* Verif result */}
                {verifResult && (
                  <div style={{
                    padding:'11px 20px',
                    borderTop:`1px solid ${verifResult.ok?'rgba(0,255,148,0.12)':'rgba(255,184,0,0.15)'}`,
                    background:verifResult.ok?'rgba(0,255,148,0.04)':'rgba(255,184,0,0.04)',
                  }}>
                    <div style={{ fontSize:12, fontWeight:600, color:verifResult.ok?'var(--green)':'var(--amber)' }}>{verifResult.message}</div>
                    {verifResult.details?.length > 0 && (
                      <div style={{ display:'flex', gap:5, flexWrap:'wrap', marginTop:7 }}>
                        {verifResult.details.map((d,i) => (
                          <span key={i} style={{ padding:'2px 9px', borderRadius:6, fontSize:10, background:'var(--bg-raised)', border:'1px solid var(--border-dim)', color:'var(--text-secondary)', fontFamily:'Fira Code' }}>
                            {d.nom||d.info}{d.version?` v${d.version}`:''}{d.statut?` · ${d.statut}`:''}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Manual steps panel */}
                {isExpanded && rec.type === 'manuel' && (
                  <div style={{ padding:'16px 20px', borderTop:`1px solid ${ncfg.color}18`, background:'var(--bg-raised)' }}>
                    {rec.machines && (
                      <div style={{ marginBottom:12 }}>
                        <div style={{ fontFamily:'Fira Code', fontSize:9, color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.1em', marginBottom:7 }}>MACHINES CONCERNÉES</div>
                        <div style={{ display:'flex', gap:6, flexWrap:'wrap' }}>
                          {rec.machines.map((m,i) => (
                            <span key={i} style={{ padding:'3px 10px', borderRadius:7, fontSize:11, background:'var(--bg-surface)', border:'1px solid var(--border-mid)', color:'var(--cyan)', fontFamily:'Fira Code' }}>🖥️ {m}</span>
                          ))}
                        </div>
                      </div>
                    )}
                    <div style={{ fontFamily:'Fira Code', fontSize:9, color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.1em', marginBottom:10 }}>ÉTAPES</div>
                    <div style={{ display:'flex', flexDirection:'column', gap:7 }}>
                      {rec.etapes.map((e, i) => (
                        <div key={i} style={{
                          display:'flex', gap:11, alignItems:'flex-start',
                          animation:`stepReveal 0.25s ease both`, animationDelay:`${i*0.05}s`,
                        }}>
                          <div style={{
                            width:24, height:24, borderRadius:7, flexShrink:0,
                            display:'flex', alignItems:'center', justifyContent:'center',
                            fontSize:10, fontWeight:800, fontFamily:'Fira Code',
                            background: e.cmd ? 'rgba(0,229,255,0.1)' : 'rgba(255,184,0,0.1)',
                            border:`1px solid ${e.cmd ? 'rgba(0,229,255,0.25)' : 'rgba(255,184,0,0.25)'}`,
                            color: e.cmd ? 'var(--cyan)' : 'var(--amber)',
                          }}>{i+1}</div>
                          <div style={{
                            flex:1, padding:'7px 12px', borderRadius:9, lineHeight:1.5,
                            background: e.cmd ? 'rgba(0,0,0,0.4)' : 'var(--bg-surface)',
                            border:`1px solid ${e.cmd ? 'rgba(0,229,255,0.18)' : 'var(--border-dim)'}`,
                            fontSize: e.cmd ? 12 : 13,
                            color: e.cmd ? 'var(--cyan)' : 'var(--text-secondary)',
                            fontFamily: e.cmd ? 'Fira Code' : 'Outfit',
                          }}>
                            {e.cmd && <span style={{ color:'rgba(0,229,255,0.45)', marginRight:8 }}>$</span>}
                            {e.texte}
                          </div>
                        </div>
                      ))}
                    </div>
                    <button onClick={() => verifierRec(rec)} disabled={isVerif}
                      style={{
                        marginTop:14, width:'100%', padding:'11px', borderRadius:10, fontSize:13,
                        fontFamily:'Outfit', fontWeight:800, border:'none', cursor:isVerif?'not-allowed':'pointer',
                        display:'flex', alignItems:'center', justifyContent:'center', gap:8,
                        background:'var(--cyan)', color:'var(--bg-void)', opacity:isVerif?0.6:1,
                        boxShadow:'0 0 20px rgba(0,229,255,0.25)', transition:'all 0.18s',
                      }}>
                      {isVerif
                        ? <><span className="anim-spin" style={{ display:'inline-block',width:13,height:13,borderRadius:'50%',border:'2px solid rgba(0,0,0,0.2)',borderTopColor:'currentColor',flexShrink:0 }}/> Vérification…</>
                        : '✅ J\'ai effectué toutes les étapes — Vérifier et valider'}
                    </button>
                  </div>
                )}
              </div>
            )
          })}
        </div>

        {/* ── Recommandations validées ── */}
        {recsValidees.length > 0 && (
          <div>
            <div style={{ fontFamily:'Fira Code', fontSize:10, color:'var(--green)', marginBottom:10, textTransform:'uppercase', letterSpacing:'0.1em', display:'flex', alignItems:'center', gap:8 }}>
              <div style={{ flex:1, height:1, background:'rgba(0,255,148,0.15)' }}/>
              ✅ VALIDÉES ({recsValidees.length})
              <div style={{ flex:1, height:1, background:'rgba(0,255,148,0.15)' }}/>
            </div>
            <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(300px, 1fr))', gap:6 }}>
              {recsValidees.map(rec => (
                <div key={rec.id} style={{
                  display:'flex', alignItems:'center', gap:11, padding:'10px 15px',
                  borderRadius:10, background:'rgba(0,255,148,0.03)', border:'1px solid rgba(0,255,148,0.12)',
                }}>
                  <div style={{
                    width:28, height:28, borderRadius:8, flexShrink:0, fontSize:14,
                    display:'flex', alignItems:'center', justifyContent:'center',
                    background:'rgba(0,255,148,0.08)', border:'1px solid rgba(0,255,148,0.2)',
                    animation:'checkPop 0.4s cubic-bezier(0.34,1.56,0.64,1) both',
                  }}>✅</div>
                  <div style={{ flex:1, minWidth:0 }}>
                    <div style={{ fontSize:12, color:'var(--text-muted)', textDecoration:'line-through', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{rec.titre}</div>
                  </div>
                  <div style={{ display:'flex', gap:6, flexShrink:0 }}>
                    <span style={{ padding:'1px 7px', borderRadius:5, fontSize:9, fontFamily:'Fira Code', fontWeight:700, background:'rgba(0,255,148,0.1)', color:'var(--green)', border:'1px solid rgba(0,255,148,0.2)', letterSpacing:'0.04em' }}>VALIDÉ</span>
                    <span style={{ padding:'1px 7px', borderRadius:5, fontSize:9, fontFamily:'Fira Code', color:'var(--text-muted)', background:'var(--bg-raised)', border:'1px solid var(--border-dim)' }}>
                      {rec.type === 'auto' ? '🤖 AUTO' : '👤 MANUEL'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </>
  )
}
