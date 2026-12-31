/**
 * agentMonitor.js — Surveillance d'état des agents en temps réel
 *
 * Interroge l'API Wazuh toutes les CHECK_INTERVAL_MS (7s par défaut).
 * Dès qu'un agent change de statut (actif ↔ inactif), le changement est :
 *   1. appliqué immédiatement en base de données
 *   2. broadcasté via WebSocket → mise à jour instantanée du frontend
 *
 * Ce service est indépendant du syncService (30s) : il est léger et
 * ne traite QUE les changements de statut, pas les alertes.
 */

const db            = require('../models/db')
const wazuhService  = require('../wazuh/wazuhService')

const CHECK_INTERVAL_MS = parseInt(process.env.AGENT_CHECK_INTERVAL_MS) || 7000

// Map wazuh_agent_id → 'actif' | 'inactif'
// Initialisée depuis la DB au démarrage, maintenue en mémoire ensuite.
const statusMap = new Map()

let initialized  = false
let running      = false
let wazuhErrCount = 0   // compte les erreurs consécutives pour limiter les logs

// ── Initialisation depuis la DB ───────────────────────────────────────────────
async function init() {
  try {
    const { rows } = await db.query('SELECT wazuh_agent_id, statut, nom, ip FROM agents')
    for (const row of rows) {
      statusMap.set(row.wazuh_agent_id, row.statut)
    }
    initialized = true
    console.log(`👁  AgentMonitor prêt — ${statusMap.size} agent(s) surveillé(s) (intervalle: ${CHECK_INTERVAL_MS}ms)`)
  } catch (e) {
    console.error('[AgentMonitor] Init DB error:', e.message)
  }
}

// ── Boucle de vérification ────────────────────────────────────────────────────
async function verifierEtats() {
  if (!initialized || running) return
  running = true

  try {
    // Appel léger Wazuh — uniquement les champs nécessaires
    const res    = await wazuhService.getAgentsStatus()
    const agents = res?.data?.affected_items || []
    if (agents.length === 0) { wazuhErrCount = 0; return }

    wazuhErrCount = 0  // reset compteur d'erreurs si succès

    const changes = []

    for (const a of agents) {
      const wid      = String(a.id)
      const nouveau  = a.status === 'active' ? 'actif' : 'inactif'
      const ancien   = statusMap.get(wid)

      // Cas 1 : nouvel agent découvert → ajouter à la map sans broadcast
      if (ancien === undefined) {
        statusMap.set(wid, nouveau)
        continue
      }

      // Cas 2 : changement détecté
      if (ancien !== nouveau) {
        statusMap.set(wid, nouveau)

        // Mettre à jour la DB immédiatement
        await db.query(
          `UPDATE agents
              SET statut = $1,
                  derniere_activite = NOW()
            WHERE wazuh_agent_id = $2`,
          [nouveau, wid]
        )

        // Récupérer les données complètes de l'agent pour le broadcast
        const { rows } = await db.query(
          'SELECT * FROM agents WHERE wazuh_agent_id = $1',
          [wid]
        )

        changes.push({
          wazuh_agent_id : wid,
          ancien,
          nouveau,
          agent          : rows[0] || { wazuh_agent_id: wid, nom: a.name, ip: a.ip },
          timestamp      : new Date().toISOString(),
        })

        const icone = nouveau === 'actif' ? '🟢' : '🔴'
        console.log(`${icone} Agent ${a.name} (${wid}): ${ancien} → ${nouveau}`)
      }
    }

    // Broadcast chaque changement individuellement pour une réactivité maximale
    if (changes.length > 0 && global.broadcast) {
      for (const change of changes) {
        global.broadcast({
          type           : 'AGENT_STATUS_CHANGE',
          wazuh_agent_id : change.wazuh_agent_id,
          ancien         : change.ancien,
          nouveau        : change.nouveau,
          agent          : change.agent,
          timestamp      : change.timestamp,
        })
      }
    }

  } catch (e) {
    wazuhErrCount++
    // Logger seulement la 1ère erreur puis toutes les 10 pour éviter le spam
    if (wazuhErrCount === 1 || wazuhErrCount % 10 === 0) {
      if (!e.message?.includes('401') && !e.message?.includes('ECONNREFUSED')) {
        console.error(`[AgentMonitor] Erreur vérification (x${wazuhErrCount}): ${e.message}`)
      }
    }
  } finally {
    running = false
  }
}

// ── Démarrage du moniteur ─────────────────────────────────────────────────────
async function demarrer() {
  await init()
  // Première vérification immédiate après initialisation
  await verifierEtats()
  // Puis toutes les CHECK_INTERVAL_MS
  setInterval(verifierEtats, CHECK_INTERVAL_MS)
}

module.exports = { demarrer, verifierEtats }
