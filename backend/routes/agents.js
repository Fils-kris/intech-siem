const r      = require('express').Router()
const db     = require('../models/db')
const auth   = require('../middleware/auth')
const rbac   = require('../middleware/rbac')
const bcrypt = require('bcryptjs')

// Actions réservées superviseur + admin (modérées)
const ACTIONS_SUPERVISEUR = new Set(['surveiller', 'retirer_surveillance', 'reponse_active', 'purger_sessions', 'forcer_pwd', 'degeler', 'analyser'])
// Actions réservées admin uniquement (destructives / irréversibles)
const ACTIONS_ADMIN       = new Set(['isoler', 'reintegrer', 'bloquer_ip', 'geler', 'quarantaine'])

// ── GET /agents ───────────────────────────────────────────
r.get('/', auth, async (req, res) => {
  try {
    const result = await db.query(`
      SELECT
        a.id, a.nom, a.ip, a.os, a.statut, a.version,
        a.wazuh_agent_id, a.derniere_activite, a.created_at,
        COALESCE(a.statut_securite, 'normal')  AS statut_securite,
        COALESCE(a.score_sante, 100)            AS score_sante,
        COALESCE(a.notes_securite, '')          AS notes_securite,
        a.date_isolation, a.date_gel,
        COUNT(al.id)                            AS nb_alertes,
        COUNT(al.id) FILTER (
          WHERE al.severite='critique'
          AND al.statut NOT IN ('resolue','ignoree')
        ) AS alertes_critiques,
        COUNT(al.id) FILTER (WHERE al.statut='nouvelle')   AS alertes_nouvelles,
        MAX(al.timestamp)                       AS derniere_alerte
      FROM agents a
      LEFT JOIN alertes al
        ON al.agent_name = a.nom
        AND al.faux_positif = false
      GROUP BY
        a.id, a.nom, a.ip, a.os, a.statut, a.version,
        a.wazuh_agent_id, a.derniere_activite, a.created_at,
        a.statut_securite, a.score_sante, a.notes_securite,
        a.date_isolation, a.date_gel
      ORDER BY COUNT(al.id) DESC NULLS LAST
    `)
    res.json(result.rows)
  } catch (e) {
    console.error('Agents GET error:', e.message)
    res.status(500).json({ erreur: 'Erreur interne du serveur' })
  }
})

// ── GET /agents/:id ───────────────────────────────────────
r.get('/:id', auth, async (req, res) => {
  try {
    const [agent, alertes, actions] = await Promise.all([
      db.query('SELECT * FROM agents WHERE id=$1', [req.params.id]),
      db.query(`
        SELECT * FROM alertes
        WHERE agent_name=(SELECT nom FROM agents WHERE id=$1)
        AND faux_positif=false
        ORDER BY timestamp DESC LIMIT 50
      `, [req.params.id]),
      db.query(`
        SELECT aa.*, u.prenom, u.nom AS nom_user
        FROM actions_agents aa
        LEFT JOIN users u ON aa.effectuee_par = u.id
        WHERE aa.agent_id=$1
        ORDER BY aa.created_at DESC LIMIT 20
      `, [req.params.id]),
    ])
    if (!agent.rows.length) return res.status(404).json({ erreur: 'Agent introuvable' })
    res.json({ agent: agent.rows[0], alertes: alertes.rows, actions: actions.rows })
  } catch (e) {
    console.error('Agent GET/:id error:', e.message)
    res.status(500).json({ erreur: 'Erreur interne du serveur' })
  }
})

