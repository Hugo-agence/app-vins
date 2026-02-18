# 🍷 VINO PRO APP — Guide de Déploiement Complet

## Vue d'ensemble de l'architecture

```
┌─────────────────────────────────────────────────────────┐
│                    VINO PRO APP                         │
├─────────────────┬───────────────────┬───────────────────┤
│  Mobile App     │   Backend API     │   Supabase        │
│  React Native   │   Node.js/Express │   (BaaS)          │
│  iOS + Android  │   Railway.app     │   PostgreSQL       │
│  Expo           │   Port 3000       │   Auth + Storage  │
└─────────────────┴───────────────────┴───────────────────┘
```

---

## ÉTAPE 1 — Créer votre projet Supabase (15 min)

### 1.1 Création du projet
1. Aller sur **https://supabase.com** → "New Project"
2. Nom du projet : `wine-pro-app`
3. Mot de passe base de données : *(notez-le précieusement)*
4. Région : **West EU (Paris)** pour des performances optimales
5. Cliquer "Create new project" et attendre ~2 minutes

### 1.2 Exécuter le schéma SQL
1. Dans Supabase → **SQL Editor**
2. Copier-coller le contenu de `backend/supabase_schema.sql`
3. Cliquer **Run** — le schéma complet sera installé

### 1.3 Configurer le Storage
Dans Supabase → **Storage** → "Create bucket" :
- `pdf-imports` (public : false)
- `invoices` (public : false)
- `products` (public : **true**) ← pour les photos produits

### 1.4 Récupérer vos clés
Dans **Settings → API** :
```
SUPABASE_URL=https://xxxxxxxxxxxx.supabase.co
SUPABASE_SERVICE_KEY=eyJhbGciOi...  ← Service Role Key (SECRET)
SUPABASE_ANON_KEY=eyJhbGciOi...    ← Anon Key (pour l'app mobile)
```

---

## ÉTAPE 2 — Déployer le Backend sur Railway (10 min)

### 2.1 Créer le compte
1. Aller sur **https://railway.app** → connexion avec GitHub
2. "New Project" → "Deploy from GitHub repo"
3. Connecter votre repo GitHub contenant le dossier `backend/`

### 2.2 Variables d'environnement
Dans Railway → votre service → **Variables** :
```env
SUPABASE_URL=https://xxxxxxxxxxxx.supabase.co
SUPABASE_SERVICE_KEY=votre_service_role_key
ANTHROPIC_API_KEY=votre_clé_claude_api
PORT=3000

# Boîte mail fournisseurs
IMAP_HOST=imap.gmail.com
IMAP_USER=factures@votre-domaine.com
IMAP_PASSWORD=xxxx xxxx xxxx xxxx  ← Mot de passe d'application Gmail

ALLOWED_ORIGINS=*
```

### 2.3 Obtenir votre URL API
Railway vous donnera une URL comme :
`https://wine-pro-api-production.up.railway.app`

→ Notez cette URL, vous en aurez besoin pour l'app mobile.

### 2.4 Créer le compte admin
Après déploiement, exécutez dans Supabase SQL Editor :
```sql
-- Après avoir créé votre compte via l'app ou Supabase Auth
UPDATE profiles SET role = 'admin' WHERE email = 'votre@email.com';
```

---

## ÉTAPE 3 — Configurer l'App Mobile (20 min)

### 3.1 Prérequis
```bash
# Installer Node.js 18+ puis :
npm install -g expo-cli eas-cli
```

### 3.2 Configuration
Créer le fichier `mobile/.env` :
```env
EXPO_PUBLIC_API_URL=https://votre-api.railway.app
EXPO_PUBLIC_SUPABASE_URL=https://xxxxxxxxxxxx.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=votre_anon_key
```

### 3.3 Test en développement
```bash
cd mobile
npm install
npx expo start
# Scanner le QR code avec l'app Expo Go sur votre téléphone
```

### 3.4 Build de production
```bash
# Créer un compte sur https://expo.dev
eas login
eas build:configure

# Build iOS (nécessite compte Apple Developer à 99€/an)
eas build --platform ios

# Build Android (gratuit)
eas build --platform android
```

---

## ÉTAPE 4 — Boîte mail fournisseurs (Gmail)

### 4.1 Créer une adresse dédiée
Créer `factures@votre-domaine.com` sur Gmail ou G Suite

### 4.2 Activer l'accès IMAP
1. Gmail → Paramètres → Voir tous les paramètres
2. Onglet **Transfert et POP/IMAP**
3. Activer **IMAP**

