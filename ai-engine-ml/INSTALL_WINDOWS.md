# Installation AI Engine sur Windows

## Prérequis
- Python 3.10 ou 3.11 (recommandé, pas 3.12+)
- pip à jour

## Installation

```cmd
cd ai-engine-ml

# Option 1 — Installation standard (recommandée)
pip install -r requirements_windows.txt

# Option 2 — Si erreur de compilation
pip install numpy pandas joblib fastapi uvicorn pydantic python-dotenv
pip install scikit-learn --only-binary=:all:

# Vérifier l'installation
python verify.py
```

## Lancer l'AI Engine

```cmd
uvicorn app:app --host 0.0.0.0 --port 8000 --reload
```

## Entraîner les modèles (si nécessaire)

```cmd
python training/generate_dataset.py
python training/train_models.py
```

## Tester

```
GET  http://localhost:8000/health
POST http://localhost:8000/analyze
GET  http://localhost:8000/models/info
```