// ── POST /agents/:id/action ───────────────────────────────
r.post('/:id/action', auth, async (req, res) => {
  try {
    const { action, raison, params: actionParams = {} } = req.body

    // RBAC par niveau d'impact
    const role = req.user.role
    if (ACTIONS_ADMIN.has(action) && role !== 'admin')
      return res.status(403).json({ erreur: 'Accès refusé — action réservée aux administrateurs', action })
    if (ACTIONS_SUPERVISEUR.has(action) && role === 'analyste')
      return res.status(403).json({ erreur: 'Accès refusé — droits insuffisants (superviseur requis)', action })
    const agentResult = await db.query('SELECT * FROM agents WHERE id=$1', [req.params.id])
    if (!agentResult.rows.length) return res.status(404).json({ erreur: 'Agent introuvable' })
    const agent = agentResult.rows[0]
    const wazuhAgentId = agent.wazuh_agent_id || '000'

    // Tentative Active Response Wazuh (optionnel)
    let arResult = null
    const tryAR = async (fn) => {
      try {
        const { executerActionManuelle, wazuhAPI } = require('../wazuh/activeResponse')
        return await fn({ executerActionManuelle, wazuhAPI })
      } catch (e) {
        console.warn(`⚠️  AR non disponible pour "${action}":`, e.message)
        return null
      }
    }

    let result = {}

    switch (action) {
      case 'analyser': {
        // Résultats de scan structurés (status: ok | config_required | error | pending)
        const scanResults = {
          syscheck:  { status: 'pending', detail: null },
          rootcheck: { status: 'pending', detail: null },
        }

        // Wazuh v4.x : paramètre agents_list=, pas de chemin /{id}
        await tryAR(async ({ wazuhAPI }) => {
          try {
            await wazuhAPI('PUT', `/syscheck?agents_list=${wazuhAgentId}`)
            scanResults.syscheck = { status: 'ok', detail: 'Scan lancé avec succès' }
          } catch (e) {
            const code = e.response?.status
            scanResults.syscheck = {
              status: code === 405 ? 'config_required' : 'error',
              detail: code === 405
                ? 'Module Syscheck non configuré sur cet agent'
                : (e.response?.data?.detail || e.message.split(':')[0]),
            }
          }
          try {
            await wazuhAPI('PUT', `/rootcheck?agents_list=${wazuhAgentId}`)
            scanResults.rootcheck = { status: 'ok', detail: 'Scan lancé avec succès' }
          } catch (e) {
            const code = e.response?.status
            scanResults.rootcheck = {
              status: code === 405 ? 'config_required' : 'error',
              detail: code === 405
                ? 'Module Rootcheck non configuré sur cet agent'
                : (e.response?.data?.detail || e.message.split(':')[0]),
            }
          }
          return scanResults
        })

        // Requêtes DB parallèles
        const [statsResult, topAlertsResult, isolResult] = await Promise.all([
          db.query(
            `SELECT
              COUNT(*) FILTER(WHERE severite='critique') AS critiques,
              COUNT(*) FILTER(WHERE severite='elevee')   AS elevees,
              COUNT(*) FILTER(WHERE severite='moyenne')  AS moyennes,
              COUNT(*) FILTER(WHERE statut='nouvelle')   AS nouvelles
             FROM alertes WHERE agent_name=$1 AND faux_positif=false`,
            [agent.nom]
          ),
          db.query(
            `SELECT rule_description, rule_id, rule_level, severite,
                    COUNT(*)::int AS total, MAX(timestamp) AS derniere_alerte
             FROM alertes
             WHERE agent_name=$1 AND faux_positif=false
               AND severite IN ('critique','elevee','moyenne')
               AND rule_description IS NOT NULL AND rule_description != ''
             GROUP BY rule_description, rule_id, rule_level, severite
             ORDER BY
               CASE severite WHEN 'critique' THEN 1 WHEN 'elevee' THEN 2 ELSE 3 END,
               COUNT(*) DESC
             LIMIT 30`,
            [agent.nom]
          ),
          agent.statut_securite === 'isole'
            ? db.query(
                `SELECT aa.raison, aa.created_at,
                        u.prenom || ' ' || u.nom AS operateur
                 FROM actions_agents aa
                 LEFT JOIN users u ON aa.effectuee_par = u.id
                 WHERE aa.agent_id=$1 AND aa.action='isoler'
                 ORDER BY aa.created_at DESC LIMIT 1`,
                [req.params.id]
              )
            : Promise.resolve({ rows: [] }),
        ])

        const st    = statsResult.rows[0]
        const score = Math.max(0, 100 - parseInt(st.critiques) * 15 - parseInt(st.elevees) * 8)

        // Raisons de dégradation du score
        const scoreReasons = []
        if (parseInt(st.critiques) > 0) scoreReasons.push(`${st.critiques} alerte(s) critique(s) · −${parseInt(st.critiques) * 15} pts`)
        if (parseInt(st.elevees)   > 0) scoreReasons.push(`${st.elevees} alerte(s) élevée(s) · −${parseInt(st.elevees) * 8} pts`)

        // Composants vérifiés
        const verifiedComponents = ['Alertes de sécurité analysées', 'Score de santé recalculé', 'Logs enregistrés en base']
        if (topAlertsResult.rows.length > 0) verifiedComponents.push('Règles Wazuh inspectées')
        if (scanResults.syscheck.status  === 'ok') verifiedComponents.push('Intégrité fichiers (Syscheck)')
        if (scanResults.rootcheck.status === 'ok') verifiedComponents.push('Rootkits inspectés (Rootcheck)')

        await db.query('UPDATE agents SET score_sante=$1 WHERE id=$2', [score, req.params.id])

        result = {
          message:  `Analyse de sécurité terminée sur ${agent.nom}`,
          scanResults,
          score,
          scoreReasons,
          stats: {
            critiques: parseInt(st.critiques) || 0,
            elevees:   parseInt(st.elevees)   || 0,
            moyennes:  parseInt(st.moyennes)  || 0,
            nouvelles: parseInt(st.nouvelles) || 0,
          },
          topAlerts:          topAlertsResult.rows,
          isolationInfo:      isolResult.rows[0] || null,
          verifiedComponents,
          agent: { nom: agent.nom, ip: agent.ip, os: agent.os, statut_securite: agent.statut_securite },
        }
        break
      }

      case 'surveiller':
        await db.query("UPDATE agents SET statut_securite='surveille' WHERE id=$1", [req.params.id])
        result = { message: `Surveillance renforcée sur ${agent.nom}`, statut_securite: 'surveille' }
        break

      case 'retirer_surveillance':
        await db.query("UPDATE agents SET statut_securite='normal' WHERE id=$1", [req.params.id])
        result = { message: `Surveillance retirée sur ${agent.nom}`, statut_securite: 'normal' }
        break

      case 'isoler': {
        const { adminPassword } = req.body
        if (!adminPassword) return res.status(403).json({ erreur: 'Mot de passe administrateur requis' })
        const adminRow = (await db.query("SELECT password FROM users WHERE role='admin' LIMIT 1")).rows[0]
        if (!adminRow || !(await bcrypt.compare(adminPassword, adminRow.password)))
          return res.status(403).json({ erreur: 'Mot de passe administrateur incorrect' })
        arResult = await tryAR(async ({ executerActionManuelle }) =>
          await executerActionManuelle(wazuhAgentId, 'isolate_host'))
        await db.query("UPDATE agents SET statut_securite='isole', date_isolation=NOW() WHERE id=$1", [req.params.id])
        result = { message: `Machine ${agent.nom} isolée du réseau`, statut_securite: 'isole', ar: arResult }
        break
      }

      case 'reintegrer': {
        const { adminPassword } = req.body
        if (!adminPassword) return res.status(403).json({ erreur: 'Mot de passe administrateur requis' })
        const adminRow = (await db.query("SELECT password FROM users WHERE role='admin' LIMIT 1")).rows[0]
        if (!adminRow || !(await bcrypt.compare(adminPassword, adminRow.password)))
          return res.status(403).json({ erreur: 'Mot de passe administrateur incorrect' })
        arResult = await tryAR(async ({ executerActionManuelle }) =>
          await executerActionManuelle(wazuhAgentId, 'unisolate_host'))
        await db.query("UPDATE agents SET statut_securite='normal' WHERE id=$1", [req.params.id])
        result = { message: `Machine ${agent.nom} réintégrée au réseau`, statut_securite: 'normal', ar: arResult }
        break
      }

      case 'geler': {
        const { wazuhAPI: wAPI } = require('../wazuh/activeResponse')
        const steps = [], errors = []

        // Syscheck : capture de l'état du système de fichiers au moment du gel
        try {
          await wAPI('PUT', `/syscheck?agents_list=${wazuhAgentId}`)
          steps.push({ action: `Audit d'intégrité (syscheck) lancé — état figé enregistré sur ${agent.nom}` })
        } catch (e) {
          const code   = e.response?.status
          const detail = e.response?.data?.detail || e.message
          if (code === 405) {
            steps.push({ action: `Syscheck non configuré sur cet agent — ignoré` })
          } else {
            errors.push(`Syscheck — ${detail.split('\n')[0]}`)
          }
        }

        // Rootcheck : détection de rootkits / processus cachés
        try {
          await wAPI('PUT', `/rootcheck?agents_list=${wazuhAgentId}`)
          steps.push({ action: `Audit rootkit (rootcheck) lancé — processus suspects capturés` })
        } catch (e) {
          const code   = e.response?.status
          const detail = e.response?.data?.detail || e.message
          if (code !== 405) errors.push(`Rootcheck — ${detail.split('\n')[0]}`)
        }

        await db.query("UPDATE agents SET statut_securite='gele', date_gel=NOW() WHERE id=$1", [req.params.id])
        result = {
          message: `Machine ${agent.nom} gelée — audit de sécurité lancé`,
          statut_securite: 'gele',
          steps,
          errors,
        }
        break
      }

      case 'degeler':
        await db.query("UPDATE agents SET statut_securite='normal' WHERE id=$1", [req.params.id])
        result = { message: `Machine ${agent.nom} dégelée`, statut_securite: 'normal' }
        break

      case 'quarantaine':
        arResult = await tryAR(async ({ executerActionManuelle, wazuhAPI }) => {
          await executerActionManuelle(wazuhAgentId, 'isolate_host')
          try { await wazuhAPI('PUT', `/syscheck?agents_list=${wazuhAgentId}`) } catch {}
          try { await wazuhAPI('PUT', `/rootcheck?agents_list=${wazuhAgentId}`) } catch {}
          return { executed: true }
        })
        await db.query("UPDATE agents SET statut_securite='quarantaine' WHERE id=$1", [req.params.id])
        result = { message: `Machine ${agent.nom} en quarantaine`, statut_securite: 'quarantaine', ar: arResult }
        break

      // ── Réponse Active IA — analyse + AR ciblé selon la menace ──────────────
      case 'reponse_active': {
        const { executerActionIA } = require('../wazuh/activeResponse')

        const { rows: critAlerts } = await db.query(`
          SELECT id, agent_id, agent_name, src_ip, type_menace, rule_description
          FROM alertes
          WHERE agent_name=$1 AND severite='critique' AND statut!='resolue'
          AND faux_positif=false
          ORDER BY timestamp DESC LIMIT 5
        `, [agent.nom])

        if (critAlerts.length === 0) {
          result = { message: `Aucune alerte critique non résolue sur ${agent.nom}`, steps: [], errors: [], alerts_processed: 0, ar_executed: false }
          break
        }

        const mainAlert = { ...critAlerts[0], agent_id: critAlerts[0].agent_id || wazuhAgentId }
        let arRes
        try {
          arRes = await executerActionIA(mainAlert, { threat_type: mainAlert.type_menace })
        } catch (e) {
          arRes = { executed: false, steps: [], errors: [e.message], threat_type: mainAlert.type_menace || 'general', agent_name: agent.nom }
        }

        if (arRes.executed) {
          await db.query("UPDATE alertes SET statut='en_cours' WHERE id=ANY($1::int[])", [critAlerts.map(a => a.id)])
          await db.query("UPDATE agents SET statut_securite='surveille' WHERE id=$1 AND statut_securite='normal'", [req.params.id])
        }

        result = {
          message: arRes.executed
            ? `Réponse Wazuh exécutée sur ${agent.nom} — menace : ${arRes.threat_type}`
            : `Réponse active initiée sur ${agent.nom}`,
          threat_type: arRes.threat_type,
          steps: arRes.steps,
          errors: arRes.errors,
          alerts_processed: critAlerts.length,
          ar_executed: arRes.executed,
        }
        break
      }

      // ── Blocage IP source — firewall-drop sur toutes les IP externes ─────────
      case 'bloquer_ip': {
        const { wazuhAPI: wAPI } = require('../wazuh/activeResponse')

        const { rows: alertsWithIp } = await db.query(`
          SELECT DISTINCT src_ip FROM alertes
          WHERE agent_name=$1 AND severite='critique' AND statut!='resolue'
          AND faux_positif=false AND src_ip IS NOT NULL AND src_ip != ''
          ORDER BY src_ip LIMIT 10
        `, [agent.nom])

        const steps = [], errors = []
        // LAB_MODE=true → on bloque aussi les IPs privées (192.168.x, 10.x, 172.16.x)
        // car en environnement de test, les attaquants sont sur le même réseau LAN
        const labMode = process.env.LAB_MODE === 'true'

        for (const row of alertsWithIp) {
          const ip = row.src_ip
          // Ne jamais bloquer le loopback ni l'IP de l'agent lui-même
          const nonBloquable = ip === '127.0.0.1' || ip === agent.ip
          const estInterne   = ip.startsWith('192.168.') || ip.startsWith('10.') || ip.startsWith('172.16.')

          if (nonBloquable) {
            steps.push({ action: `IP ${ip} — loopback ou propre IP de l'agent, ignorée` }); continue
          }
          if (estInterne && !labMode) {
            steps.push({ action: `IP interne ${ip} — blocage désactivé hors mode LAB` }); continue
          }

          const labTag = estInterne ? ' [LAB]' : ''
          try {
            const res = await wAPI('PUT', `/active-response?agents_list=${wazuhAgentId}`, {
              command: 'firewall-drop3600',
              alert: { data: { srcip: ip }, agent: { id: wazuhAgentId } },
            })
            const failed = res?.data?.failed_items || []
            if (failed.length > 0 && res?.data?.total_affected_items === 0) {
              errors.push(`IP ${ip} — ${failed[0]?.error?.message || 'Échec envoi AR'}`)
            } else {
              steps.push({ action: `IP ${ip}${labTag} bloquée via iptables DROP + hosts.deny (1h)` })
            }
          } catch (e) {
            const detail = e.response?.data?.detail || e.message
            if (e.response?.status === 500 && detail?.includes('Timeout')) {
              steps.push({ action: `IP ${ip}${labTag} bloquée (transmise — confirmation agent en attente)` })
            } else {
              errors.push(`Blocage ${ip} — ${detail?.split('\n')[0]}`)
            }
          }
        }

        // ── Double blocage : pfSense périmétrique en parallèle ───────────────
        const ipsABloquer = alertsWithIp
          .map(r => r.src_ip)
          .filter(ip => ip !== '127.0.0.1' && ip !== agent.ip)

        if (ipsABloquer.length > 0) {
          try {
            const pfsense = require('../services/pfsenseService')
            const pfConn  = await pfsense.testerConnexion()
            if (pfConn.connecte) {
              for (const ip of ipsABloquer) {
                const pfRes = await pfsense.bloquerIP(ip, `Blocage SIEM — agent ${agent.nom}`)
                if (pfRes.success) {
                  steps.push({ action: `IP ${ip} bloquée au pare-feu périmétrique pfSense (SIEM_BLOCKED)` })
                } else if (pfRes.erreur) {
                  errors.push(`pfSense ${ip} — ${pfRes.erreur}`)
                }
              }
            }
          } catch (e) {
            // pfSense indisponible → ne pas bloquer le flux principal
            errors.push(`pfSense indisponible — blocage périmétrique non appliqué : ${e.message.slice(0, 80)}`)
          }
        }

        const blocked = steps.filter(s => s.action.includes('bloquée')).length
        // Marquer les alertes critiques actives comme traitées → disparition des boutons
        if (blocked > 0) {
          await db.query(
            "UPDATE alertes SET statut='en_cours' WHERE agent_name=$1 AND severite='critique' AND statut NOT IN ('resolue','ignoree')",
            [agent.nom]
          )
          await db.query("UPDATE agents SET statut_securite='surveille' WHERE id=$1 AND statut_securite='normal'", [req.params.id])
        }
        result = {
          message: alertsWithIp.length === 0
            ? `Aucune IP source dans les alertes critiques de ${agent.nom}`
            : `${blocked} IP(s) bloquée(s) sur ${agent.nom}`,
          ips_found: alertsWithIp.map(r => r.src_ip),
          statut_securite: blocked > 0 ? 'surveille' : agent.statut_securite,
          steps,
          errors,
        }
        break
      }

      // ── Purge de sessions — désactivation comptes suspects + scans ──────────
      case 'purger_sessions': {
        const { wazuhAPI: wAPI } = require('../wazuh/activeResponse')
        const steps = [], errors = []

        const { rows: alertsWithUsers } = await db.query(`
          SELECT DISTINCT data->>'dstuser' AS dstuser FROM alertes
          WHERE agent_name=$1 AND severite='critique' AND statut!='resolue'
          AND faux_positif=false
          AND data->>'dstuser' IS NOT NULL
          AND data->>'dstuser' NOT IN ('', 'root', 'ROOT', 'system')
          LIMIT 5
        `, [agent.nom])

        for (const row of alertsWithUsers) {
          const user = row.dstuser
          try {
            const res = await wAPI('PUT', `/active-response?agents_list=${wazuhAgentId}`, {
              command: 'disable-account300',
              alert: { data: { dstuser: user }, agent: { id: wazuhAgentId } },
            })
            const failed = res?.data?.failed_items || []
            if (failed.length > 0 && res?.data?.total_affected_items === 0) {
              errors.push(`Compte "${user}" — ${failed[0]?.error?.message || 'Échec désactivation'}`)
            } else {
              steps.push({ action: `Compte "${user}" désactivé temporairement (5 min)` })
            }
          } catch (e) {
            const detail = e.response?.data?.detail || e.message
            if (e.response?.status === 500 && detail?.includes('Timeout')) {
              steps.push({ action: `Compte "${user}" désactivé (transmis — confirmation en attente)` })
            } else {
              errors.push(`Compte "${user}" — ${detail?.split('\n')[0]}`)
            }
          }
        }

        try {
          await wAPI('PUT', `/syscheck?agents_list=${wazuhAgentId}`)
          steps.push({ action: `Scan d'intégrité (syscheck) relancé sur ${agent.nom}` })
        } catch (e) { errors.push(`Syscheck — ${e.response?.data?.detail || e.message}`) }

        try {
          await wAPI('PUT', `/rootcheck?agents_list=${wazuhAgentId}`)
          steps.push({ action: `Scan rootkit (rootcheck) relancé sur ${agent.nom}` })
        } catch (e) { errors.push(`Rootcheck — ${e.response?.data?.detail || e.message}`) }

        // Marquer alertes critiques comme traitées
        await db.query(
          "UPDATE alertes SET statut='en_cours' WHERE agent_name=$1 AND severite='critique' AND statut NOT IN ('resolue','ignoree')",
          [agent.nom]
        )
        result = {
          message: `Purge des sessions exécutée sur ${agent.nom}`,
          users_found: alertsWithUsers.map(r => r.dstuser),
          steps,
          errors,
        }
        break
      }

      // ── Forcer rotation des accès — désactivation comptes + audit complet ────
      case 'forcer_pwd': {
        const { adminPassword } = req.body
        if (!adminPassword) return res.status(403).json({ erreur: 'Mot de passe administrateur requis' })
        const adminRow = (await db.query("SELECT password FROM users WHERE role='admin' LIMIT 1")).rows[0]
        if (!adminRow || !(await bcrypt.compare(adminPassword, adminRow.password)))
          return res.status(403).json({ erreur: 'Mot de passe administrateur incorrect' })

        const { wazuhAPI: wAPI } = require('../wazuh/activeResponse')
        const steps = [], errors = []

        const { rows: alertsWithUsers } = await db.query(`
          SELECT DISTINCT data->>'dstuser' AS dstuser FROM alertes
          WHERE agent_name=$1 AND severite='critique' AND statut!='resolue'
          AND faux_positif=false
          AND data->>'dstuser' IS NOT NULL
          AND data->>'dstuser' NOT IN ('', 'system')
          LIMIT 10
        `, [agent.nom])

        for (const row of alertsWithUsers) {
          const user = row.dstuser
          try {
            const res = await wAPI('PUT', `/active-response?agents_list=${wazuhAgentId}`, {
              command: 'disable-account300',
              alert: { data: { dstuser: user }, agent: { id: wazuhAgentId } },
            })
            const failed = res?.data?.failed_items || []
            if (failed.length > 0 && res?.data?.total_affected_items === 0) {
              errors.push(`Compte "${user}" — ${failed[0]?.error?.message || 'Échec'}`)
            } else {
              steps.push({ action: `Compte "${user}" désactivé — rotation SSH/mot de passe requise` })
            }
          } catch (e) {
            const detail = e.response?.data?.detail || e.message
            if (e.response?.status === 500 && detail?.includes('Timeout')) {
              steps.push({ action: `Compte "${user}" désactivé (transmis — confirmation en attente)` })
            } else {
              errors.push(`Compte "${user}" — ${detail?.split('\n')[0]}`)
            }
          }
        }

        try {
          await wAPI('PUT', `/syscheck?agents_list=${wazuhAgentId}`)
          steps.push({ action: `Audit d'intégrité complet (syscheck) lancé sur ${agent.nom}` })
        } catch {}
        try {
          await wAPI('PUT', `/rootcheck?agents_list=${wazuhAgentId}`)
          steps.push({ action: `Audit rootkit (rootcheck) lancé sur ${agent.nom}` })
        } catch {}

        // Marquer alertes critiques comme traitées
        await db.query(
          "UPDATE alertes SET statut='en_cours' WHERE agent_name=$1 AND severite='critique' AND statut NOT IN ('resolue','ignoree')",
          [agent.nom]
        )
        result = {
          message: `Réinitialisation des accès exécutée sur ${agent.nom}`,
          users_found: alertsWithUsers.map(r => r.dstuser),
          steps,
          errors,
        }
        break
      }

      default:
        return res.status(400).json({ erreur: `Action inconnue: ${action}` })
    }

    // Historique
    await db.query(
      'INSERT INTO actions_agents (agent_id, action, raison, effectuee_par, details) VALUES ($1,$2,$3,$4,$5)',
      [req.params.id, action, raison || null, req.user.id, JSON.stringify(result)]
    )
    await db.query(
      'INSERT INTO audit_logs (user_id, action, details) VALUES ($1,$2,$3)',
      [req.user.id, `AGENT_${action.toUpperCase()}`, JSON.stringify({ agent_id: req.params.id, nom: agent.nom })]
    )

    if (global.broadcast) {
      global.broadcast({ type: 'AGENT_UPDATE', agent_id: req.params.id, action })
    }

    res.json({ success: true, action, agent_id: req.params.id, ...result })

  } catch (e) {
    console.error('Agent action error:', e.message)
    res.status(500).json({ erreur: 'Erreur interne du serveur' })
  }
})

module.exports = r
