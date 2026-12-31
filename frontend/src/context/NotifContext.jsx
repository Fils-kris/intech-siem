import { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react'

const Ctx = createContext()

// Bus d'événements interne — clé: type WS, valeur: Set de callbacks
const _listeners = new Map()

const WS_URL = (import.meta.env.VITE_WS_URL || 'ws://localhost:3000')
const WS_MAX_RETRIES = 3   // arrêt après 3 échecs consécutifs

export function NotifProvider({ children }) {
  const [notifs, setNotifs] = useState([])
  const wsRef      = useRef(null)
  const retryRef   = useRef(null)
  const retryMs    = useRef(2000)
  const retryCount = useRef(0)

  const ajouter = useCallback((n) => {
    const id = Date.now() + Math.random()
    setNotifs(p => [{ ...n, id }, ...p.slice(0, 4)])
    setTimeout(() => setNotifs(p => p.filter(x => x.id !== id)), n.duration || 5000)
  }, [])

  const retirer = useCallback((id) => setNotifs(p => p.filter(x => x.id !== id)), [])

  // Abonnement aux événements WS — les pages s'y abonnent pour se rafraîchir en temps réel
  const subscribe = useCallback((type, cb) => {
    if (!_listeners.has(type)) _listeners.set(type, new Set())
    _listeners.get(type).add(cb)
  }, [])

  const unsubscribe = useCallback((type, cb) => {
    _listeners.get(type)?.delete(cb)
  }, [])

  const connect = useCallback(() => {
    const token = localStorage.getItem('siem_token')
    if (!token) return
    if (wsRef.current && wsRef.current.readyState <= 1) return
    if (retryCount.current >= WS_MAX_RETRIES) return

    try {
      const ws = new WebSocket(`${WS_URL}?token=${token}`)
      wsRef.current = ws
      const openedAt = Date.now()

      ws.onopen = () => {
        retryMs.current    = 2000
        retryCount.current = 0
      }

      ws.onmessage = (e) => {
        try {
          const msg = JSON.parse(e.data)

          // ── Toasts selon le type ──────────────────────────────────────────
          if (msg.type === 'ALERTE_CRITIQUE') {
            ajouter({
              type: 'critique',
              titre: '🚨 Alerte critique',
              message: msg.alerte?.message_humain || msg.alerte?.rule_description || 'Nouvelle alerte critique détectée',
              icon: '🚨',
              duration: 10000,
            })
          } else if (msg.type === 'SYNC_COMPLETE') {
            ajouter({
              type: 'faible',
              titre: '🔄 Synchronisation',
              message: `${msg.nouvelles} nouvelle${msg.nouvelles > 1 ? 's' : ''} alerte${msg.nouvelles > 1 ? 's' : ''} reçue${msg.nouvelles > 1 ? 's' : ''}`,
              icon: '🔄',
              duration: 3000,
            })
          } else if (msg.type === 'ALERTE_RESOLUE') {
            ajouter({
              type: 'faible',
              titre: '✅ Alerte résolue',
              message: `Alerte #${msg.alerte_id} marquée comme résolue`,
              icon: '✅',
              duration: 4000,
            })
          } else if (msg.type === 'AGENT_UPDATE') {
            ajouter({
              type: 'info',
              titre: '🖥️ Agent mis à jour',
              message: `Action "${msg.action}" exécutée sur agent #${msg.agent_id}`,
              icon: '🖥️',
              duration: 4000,
            })
          } else if (msg.type === 'TRIAGE_COMPLETE') {
            const s = msg.stats || {}
            const total = (s.auto_ignores || 0) + (s.deduplication || 0) + (s.perimes || 0)
            if (total > 0) {
              ajouter({
                type   : 'faible',
                titre  : '🧹 Triage IA terminé',
                message: `${s.auto_ignores || 0} ignorées · ${s.deduplication || 0} dédupliquées · ${s.perimes || 0} périmées`,
                icon   : '🧹',
                duration: 6000,
              })
            }
          } else if (msg.type === 'AGENT_STATUS_CHANGE') {
            const nom = msg.agent?.nom || msg.agent?.name || `Agent ${msg.wazuh_agent_id}`
            const offline = msg.nouveau === 'inactif'
            ajouter({
              type    : offline ? 'critique' : 'faible',
              titre   : offline ? '🔴 Machine hors ligne' : '🟢 Machine en ligne',
              message : offline
                ? `${nom} est passé en veille ou s'est déconnecté`
                : `${nom} est de retour — connexion rétablie`,
              icon    : offline ? '🔴' : '🟢',
              duration: offline ? 8000 : 5000,
            })
          }

          // ── Notifier les pages abonnées (rafraîchissement immédiat) ──────
          _listeners.get(msg.type)?.forEach(cb => { try { cb(msg) } catch {} })

        } catch {}
      }

      ws.onclose = () => {
        // Ignorer si ce socket n'est plus le courant (cleanup intentionnel)
        if (wsRef.current !== ws) return
        wsRef.current = null
        const livedMs = Date.now() - openedAt
        if (livedMs < 1000) retryCount.current += 1
        if (retryCount.current < WS_MAX_RETRIES && localStorage.getItem('siem_token')) {
          retryRef.current = setTimeout(() => {
            retryMs.current = Math.min(retryMs.current * 2, 30000)
            connect()
          }, retryMs.current)
        }
      }

      // Ne PAS appeler ws.close() ici : le navigateur génère l'erreur
      // "WebSocket is closed before connection established" si on ferme
      // un socket en état CONNECTING. onclose sera déclenché automatiquement.
      ws.onerror = () => {}

    } catch {}
  }, [ajouter])

  useEffect(() => {
    connect()

    const iv = setInterval(() => {
      if (!wsRef.current && retryCount.current < WS_MAX_RETRIES && localStorage.getItem('siem_token')) connect()
    }, 5000)

    return () => {
      clearInterval(iv)
      clearTimeout(retryRef.current)
      const ws = wsRef.current
      // Vider wsRef AVANT de fermer pour que onclose détecte un cleanup intentionnel
      wsRef.current = null
      if (ws) {
        // Supprimer les handlers pour éviter tout retry ou log après cleanup
        ws.onopen    = null
        ws.onmessage = null
        ws.onerror   = null
        ws.onclose   = null
        // Fermer uniquement si déjà connecté : appeler close() sur un socket
        // CONNECTING (readyState 0) déclenche l'erreur native du navigateur
        if (ws.readyState === WebSocket.OPEN) ws.close()
      }
    }
  }, [connect])

  return <Ctx.Provider value={{ notifs, ajouter, retirer, subscribe, unsubscribe }}>{children}</Ctx.Provider>
}

export const useNotif = () => useContext(Ctx)
