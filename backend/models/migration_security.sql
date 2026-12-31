-- ============================================================
-- Migration sécurité — INTECH SIEM v3
-- À exécuter une seule fois sur la base de données
-- ============================================================

-- ── 1. Colonnes de verrouillage de compte ─────────────────────────────────────
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS tentatives_echec  INTEGER   NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS verrouille_jusqu  TIMESTAMP          DEFAULT NULL;

-- ── 1b. Colonnes incidents — phase, commentaires, assigne_texte ──────────────
ALTER TABLE incidents
  ADD COLUMN IF NOT EXISTS phase          VARCHAR(50)  DEFAULT 'detection',
  ADD COLUMN IF NOT EXISTS commentaires   JSONB        DEFAULT '[]',
  ADD COLUMN IF NOT EXISTS assigne_texte  VARCHAR(200) DEFAULT NULL;

-- ── 1c. Colonne firedtimes sur alertes (compteur de déclenchements Wazuh) ─────
ALTER TABLE alertes
  ADD COLUMN IF NOT EXISTS firedtimes INTEGER DEFAULT 1;

-- ── 2. Index de performance sur la table alertes ─────────────────────────────
-- Ces index accélèrent les requêtes de filtrage/agrégation les plus fréquentes.

CREATE INDEX IF NOT EXISTS idx_alertes_agent_name
  ON alertes (agent_name);

CREATE INDEX IF NOT EXISTS idx_alertes_timestamp
  ON alertes (timestamp DESC);

CREATE INDEX IF NOT EXISTS idx_alertes_statut
  ON alertes (statut);

CREATE INDEX IF NOT EXISTS idx_alertes_severite
  ON alertes (severite);

-- Index composite pour les requêtes stats par agent (analyse machine)
CREATE INDEX IF NOT EXISTS idx_alertes_agent_severite
  ON alertes (agent_name, severite)
  WHERE faux_positif = false;

-- Index composite pour l'évolution 24h (dashboard)
CREATE INDEX IF NOT EXISTS idx_alertes_timestamp_fp
  ON alertes (timestamp DESC)
  WHERE faux_positif = false;

-- ── 3. Index sur audit_logs ──────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_audit_logs_user_id
  ON audit_logs (user_id);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at
  ON audit_logs (created_at DESC);

-- ── 4b. Index composite pour la déduplication syncService ─────────────────────
-- Accélère la requête "même rule_id+agent_id résolue récemment ?"
CREATE INDEX IF NOT EXISTS idx_alertes_dedup
  ON alertes (rule_id, agent_id, statut, created_at DESC)
  WHERE statut IN ('resolue', 'ignoree');

-- ── 4. Index sur actions_agents ─────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_actions_agents_agent_id
  ON actions_agents (agent_id, created_at DESC);

-- ── 5. Contrainte sur le rôle utilisateur ────────────────────────────────────
ALTER TABLE users
  DROP CONSTRAINT IF EXISTS users_role_check;

ALTER TABLE users
  ADD CONSTRAINT users_role_check
    CHECK (role IN ('admin', 'superviseur', 'analyste'));

-- ── 6. Contrainte sur le statut des alertes ──────────────────────────────────
ALTER TABLE alertes
  DROP CONSTRAINT IF EXISTS alertes_statut_check;

ALTER TABLE alertes
  ADD CONSTRAINT alertes_statut_check
    CHECK (statut IN ('nouvelle', 'en_cours', 'resolue', 'ignoree'));

-- ── 7. Contrainte sur le statut de sécurité des agents ──────────────────────
ALTER TABLE agents
  DROP CONSTRAINT IF EXISTS agents_statut_securite_check;

ALTER TABLE agents
  ADD CONSTRAINT agents_statut_securite_check
    CHECK (statut_securite IN ('normal', 'surveille', 'isole', 'gele', 'quarantaine'));

-- ── 8. Réinitialiser les compteurs lockout existants (optionnel) ─────────────
UPDATE users SET tentatives_echec = 0 WHERE tentatives_echec IS NULL;

-- ── Fin de migration ─────────────────────────────────────────────────────────
-- Vérification :
-- SELECT column_name, data_type FROM information_schema.columns WHERE table_name='users' AND column_name IN ('tentatives_echec','verrouille_jusqu');
-- SELECT indexname FROM pg_indexes WHERE tablename='alertes';
