-- INTECH SIEM v3 — Schéma base de données
-- Exécuter : psql -U postgres -v db_password='mot-de-passe-fort' -f schema.sql

CREATE DATABASE intech_siem;
CREATE USER siem_user WITH PASSWORD :'db_password';
GRANT ALL PRIVILEGES ON DATABASE intech_siem TO siem_user;
\c intech_siem

CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  nom VARCHAR(100) NOT NULL, prenom VARCHAR(100) NOT NULL,
  email VARCHAR(150) UNIQUE NOT NULL, password VARCHAR(255) NOT NULL,
  role VARCHAR(20) DEFAULT 'analyste' CHECK (role IN ('admin','analyste','superviseur')),
  langue VARCHAR(5) DEFAULT 'fr', actif BOOLEAN DEFAULT true,
  derniere_connexion TIMESTAMP, created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE alertes (
  id SERIAL PRIMARY KEY, wazuh_id VARCHAR(100) UNIQUE,
  timestamp TIMESTAMP NOT NULL,
  agent_id VARCHAR(20), agent_name VARCHAR(100), agent_ip VARCHAR(45),
  rule_id VARCHAR(20), rule_level INTEGER, rule_description TEXT,
  rule_groups TEXT[], full_log TEXT, location VARCHAR(255),
  decoder_name VARCHAR(100), src_ip VARCHAR(45), dst_ip VARCHAR(45),
  src_port INTEGER, dst_port INTEGER, protocol VARCHAR(20), action VARCHAR(50),
  data JSONB, syscheck JSONB,
  -- Champs enrichis par AI Engine
  score_risque DECIMAL(5,2) DEFAULT 0,
  severite VARCHAR(20) DEFAULT 'faible',
  priorite VARCHAR(20) DEFAULT 'faible',
  categorie VARCHAR(50) DEFAULT 'general',
  type_menace VARCHAR(50),
  faux_positif BOOLEAN DEFAULT false,
  raison_fp TEXT,
  message_humain TEXT,
  niveau_humain VARCHAR(100),
  niveau_badge VARCHAR(50),
  niveau_couleur VARCHAR(20),
  niveau_description TEXT,
  recommandation TEXT,
  actions_suggerees JSONB,
  raisons_score TEXT[],
  confiance INTEGER DEFAULT 0,
  -- Statut
  statut VARCHAR(20) DEFAULT 'nouvelle' CHECK (statut IN ('nouvelle','en_cours','resolue','ignoree')),
  incident_id INTEGER,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE incidents (
  id SERIAL PRIMARY KEY, titre VARCHAR(255) NOT NULL, description TEXT,
  niveau_risque VARCHAR(20) DEFAULT 'moyen', statut VARCHAR(20) DEFAULT 'ouvert',
  assigne_a INTEGER REFERENCES users(id), source_alerte_id INTEGER REFERENCES alertes(id),
  actions_effectuees TEXT[], notes TEXT,
  created_at TIMESTAMP DEFAULT NOW(), updated_at TIMESTAMP DEFAULT NOW(), resolved_at TIMESTAMP
);

CREATE TABLE agents (
  id SERIAL PRIMARY KEY, wazuh_agent_id VARCHAR(20) UNIQUE,
  nom VARCHAR(100), ip VARCHAR(45), os VARCHAR(100),
  statut VARCHAR(20) DEFAULT 'actif',
  statut_securite VARCHAR(20) DEFAULT 'normal' CHECK (statut_securite IN ('normal','surveille','isole','gele','quarantaine')),
  version VARCHAR(50), derniere_activite TIMESTAMP,
  score_sante INTEGER DEFAULT 100,
  nb_alertes_total INTEGER DEFAULT 0,
  nb_alertes_critiques INTEGER DEFAULT 0,
  notes_securite TEXT,
  date_isolation TIMESTAMP,
  date_gel TIMESTAMP,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE actions_agents (
  id SERIAL PRIMARY KEY, agent_id INTEGER REFERENCES agents(id),
  action VARCHAR(50) NOT NULL, raison TEXT, effectuee_par INTEGER REFERENCES users(id),
  resultat VARCHAR(20) DEFAULT 'en_cours', details JSONB,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE audit_logs (
  id SERIAL PRIMARY KEY, user_id INTEGER REFERENCES users(id),
  action VARCHAR(100) NOT NULL, details JSONB, ip_address VARCHAR(45),
  created_at TIMESTAMP DEFAULT NOW()
);

-- Aucun compte par défaut : créer l'administrateur avec « npm run create-admin ».

-- Table 7 : regles_ia — règles de corrélation alimentant le moteur IA
CREATE TABLE regles_ia (
  id            SERIAL PRIMARY KEY,
  nom           VARCHAR(150) NOT NULL,
  description   TEXT,
  type_menace   VARCHAR(50)  NOT NULL,
  conditions    JSONB        NOT NULL DEFAULT '{}',
  actions       JSONB        NOT NULL DEFAULT '[]',
  seuil_score   INTEGER      NOT NULL DEFAULT 70 CHECK (seuil_score BETWEEN 0 AND 100),
  severite      VARCHAR(20)  DEFAULT 'moyenne' CHECK (severite IN ('faible','moyenne','elevee','critique')),
  active        BOOLEAN      DEFAULT true,
  priorite      INTEGER      DEFAULT 5 CHECK (priorite BETWEEN 1 AND 10),
  created_by    INTEGER      REFERENCES users(id),
  created_at    TIMESTAMP    DEFAULT NOW(),
  updated_at    TIMESTAMP    DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_regles_ia_type_menace ON regles_ia (type_menace);
CREATE INDEX IF NOT EXISTS idx_regles_ia_active      ON regles_ia (active, priorite DESC);

GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO siem_user;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO siem_user;
GRANT USAGE, CREATE ON SCHEMA public TO siem_user;
