const axios = require('axios')
require('dotenv').config()

const aiApi = axios.create({
  baseURL: process.env.AI_ENGINE_URL || 'http://localhost:8000',
  timeout: 10000,
  headers: process.env.AI_ENGINE_API_KEY
    ? { 'X-API-Key': process.env.AI_ENGINE_API_KEY }
    : {},
})

module.exports = {
  async analyser(alerte) {
    try {
      const res = await aiApi.post('/analyze', {
        rule_id: String(alerte.rule_id || ''),
        rule_level: parseInt(alerte.rule_level) || 0,
        rule_description: alerte.rule_description || '',
        rule_groups: alerte.rule_groups || [],
        agent_name: alerte.agent_name || '',
        agent_ip: alerte.agent_ip || null,
        src_ip: alerte.src_ip || null,
        full_log: alerte.full_log || null,
        firedtimes: alerte.firedtimes || 1,
        location: alerte.location || null,
        decoder_name: alerte.decoder_name || null,
        data: alerte.data || {},
        syscheck: alerte.syscheck || {},
      })
      return res.data
    } catch {
      // Fallback si AI Engine indisponible
      return this._fallback(alerte)
    }
  },
  _fallback(a) {
    const l = parseInt(a.rule_level) || 0
    const score = Math.min(l * 7, 100)
    const sev = score >= 80 ? 'critique' : score >= 60 ? 'elevee' : score >= 30 ? 'moyenne' : 'faible'
    const badges = { 0:'Normal',1:'Normal',2:'Normal',3:'Mineur',4:'Mineur',5:'Modéré',6:'Modéré',7:'Attention',8:'Sérieux',9:'Sérieux',10:'Danger',11:'Danger',12:'Critique',13:'Critique',14:'Critique',15:'Critique' }
    return {
      risk_score: score, severity: sev, category: 'general', is_false_positive: l <= 2,
      false_positive_reason: l <= 2 ? 'Niveau bas — activité normale' : null,
      threat_type: 'general',
      recommendation: 'Surveiller cet événement',
      actions: [{ id:'surveiller', label:'Surveiller', icone:'👁', auto:false }],
      auto_actions: [],
      human_message: `${a.rule_description || 'Événement système'} sur ${a.agent_name || 'agent inconnu'}`,
      level_label: 'Événement système', level_color: '#475569',
      level_badge: badges[Math.min(l,15)] || 'Normal',
      level_description: 'Analyse locale (AI Engine indisponible)',
      confidence: 50, reasons: [`Niveau Wazuh: ${l}`],
    }
  },
  async testerConnexion() {
    try { await aiApi.get('/health'); return { connecte: true } }
    catch { return { connecte: false } }
  }
}
