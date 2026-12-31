/**
 * triageService.js — Auto-triage IA du backlog d'alertes
 *
 * 3 phases d'optimisation du backlog SOC :
 *   1. Auto-ignore   : score < SEUIL% + confiance IA > MIN → ignoree + faux_positif
 *   2. Déduplication : même règle+agent, burst > N en 10 min → garder 2, ignorer le reste
 *   3. Périmées      : moyenne/faible non traitées depuis > STALE_H → en_cours
 *
 * Règle de sécurité absolue : critique et elevee ne sont JAMAIS auto-ignorées.
 */

const db = require('../models/db')

const SEUIL_IGNORE  = parseInt(process.env.TRIAGE_SEUIL_IGNORE || '30')   // score < 30% → ignore
const CONFIANCE_MIN = parseFloat(process.env.TRIAGE_CONFIANCE  || '0.60') // confiance IA min
const BURST_SEUIL   = parseInt(process.env.TRIAGE_BURST_SEUIL  || '5')    // burst > 5 / 10 min
const STALE_H       = parseInt(process.env.TRIAGE_STALE_H      || '24')   // heures avant périmé
const BATCH_SIZE    = parseInt(process.env.TRIAGE_BATCH_SIZE   || '1000') // max alertes/phase

let triageEnCours = false

async function trier() {
  if (triageEnCours) return { skipped: true }
  triageEnCours = true

  const stats = {
    auto_ignores:  0,
    deduplication: 0,
    perimes:       0,
    erreur:        null,
    timestamp:     new Date().toISOString(),
    seuil_score:   SEUIL_IGNORE,
    seuil_burst:   BURST_SEUIL,
    stale_h:       STALE_H,
  }

  try {
    // ── Phase 1 : Auto-ignore — faux positifs détectés par l'IA ────────────
    // Conditions cumulées :
    //   • statut = 'nouvelle' (jamais traitée)
    //   • score_risque < SEUIL_IGNORE (peu dangereuse)
    //   • confiance >= CONFIANCE_MIN (l'IA est sûre de son analyse)
    //   • severite NOT IN critique/elevee (jamais auto-ignorer les graves)
    // PostgreSQL n'accepte pas LIMIT dans UPDATE → sous-select obligatoire
    // ${SEUIL_IGNORE} = interpolation JS (entier connu, pas d'injection possible)
    const { rowCount: ign } = await db.query(`
      UPDATE alertes
         SET statut       = 'ignoree',
             faux_positif = true,
             raison_fp    = CONCAT(
               'Auto-triage IA — score faible (',
               COALESCE(score_risque::int::text, '?'),
               '% < ${SEUIL_IGNORE}%) · confiance ',
               ROUND(COALESCE(confiance, 0) * 100)::text,
               '%'
             )
       WHERE id IN (
         SELECT id FROM alertes
          WHERE statut       = 'nouvelle'
            AND faux_positif = false
            AND (score_risque < $1 OR score_risque IS NULL)
            AND COALESCE(confiance, 0) >= $2
            AND severite NOT IN ('critique', 'elevee')
          LIMIT $3
       )
    `, [SEUIL_IGNORE, CONFIANCE_MIN, BATCH_SIZE])
    stats.auto_ignores = ign

    // ── Phase 2 : Déduplication burst ───────────────────────────────────────
    // Même règle Wazuh, même agent, > BURST_SEUIL occurrences en 10 minutes
    // → garder les 2 plus récentes, marquer le reste comme burst dédupliqué.
    const { rows: bursts } = await db.query(`
      SELECT rule_id, agent_id,
             COUNT(*) AS nb,
             ARRAY_AGG(id ORDER BY timestamp DESC) AS ids
        FROM alertes
       WHERE statut    = 'nouvelle'
         AND timestamp > NOW() - INTERVAL '10 minutes'
         AND rule_id IS NOT NULL AND rule_id <> ''
       GROUP BY rule_id, agent_id
      HAVING COUNT(*) > $1
    `, [BURST_SEUIL])

    let dedup = 0
    for (const burst of bursts) {
      const toIgnore = burst.ids.slice(2) // garder les 2 plus récentes
      if (toIgnore.length === 0) continue
      const { rowCount } = await db.query(`
        UPDATE alertes
           SET statut       = 'ignoree',
               faux_positif = true,
               raison_fp    = $1
         WHERE id      = ANY($2::int[])
           AND statut  = 'nouvelle'
      `, [
        `Auto-triage IA — burst (${burst.nb} déclenchements/10 min, règle ${burst.rule_id})`,
        toIgnore,
      ])
      dedup += rowCount
    }
    stats.deduplication = dedup

    // ── Phase 3 : Alertes périmées moyenne/faible → en_cours ────────────────
    // Alertes restées en "nouvelle" depuis plus de STALE_H heures sans traitement.
    // On les passe en "en_cours" pour qu'elles apparaissent dans la file de travail
    // du SOC lors du prochain triage manuel.
    const { rowCount: stale } = await db.query(`
      UPDATE alertes
         SET statut = 'en_cours'
       WHERE id IN (
         SELECT id FROM alertes
          WHERE statut   = 'nouvelle'
            AND severite NOT IN ('critique', 'elevee')
            AND timestamp < NOW() - (INTERVAL '1 hour' * $1)
          LIMIT $2
       )
    `, [STALE_H, BATCH_SIZE])
    stats.perimes = stale

    // ── Log & broadcast ──────────────────────────────────────────────────────
    const total = stats.auto_ignores + stats.deduplication + stats.perimes
    if (total > 0) {
      console.log(
        `🧹 Triage IA — ${stats.auto_ignores} ignorées · ` +
        `${stats.deduplication} dédupliquées · ${stats.perimes} périmées`
      )
      if (global.broadcast) global.broadcast({ type: 'TRIAGE_COMPLETE', stats })
    }

  } catch (e) {
    console.error('[TriageService] Erreur:', e.message)
    stats.erreur = e.message
  } finally {
    triageEnCours = false
  }

  return stats
}

module.exports = { trier }
