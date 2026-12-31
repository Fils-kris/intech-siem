const r = require('express').Router()
const db = require('../models/db')
const auth = require('../middleware/auth')
const wazuh = require('../wazuh/wazuhService')
const ai = require('../ai/aiClient')

// Requête SQL sécurisée : retourne fallback au lieu de propager l'exception
async function safe(fn, fallback) {
  try { return await fn() } catch (e) {
    console.warn('[dashboard] requête échouée —', e.message)
    return fallback
  }
}

r.get('/overview', auth, async (req, res) => {
  const ALERTES_ZERO = { total:0, nouvelles:0, critiques:0, faux_positifs:0, dernieres_24h:0 }
  const INCIDENTS_ZERO = { total:0, ouverts:0, en_cours:0 }
  const AGENTS_ZERO = { total:0, actifs:0, isoles:0 }

  const [alertes, incidents, agents, evolution, topMenaces, parType, wazuhStatus, aiStatus] =
    await Promise.all([
      safe(() => db.query(`
        SELECT COUNT(*)::int total,
          COUNT(*) FILTER (WHERE statut='nouvelle'  AND faux_positif=false)::int nouvelles,
          COUNT(*) FILTER (WHERE severite='critique' AND faux_positif=false)::int critiques,
          COUNT(*) FILTER (WHERE faux_positif=true)::int faux_positifs,
          COUNT(*) FILTER (WHERE created_at > NOW()-INTERVAL '24h' AND faux_positif=false)::int dernieres_24h
        FROM alertes
      `).then(r => r.rows[0]), ALERTES_ZERO),

      safe(() => db.query(`
        SELECT COUNT(*)::int total,
          COUNT(*) FILTER (WHERE statut='ouvert')::int ouverts,
          COUNT(*) FILTER (WHERE statut='en_cours')::int en_cours
        FROM incidents
      `).then(r => r.rows[0]), INCIDENTS_ZERO),

      safe(() => db.query(`
        SELECT COUNT(*)::int total,
          COUNT(*) FILTER (WHERE statut='actif')::int actifs,
          COUNT(*) FILTER (WHERE statut_securite='isole')::int isoles
        FROM agents
      `).then(r => r.rows[0]), AGENTS_ZERO),

      safe(() => db.query(`
        SELECT DATE_TRUNC('hour', timestamp) heure,
          COUNT(*)::int count,
          COUNT(*) FILTER (WHERE severite='critique')::int critiques
        FROM alertes
        WHERE timestamp > NOW()-INTERVAL '24h' AND faux_positif=false
        GROUP BY heure ORDER BY heure
      `).then(r => r.rows), []),

      safe(() => db.query(`
        SELECT COALESCE(message_humain, type_menace, 'Inconnu') AS message_humain,
          COUNT(*)::int count, MAX(score_risque) score_max
        FROM alertes WHERE faux_positif=false
        GROUP BY message_humain, type_menace ORDER BY count DESC LIMIT 8
      `).then(r => r.rows), []),

      safe(() => db.query(`
        SELECT COALESCE(type_menace, 'inconnu') type_menace, COUNT(*)::int count
        FROM alertes WHERE faux_positif=false
        GROUP BY type_menace ORDER BY count DESC
      `).then(r => r.rows), []),

      safe(() => wazuh.testerConnexion(), { connecte: false }),
      safe(() => ai.testerConnexion(),    { connecte: false }),
    ])

  res.json({
    alertes, incidents, agents,
    evolution, topMenaces, parType,
    wazuh: wazuhStatus, aiEngine: aiStatus,
  })
})
module.exports = r
