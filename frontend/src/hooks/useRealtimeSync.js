import { useEffect } from 'react'
import { useNotif } from '../context/NotifContext'

/**
 * Abonne `load` aux événements WebSocket listés dans `types`.
 * Dès qu'un événement arrive, `load()` est appelé immédiatement
 * pour rafraîchir les données sans attendre le prochain polling.
 *
 * @param {Function} load       - callback stable (useCallback) qui recharge les données
 * @param {string[]} [types]    - types d'événements WS écoutés (défaut : SYNC_COMPLETE)
 */
export function useRealtimeSync(load, types = ['SYNC_COMPLETE']) {
  const { subscribe, unsubscribe } = useNotif()

  useEffect(() => {
    types.forEach(t => subscribe(t, load))
    return () => types.forEach(t => unsubscribe(t, load))
    // `types` est statique (littéral tableau défini à l'appel) — pas besoin en deps
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load, subscribe, unsubscribe])
}
