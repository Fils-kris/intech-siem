/**
 * retentionService.js — Politique de rétention automatique des données
 *
 * Planifié quotidiennement à 03:00 (cron dans app.js).
 * Peut aussi être déclenché manuellement via POST /settings/retention.
 *
 * Règles configurables via .env :
 *   RETENTION_ALERTES_RESOLUES_J  = 90   (jours)
 *   RETENTION_ALERTES_IGNOREES_J  = 30
 *   RETENTION_AUDIT_LOGS_J        = 365
 *   RETENTION_INCIDENTS_J         = 730  (incidents résolus uniquement)
 *   RETENTION_ACTIONS_AGENTS_J    = 180
 */

const db = require('../models/db')

function getConfig() {
  return {
    alertes_resolues:  parseInt(process.env.RETENTION_ALERTES_RESOLUES_J || '90'),
    alertes_ignorees:  parseInt(process.env.RETENTION_ALERTES_IGNOREES_J || '30'),
    audit_logs:        parseInt(process.env.RETENTION_AUDIT_LOGS_J       || '365'),
    incidents:         parseInt(process.env.RETENTION_INCIDENTS_J        || '730'),
    actions_agents:    parseInt(process.env.RETENTION_ACTIONS_AGENTS_J   || '180'),
  }
}

async function purgerAlertesResolues(joursMax) {
  const { rowCount } = await db.query(
    `DELETE FROM alertes
     WHERE statut     = 'resolue'
       AND created_at < NOW() - ($1 * INTERVAL '1 day')`,
    [joursMax]
  )
  return rowCount
}

async function purgerAlertesIgnorees(joursMax) {
  const { rowCount } = await db.query(
    `DELETE FROM alertes
     WHERE statut     = 'ignoree'
       AND created_at < NOW() - ($1 * INTERVAL '1 day')`,
    [joursMax]
  )
  return rowCount
}

async function purgerAuditLogs(joursMax) {
  const { rowCount } = await db.query(
    `DELETE FROM audit_logs
     WHERE created_at < NOW() - ($1 * INTERVAL '1 day')`,
    [joursMax]
  )
  return rowCount
}

async function purgerIncidents(joursMax) {
  const { rowCount } = await db.query(
    `DELETE FROM incidents
     WHERE statut     = 'resolu'
       AND created_at < NOW() - ($1 * INTERVAL '1 day')`,
    [joursMax]
  )
  return rowCount
}

async function purgerActionsAgents(joursMax) {
  const { rowCount } = await db.query(
    `DELETE FROM actions_agents
     WHERE created_at < NOW() - ($1 * INTERVAL '1 day')`,
    [joursMax]
  )
  return rowCount
}

// ── Compter les enregistrements éligibles à la purge (pour le rapport) ─────────
async function compterEligibles() {
  const cfg = getConfig()
  const [ar, ai, al, inc, aa] = await Promise.all([
    db.query(`SELECT COUNT(*) n FROM alertes   WHERE statut='resolue' AND created_at < NOW() - ($1*INTERVAL '1 day')`, [cfg.alertes_resolues]),
    db.query(`SELECT COUNT(*) n FROM alertes   WHERE statut='ignoree' AND created_at < NOW() - ($1*INTERVAL '1 day')`, [cfg.alertes_ignorees]),
    db.query(`SELECT COUNT(*) n FROM audit_logs WHERE created_at      < NOW() - ($1*INTERVAL '1 day')`,                [cfg.audit_logs]),
    db.query(`SELECT COUNT(*) n FROM incidents  WHERE statut='resolu' AND created_at < NOW() - ($1*INTERVAL '1 day')`, [cfg.incidents]),
    db.query(`SELECT COUNT(*) n FROM actions_agents WHERE created_at  < NOW() - ($1*INTERVAL '1 day')`,                [cfg.actions_agents]),
  ])
  return {
    alertes_resolues: parseInt(ar.rows[0].n),
    alertes_ignorees: parseInt(ai.rows[0].n),
    audit_logs:       parseInt(al.rows[0].n),
    incidents:        parseInt(inc.rows[0].n),
    actions_agents:   parseInt(aa.rows[0].n),
  }
}

// ── Exécution complète ─────────────────────────────────────────────────────────
async function appliquerRetention() {
  const cfg = getConfig()
  const stats = { timestamp: new Date().toISOString(), config: cfg }

  const fns = [
    ['alertes_resolues', () => purgerAlertesResolues(cfg.alertes_resolues)],
    ['alertes_ignorees', () => purgerAlertesIgnorees(cfg.alertes_ignorees)],
    ['audit_logs',       () => purgerAuditLogs(cfg.audit_logs)],
    ['incidents',        () => purgerIncidents(cfg.incidents)],
    ['actions_agents',   () => purgerActionsAgents(cfg.actions_agents)],
  ]

  for (const [key, fn] of fns) {
    try   { stats[key] = await fn() }
    catch (e) { stats[key] = 0; console.error(`[Retention] Erreur ${key}:`, e.message) }
  }

  const total = fns.reduce((s, [k]) => s + (typeof stats[k] === 'number' ? stats[k] : 0), 0)
  stats.total = total

  if (total > 0) {
    console.log(`🗑  Rétention — ${total} enreg. supprimés (résolues:${stats.alertes_resolues} ignorées:${stats.alertes_ignorees} logs:${stats.audit_logs} incidents:${stats.incidents})`)
  }

  return stats
}

module.exports = { appliquerRetention, compterEligibles, getConfig }
