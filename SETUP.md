# Mettre WOSU! en ligne (comptes + maps partagées)

Le jeu marche sans rien configurer, mais tout reste alors dans le navigateur du joueur. Ce guide branche :

- **Supabase** (gratuit) : les comptes joueurs et la base de données (maps du Workshop, profils, commentaires, stats) ;
- **Backblaze B2** (gratuit jusqu'à 10 Go) : les fichiers (`.osz` avec vidéo, images, audio).

Compte environ 20 minutes. **Ne donne jamais** la clé `service_role` de Supabase ni les clés Backblaze à qui que ce soit, et ne les mets pas dans le code.

---

## 1. Supabase : comptes et base de données

1. Crée un compte sur https://supabase.com, puis **New project** (choisis une région en Europe, note le mot de passe de la base).
2. Menu **SQL Editor** > **New query** : colle tout le contenu de [`supabase/schema.sql`](supabase/schema.sql), puis **Run**. Ça doit dire « Success ».
3. Menu **Authentication** > **URL Configuration** :
   - **Site URL** : `https://sabrinaouallal17-netizen.github.io/wosu/`
   - **Redirect URLs** : ajoute la même adresse.
4. Menu **Project Settings** > **API** (ou **Data API** / **API Keys**) : copie
   - la **Project URL** (`https://xxxx.supabase.co`)
   - la clé **anon** / **publishable**.
5. Colle-les dans [`assets/js/config.js`](assets/js/config.js) (`supabaseUrl` et `supabaseAnonKey`). Ces deux-là sont publiques, c'est normal.

## 2. Backblaze B2 : stockage des fichiers

1. Crée un compte sur https://www.backblaze.com/sign-up/cloud-storage et **vérifie ton e-mail** (sinon les buckets publics sont refusés).
2. **Pour ne jamais payer** : menu **Caps & Alerts**, mets toutes les limites journalières (*Storage*, *Download*, *Class B*, *Class C*) à **$0**. Si un jour tu dépasses le gratuit, le service se met en pause au lieu de te facturer.
3. **Buckets** > **Create a Bucket** :
   - nom unique, par ex. `wosu-maps-tonpseudo` ;
   - **Files in Bucket are : Public** ;
   - crée-le, puis note l'**Endpoint** affiché (ex. `s3.eu-central-003.backblazeb2.com`).
4. **Application Keys** > **Add a New Application Key** :
   - nom : `wosu-upload` ; **Allow access to Bucket(s)** : ton bucket ; **Type of Access** : *Read and Write* ;
   - note le **keyID** et l'**applicationKey** (affichée une seule fois !).
5. Autorise le jeu à envoyer des fichiers (règles CORS). Dans PowerShell, dans le dossier du jeu :
   ```powershell
   powershell -ExecutionPolicy Bypass -File supabase\b2-cors.ps1
   ```
   Il demande la **Master Application Key** (page *Application Keys*, bouton *Generate New Master Application Key* si tu ne l'as pas) et le nom du bucket. Elle sert juste pour cette commande, rien n'est sauvegardé.

## 3. La fonction d'upload (fait le lien entre les deux)

1. Dans Supabase : **Edge Functions** > **Deploy a new function** > **Via Editor**.
2. Nom : **`upload`** (exactement). Remplace le code par le contenu de [`supabase/functions/upload/index.ts`](supabase/functions/upload/index.ts), puis **Deploy**.
3. **Edge Functions** > **Secrets** (ou *Manage secrets*), ajoute :

   | Nom | Valeur |
   |---|---|
   | `B2_KEY_ID` | le keyID de l'étape 2.4 |
   | `B2_APP_KEY` | l'applicationKey de l'étape 2.4 |
   | `B2_BUCKET` | le nom du bucket |
   | `B2_ENDPOINT` | l'endpoint, ex. `s3.eu-central-003.backblazeb2.com` |
   | `MAX_UPLOAD_MB` | `300` (taille max d'un fichier) |

## 4. Devenir admin

1. Pousse `config.js` sur GitHub (`git add -A; git commit -m "config en ligne"; git push`) et attends 1 minute.
2. Ouvre le jeu, clique sur ton nom en haut à droite > **Create an account**, avec le pseudo que tu veux (ex. `Miiso`). Confirme l'e-mail reçu.
3. Dans Supabase : **Table Editor** > table **profiles** > ta ligne > coche **is_admin** > **Save**.
4. Recharge le jeu : tu peux maintenant modérer le Workshop, voir les signalements et publier des maps officielles.

---

### Ce que font les règles de sécurité

- Tout le monde peut **voir** les maps, profils et commentaires ; il faut **un compte** pour publier, commenter ou signaler.
- L'auteur et son pseudo sont écrits par la base, à partir du compte : impossible de se faire passer pour quelqu'un d'autre.
- Chacun ne peut modifier ou supprimer **que ses propres** maps, commentaires et fichiers.
- Masquer une map, fermer un signalement et publier une map officielle : **admins seulement**.
- Les fichiers passent par la fonction `upload`, qui refuse les gens non connectés, les types de fichiers inconnus et les fichiers trop gros.

### Limites gratuites (fin 2026, à vérifier sur leurs sites)

- Supabase : 500 Mo de base de données (largement assez : les fichiers n'y sont pas), 50 000 joueurs actifs par mois. Un projet sans activité pendant 7 jours est mis en pause : il suffit de le relancer depuis le tableau de bord.
- Backblaze B2 : 10 Go de stockage ; téléchargements gratuits jusqu'à 3 fois le stockage par jour.