### 4.3 Mot de passe d'application
1. Compte Google → Sécurité → Validation en 2 étapes (activer)
2. Sécurité → **Mots de passe des applications**
3. Sélectionner "Autre" → "Wine Pro" → Générer
4. Copier le mot de passe à 16 caractères dans `IMAP_PASSWORD`

---

## ÉTAPE 5 — Import du catalogue PDF

### Via l'interface admin (à venir dans la v2)
Ou via l'API directement :

```bash
curl -X POST https://votre-api.railway.app/api/admin/import/catalog \
  -H "Authorization: Bearer VOTRE_TOKEN_ADMIN" \
  -F "pdf=@votre-catalogue.pdf"
```

L'IA (Claude) extraira automatiquement :
- Noms des vins, domaines, régions
- Types (rouge, blanc, rosé...)
- Millésimes, prix, descriptions
- Tarifs dégressifs si présents

---

## ÉTAPE 6 — Import factures clients PDF

```bash
# Facture client (lie à un compte client)
curl -X POST https://votre-api.railway.app/api/admin/import/invoice \
  -H "Authorization: Bearer VOTRE_TOKEN_ADMIN" \
  -F "pdf=@facture-client.pdf" \
  -F "user_id=UUID_DU_CLIENT" \
  -F "invoice_type=client"
```

L'IA extraira :
- Numéro de facture
- Date d'émission et d'échéance
- Montants HT/TTC
- **Produits commandés** → mise à jour automatique de l'historique

---

## Architecture des coûts mensuels (estimée)

| Service | Plan | Coût/mois |
|---------|------|-----------|
| Supabase | Pro (500 clients) | 25 $ |
| Railway | Starter | 5-20 $ |
| Anthropic API | Pay-per-use | 20-50 $ |
| Apple Developer | Annuel | ~8 $ |
| **Total estimé** | | **~60-100 $/mois** |

---

## Structure des fichiers du projet

```
wine-app/
├── backend/
│   ├── server.js           ← API Express complète
│   ├── package.json
│   ├── .env.example        ← Copier en .env et remplir
│   └── supabase_schema.sql ← Schéma base de données complet
│
└── mobile/
    ├── App.tsx                           ← Navigation principale
    ├── package.json
    ├── src/
    │   ├── store/index.ts                ← État global (Zustand) + client API
    │   ├── theme/index.ts                ← Design system
    │   └── screens/
    │       ├── LoginScreen.tsx           ← Connexion sécurisée
    │       ├── CatalogScreen.tsx         ← Catalogue + filtres + recherche
    │       ├── InvoicesScreen.tsx        ← Factures + statuts + notifications
    │       └── MessagingScreen.tsx       ← Messagerie temps réel
    └── .env                              ← À créer (voir étape 3.2)
```

---

## Fonctionnalités implémentées ✅

| Fonctionnalité | Backend | Mobile |
|----------------|---------|--------|
| Authentification sécurisée | ✅ | ✅ |
| Catalogue produits | ✅ | ✅ |
| Recherche full-text | ✅ | ✅ |
| Filtres région / type | ✅ | ✅ |
| Favoris | ✅ | ✅ |
| Suggestions personnalisées | ✅ | ✅ |
| Commandes + panier | ✅ | ✅ |
| Tarifs dégressifs | ✅ | ✅ |
| Franco de port automatique | ✅ | ✅ |
| Import PDF catalogue (IA) | ✅ | — |
| Import PDF factures (IA) | ✅ | — |
| Extraction échéances | ✅ | — |
| Statuts factures (open/due/overdue) | ✅ | ✅ |
| Notifications factures | ✅ | ✅ |
| Messagerie client-admin | ✅ | ✅ |
| Boîte mail fournisseurs (IMAP) | ✅ | — |
| Géolocalisation anti-doublons | ✅ | ✅ |
| Promotions & événements | ✅ | — |
| Cron jobs (mise à jour statuts) | ✅ | — |
| Push notifications | ✅ | ✅ |

---

## Prochaines étapes recommandées

**Phase 2 (facultatif)**
- Interface admin web (dashboard) pour gérer catalogue, clients, commandes
- Écran détail produit avec galerie photos
- Panier complet avec gestion des quantités
- Dashboard accueil avec promotions du moment
- Historique commandes complet
- Ecran profil avec modification des infos

---

## Support

Pour toute question sur le déploiement ou une fonctionnalité, revenez dans cette conversation avec votre question spécifique.
