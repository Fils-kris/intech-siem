/**
 * noiseReductionService.js — Réduction du bruit et des faux positifs
 *
 * 4 optimisations indépendantes, applicables manuellement ou via cron :
 *   1. score_ia      — auto-ignorer alertes avec score IA < SEUIL_BRUIT%
 *   2. whitelist     — ignorer les alertes dont l'IP source est dans WHITELIST_IPS
 *   3. dedup_host    — dédupliquer par hôte sur fenêtre DEDUP_HOST_WINDOW_MIN min
 *   4. correlation   — ignorer alertes isolées (< CORR_MIN règles distinctes en CORR_SEC s)
 *
 * Règle de sécurité absolue : critique et elevee ne sont JAMAIS auto-ignorées.
 */

const db = require('../models/db')

const BATCH         = parseInt(process.env.TRIAGE_BATCH_SIZE       || '2000')
const SEUIL_BRUIT   = parseInt(process.env.NOISE_SCORE_SEUIL       || '20')
const WHITELIST_RAW =          process.env.WHITELIST_IPS            || '192.168.10.'
const DEDUP_WIN_MIN = parseInt(process.env.DEDUP_HOST_WINDOW_MIN   || '15')
const DEDUP_SEUIL   = parseInt(process.env.DEDUP_HOST_SEUIL        || '5')
const CORR_MIN      = parseInt(process.env.CORRELATION_RULES_MIN   || '3')
const CORR_SEC      = parseInt(process.env.CORRELATION_WINDOW_SEC  || '60')

// ── 1. Seuil de score IA ──────────────────────────────────────────────────────
async function optimiserScoreIA() {
  const { rowCount } = await db.query(`
    UPDATE alertes
       SET statut       = 'ignoree',
           faux_positif = true,
           raison_fp    = CONCAT(
             'Bruit réseau — score IA faible (',
             COALESCE(score_risque::int::text, '0'),
             '% < ${SEUIL_BRUIT}%)'
           )
     WHERE id IN (
       SELECT id FROM alertes
        WHERE statut       = 'nouvelle'
          AND faux_positif = false
          AND (score_risque < $1 OR score_risque IS NULL)
          AND severite NOT IN ('critique', 'elevee')
        ORDER BY timestamp
        LIMIT $2
     )
  `, [SEUIL_BRUIT, BATCH])
  return rowCount
}

// ── 2. Whitelist IPs internes ─────────────────────────────────────────────────
async function optimiserWhitelist() {
  const patterns = WHITELIST_RAW.split(',').map(p => p.trim()).filter(Boolean)
  let total = 0

  for (const pattern of patterns) {
    const likePattern = pattern.endsWith('.') ? `${pattern}%` : pattern
    const { rowCount } = await db.query(`
      UPDATE alertes
         SET statut       = 'ignoree',
             faux_positif = true,
             raison_fp    = $1
       WHERE id IN (
         SELECT id FROM alertes
          WHERE statut       = 'nouvelle'
            AND faux_positif = false
            AND severite NOT IN ('critique', 'elevee')
            AND src_ip LIKE $2
          LIMIT $3
       )
    `, [
      `IP source whitelistée (réseau interne ${pattern})`,
      likePattern,
      BATCH,
    ])
    total += rowCount
  }
  return total
}

// ── 3. Déduplication renforcée par hôte ──────────────────────────────────────
async function optimiserDedupHost() {
  const { rows: groups } = await db.query(`
    SELECT agent_name,
           COUNT(*)                              AS nb,
           ARRAY_AGG(id ORDER BY timestamp DESC) AS ids
      FROM alertes
     WHERE statut       = 'nouvelle'
       AND faux_positif = false
       AND severite     NOT IN ('critique', 'elevee')
       AND timestamp    > NOW() - ($1 * INTERVAL '1 minute')
       AND agent_name IS NOT NULL AND agent_name <> ''
     GROUP BY agent_name
    HAVING COUNT(*) > $2
  `, [DEDUP_WIN_MIN, DEDUP_SEUIL])

  let total = 0
  for (const g of groups) {
    const toIgnore = g.ids.slice(2)   // conserver les 2 plus récentes par hôte
    if (!toIgnore.length) continue
    const { rowCount } = await db.query(`
      UPDATE alertes
         SET statut       = 'ignoree',
             faux_positif = true,
             raison_fp    = $1
       WHERE id     = ANY($2::int[])
         AND statut = 'nouvelle'
    `, [
      `Déduplication hôte — ${g.nb} alertes/${DEDUP_WIN_MIN} min sur ${g.agent_name}`,
      toIgnore,
    ])
    total += rowCount
  }
  return total
}

// ── 4. Corrélation multi-règles ───────────────────────────────────────────────
async function optimiserCorrelation() {
  // Ignorer les alertes récentes dont l'agent n'a pas déclenché
  // au moins CORR_MIN règles Wazuh distinctes dans la fenêtre CORR_SEC secondes.
  // Logique : une alerte isolée est presque toujours du bruit ;
  //           une chaîne de règles distinctes signale une vraie attaque.
  const { rows: isolated } = await db.query(`
    SELECT a.id
      FROM alertes a
     WHERE a.statut       = 'nouvelle'
       AND a.faux_positif = false
       AND a.severite     NOT IN ('critique', 'elevee')
       AND a.timestamp    > NOW() - ($1 * INTERVAL '1 second')
       AND a.agent_name IS NOT NULL
       AND (
         SELECT COUNT(DISTINCT a2.rule_id)
           FROM alertes a2
          WHERE a2.agent_name = a.agent_name
            AND a2.timestamp  > NOW() - ($1 * INTERVAL '1 second')
            AND a2.rule_id IS NOT NULL AND a2.rule_id <> ''
       ) < $2
     LIMIT $3
  `, [CORR_SEC, CORR_MIN, BATCH])

  if (!isolated.length) return 0
  const ids = isolated.map(r => r.id)
  const { rowCount } = await db.query(`
    UPDATE alertes
       SET statut       = 'ignoree',
           faux_positif = true,
           raison_fp    = $1
     WHERE id     = ANY($2::int[])
       AND statut = 'nouvelle'
  `, [
    `Corrélation insuffisante — alerte isolée (< ${CORR_MIN} règles Wazuh distinctes en ${CORR_SEC}s)`,
    ids,
  ])
  return rowCount
}

// ── Appliquer une ou plusieurs optimisations ──────────────────────────────────
async function appliquer(liste = ['score_ia', 'whitelist', 'dedup_host', 'correlation']) {
  const stats = {}
  const fns = {
    score_ia:    optimiserScoreIA,
    whitelist:   optimiserWhitelist,
    dedup_host:  optimiserDedupHost,
    correlation: optimiserCorrelation,
  }
  for (const key of liste) {
    if (!fns[key]) continue
    try   { stats[key] = await fns[key]() }
    catch (e) { stats[key] = { erreur: e.message } }
  }
  const total = Object.values(stats).reduce((s, v) => s + (typeof v === 'number' ? v : 0), 0)
  return { stats, total }
}

module.exports = { appliquer, optimiserScoreIA, optimiserWhitelist, optimiserDedupHost, optimiserCorrelation }
