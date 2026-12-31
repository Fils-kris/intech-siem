# INTECH SIEM

Plateforme de surveillance de sécurité pour les PME : elle collecte les alertes Wazuh, évalue leur risque, réduit le bruit et déclenche la réponse sur les machines et le pare-feu. Projet de fin d'études.

[**Essayer la démo**](https://fils-kris.github.io/intech-siem-demo/) (données fictives)

![Tableau de bord](docs/tableau-de-bord.webp)

## Le problème

Une PME reçoit des alertes de sécurité sans équipe dédiée pour les lire. Il lui faut un outil qui dise quoi traiter en premier et qui aide à réagir.

## Architecture

```mermaid
flowchart LR
  AG[Agents Wazuh] --> WZ[Serveur Wazuh]
  WZ -->|alertes| API[API Node.js / Express]
  API <-->|analyse| ML[Moteur FastAPI / scikit-learn]
  API --> DB[(PostgreSQL)]
  API -->|REST et WebSocket| UI[Interface React]
  API -->|Active Response| WZ
  API -->|blocage d'IP| PF[pfSense]
```

| Dossier | Rôle |
|---|---|
| `backend/` | API, synchronisation Wazuh, triage, rétention, réponse active |
| `ai-engine-ml/` | Score de risque, type de menace, faux positifs |
| `frontend/` | Tableau de bord, alertes, machines, incidents, rapports PDF et Excel |

## Choix de sécurité

- **Accès :** JWT, trois rôles, et mot de passe administrateur redemandé avant d'isoler une machine.
- **Connexion :** mots de passe hachés avec bcrypt, compte verrouillé après 5 échecs, limitation du nombre de requêtes.
- **Traçabilité :** les actions sont enregistrées dans un journal d'audit.
- **Pare-feu :** seule une IPv4 ou une plage CIDR validée atteint pfSense. Le texte issu des journaux n'est jamais envoyé, car il peut venir d'un attaquant. Des tests couvrent ce point.
- **TLS :** certificats vérifiés par défaut pour Wazuh et pfSense.
- **Secrets :** aucun mot de passe ni compte par défaut dans le dépôt.

## Installation

Prérequis : Node.js 22, Python 3.10 ou 3.11, PostgreSQL. Wazuh 4.7 et pfSense pour la collecte et la réponse réelles.

```bash
# 1. Base de données
psql -U postgres -v db_password='mot-de-passe-fort' -f backend/models/schema.sql
psql -U postgres -d intech_siem -f backend/models/migration_security.sql

# 2. API : compléter .env avant de continuer
cd backend
cp .env.example .env
npm ci
ADMIN_EMAIL=vous@example.com ADMIN_PASSWORD='12-caracteres-minimum' npm run create-admin
npm start

# 3. Moteur d'analyse, dans un autre terminal
cd ai-engine-ml
pip install -r requirements.txt
python training/generate_dataset.py
python training/train_models.py
uvicorn app:app --host 127.0.0.1 --port 8000

# 4. Interface, dans un autre terminal
cd frontend
npm ci
npm run dev
```

Variables indispensables : `DB_PASSWORD`, `JWT_SECRET` (`openssl rand -hex 32`), `AI_ENGINE_API_KEY`, `WAZUH_*` et `PFSENSE_*`. La liste complète et commentée est dans `backend/.env.example`. Le moteur d'analyse lit lui aussi `AI_ENGINE_API_KEY` : sans elle, il accepte toutes les requêtes.

## Tests

```bash
cd backend && npm test
```

## Limites connues

- Les modèles entraînés ne sont pas fournis : il faut lancer l'entraînement.
- `generate_dataset.py` produit des données synthétiques. `retrain_cicids.py` utilise CICIDS-2017, à télécharger séparément. Les scores obtenus sur ces jeux ne prédisent pas les performances sur un vrai réseau.
- Le jeton du WebSocket passe dans l'URL et peut apparaître dans les journaux d'un proxy.
- Le blocage pfSense dépend de `exec_php`, absent de certaines versions.
- `LAB_MODE=true` autorise le blocage d'adresses privées : à réserver à un labo.

## Droits

Code publié pour lecture et évaluation. Tous droits réservés, voir [LICENSE](LICENSE).
