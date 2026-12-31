const db = require('../models/db')
const wazuhService = require('../wazuh/wazuhService')
const aiClient = require('../ai/aiClient')

let syncEnCours = false

function normaliser(raw) {
  const rule = raw.rule || {}
  const agent = raw.agent || {}
  const data = raw.data || {}
  return {
    wazuh_id: raw.id,
    timestamp: raw.timestamp ? new Date(raw.timestamp).toISOString() : new Date().toISOString(),
    agent_id: agent.id || '000', agent_name: agent.name || 'unknown', agent_ip: agent.ip || null,
    rule_id: String(rule.id || ''), rule_level: parseInt(rule.level) || 0,
    rule_description: rule.description || '', rule_groups: Array.isArray(rule.groups) ? rule.groups : [],
    full_log: raw.full_log || null, location: raw.location || null,
    decoder_name: raw.decoder?.name || null,
    src_ip: data.srcip || null, dst_ip: data.dstip || null,
    src_port: data.srcport ? parseInt(data.srcport) : null,
    dst_port: data.dstport ? parseInt(data.dstport) : null,
    protocol: data.protocol || null, action: data.action || null,
    firedtimes: rule.firedtimes || 1,
    data: data || {}, syscheck: raw.syscheck || {},
  }
}

async function synchroniser() {
  if (syncEnCours) return
  syncEnCours = true
  let nouvelles = 0
  try {
    const conn = await wazuhService.testerConnexion()
    if (!conn.connecte) { console.log('⚠️  Wazuh non disponible'); return }

    const response = await wazuhService.getAlertes(200)
    const brutes = response?.data?.affected_items || []

    // Fenêtre de déduplication : ne pas réimporter un même type d'alerte (rule_id+agent_id)
    // si une résolution a été faite récemment. Configurable via RESOLUTION_WINDOW_H (défaut: 4h)
    const RESOLUTION_WINDOW = Math.max(1, Math.min(168, parseInt(process.env.RESOLUTION_WINDOW_H || '4')))

    // Règles supprimées par l'équipe SOC (stockées dans system_settings)
    let suppressedRules = new Set()
    try {
      const suppRes = await db.query(`SELECT value FROM system_settings WHERE key='wazuh_suppressed_rules'`)
      if (suppRes.rows[0]?.value) suppressedRules = new Set(JSON.parse(suppRes.rows[0].value))
    } catch {}

    for (const raw of brutes) {
      try {
        // ── 1. Même alerte exacte déjà en base ? ──────────────────────────────
        const existe = await db.query(
          'SELECT id, statut FROM alertes WHERE wazuh_id=$1',
          [raw.id]
        )
        if (existe.rows.length > 0) continue   // existe (résolue ou non) → ignorer

        // ── 2. Même type de menace sur même machine, résolue récemment ? ──────
        // Wazuh génère de nouveaux IDs à chaque scan ; ce filtre empêche les
        // alertes "fantômes" de réapparaître après résolution pendant RESOLUTION_WINDOW heures.
        const alerte = normaliser(raw)

        // Règle supprimée par l'équipe SOC → auto-ignorer sans analyser
        if (alerte.rule_id && suppressedRules.has(alerte.rule_id)) continue

        if (alerte.rule_id && alerte.agent_id) {
          const dejaResolu = await db.query(
            `SELECT id FROM alertes
             WHERE rule_id=$1 AND agent_id=$2
               AND statut IN ('resolue','ignoree')
               AND created_at > NOW() - INTERVAL '1 hour' * $3
             LIMIT 1`,
            [alerte.rule_id, alerte.agent_id, RESOLUTION_WINDOW]
          )
          if (dejaResolu.rows.length > 0) continue
        }

        // ── 3. Nouvelle alerte → Analyser et insérer ────────────────────────
        const analyse = await aiClient.analyser(alerte)

        await db.query(`
          INSERT INTO alertes (
            wazuh_id, timestamp, agent_id, agent_name, agent_ip,
            rule_id, rule_level, rule_description, rule_groups,
            full_log, location, decoder_name,
            src_ip, dst_ip, src_port, dst_port, protocol, action,
            firedtimes, data, syscheck,
            score_risque, severite, priorite, categorie, type_menace,
            faux_positif, raison_fp,
            message_humain, niveau_humain, niveau_badge, niveau_couleur,
            niveau_description, recommandation, actions_suggerees,
            raisons_score, confiance,
            statut
          ) VALUES (
            $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,
            $13,$14,$15,$16,$17,$18,$19,$20,$21,
            $22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33,$34,$35,$36,$37,
            'nouvelle'
          )
          ON CONFLICT (wazuh_id) DO NOTHING
        `, [
          alerte.wazuh_id, alerte.timestamp, alerte.agent_id, alerte.agent_name, alerte.agent_ip,
          alerte.rule_id, alerte.rule_level, alerte.rule_description, alerte.rule_groups,
          alerte.full_log, alerte.location, alerte.decoder_name,
          alerte.src_ip, alerte.dst_ip, alerte.src_port, alerte.dst_port,
          alerte.protocol, alerte.action,
          alerte.firedtimes || 1,
          JSON.stringify(alerte.data), JSON.stringify(alerte.syscheck),
          analyse.risk_score, analyse.severity, analyse.severity, analyse.category,
          analyse.threat_type, analyse.is_false_positive, analyse.false_positive_reason,
          analyse.human_message, analyse.level_label, analyse.level_badge,
          analyse.level_color, analyse.level_description, analyse.recommendation,
          JSON.stringify(analyse.actions), analyse.reasons || [],
          parseFloat(analyse.confidence) || 0,
        ])
        nouvelles++

        // Broadcast WebSocket si critique
        if (analyse.severity === 'critique' && !analyse.is_false_positive && global.broadcast) {
          global.broadcast({ type: 'ALERTE_CRITIQUE', alerte: { ...alerte, ...analyse } })
        }

      } catch (e) {
        if (!e.message?.includes('unique')) console.error('Erreur alerte:', e.message)
      }
    }

    await syncAgents()

    if (nouvelles > 0) {
      console.log(`🔄 Sync: +${nouvelles} alertes enrichies par IA`)
      // Notifier tous les clients connectés → mise à jour immédiate sans polling
      if (global.broadcast) {
        global.broadcast({ type: 'SYNC_COMPLETE', nouvelles, timestamp: new Date().toISOString() })
      }
    }

  } catch (e) {
    console.error('❌ Erreur sync:', e.message)
  } finally { syncEnCours = false }
}

async function syncAgents() {
  try {
    const res = await wazuhService.getAgents()
    const agents = res?.data?.affected_items || []
    for (const a of agents) {
      await db.query(`
        INSERT INTO agents (wazuh_agent_id, nom, ip, os, statut, version, derniere_activite)
        VALUES ($1,$2,$3,$4,$5,$6,$7)
        ON CONFLICT (wazuh_agent_id) DO UPDATE SET
          nom=$2, ip=$3, statut=$5, version=$6, derniere_activite=$7
      `, [
        a.id, a.name || 'unknown', a.ip || null,
        a.os?.platform || 'unknown',
        a.status === 'active' ? 'actif' : 'inactif',
        a.version || null,
        a.lastKeepAlive ? new Date(a.lastKeepAlive).toISOString() : new Date().toISOString()
      ])
    }
  } catch (e) {
    if (!e.message?.includes('401')) console.error('Erreur sync agents:', e.message)
  }
}

module.exports = { synchroniser }
