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

## 3 bis. Envoi des e-mails (obligatoire pour les vrais joueurs)

Sans ce réglage, Supabase n'envoie les e-mails de confirmation et de mot de passe oublié **qu'aux adresses des membres de ton équipe Supabase**, et seulement quelques-uns par heure. Les autres joueurs ne reçoivent rien.

Solution gratuite avec **Brevo** (300 e-mails par jour, pas besoin de nom de domaine) :

1. Crée un compte sur https://www.brevo.com.
2. **Senders, Domains & Dedicated IPs** > **Senders** > ajoute l'adresse qui enverra les e-mails (ex. ton Gmail) et valide-la.
3. **SMTP & API** > onglet **SMTP** : note le **serveur** (`smtp-relay.brevo.com`), le **port** (`587`), le **login**, puis **Generate a new SMTP key**.
4. Dans Supabase : **Authentication** > **Emails** > **SMTP Settings** > **Enable Custom SMTP** :
   - Sender email : l'adresse validée à l'étape 2 ; Sender name : `wosu!`
   - Host : `smtp-relay.brevo.com` ; Port : `587` ; Username : le login ; Password : la clé SMTP.
5. Dans **Authentication** > **Rate Limits**, monte **Rate limit for sending emails** à `30` par heure.

Les premiers e-mails peuvent arriver dans les **spams** : dis aux joueurs d'y jeter un œil.

## 4. Réglages de sécurité dans Supabase (5 min, recommandé)

Menu **Authentication** :

- **Sign In / Providers > Email** : laisse **Confirm email** activé ; **Minimum password length** : `8` (le jeu impose déjà ses propres règles : 10 caractères, ou 8 en mélangeant les types) ; active **Secure password change** et **Prevent use of leaked passwords** s'ils sont proposés.
- **Rate Limits** : garde les valeurs par défaut (elles bloquent déjà les essais en rafale).
- **Emails > Templates** (optionnel) : traduis les e-mails de confirmation et de mot de passe oublié.

### Anti-robots (optionnel, gratuit) : Cloudflare Turnstile

Empêche les robots de créer des milliers de comptes ou d'essayer des mots de passe.

1. Sur https://dash.cloudflare.com > **Turnstile** > **Add widget** : nom `wosu`, domaine `sabrinaouallal17-netizen.github.io` (et `localhost`), mode *Managed*.
2. Copie la **Site Key** dans `captchaSiteKey` de [`assets/js/config.js`](assets/js/config.js).
3. Copie la **Secret Key** dans Supabase : **Authentication > Attack Protection > Enable Captcha protection**, fournisseur *Turnstile*.

## 5. Devenir admin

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
- Les fichiers passent par la fonction `upload`, qui refuse les gens non connectés, les types de fichiers inconnus, les extensions qui ne correspondent pas, les fichiers trop gros, et les appels venant d'un autre site. Chaque joueur est limité à 30 fichiers par heure et 2 Go par jour.
- Anti-spam : 20 actions par minute et 300 par jour maximum par joueur (publier, commenter, signaler...).
- Pseudos réservés : impossible de s'appeler `admin`, `moderator`, `official`, `wosu`... (pas de faux membres du staff).
- **Bannir un joueur** : Table Editor > `profiles` > coche **banned**. Il peut encore jouer, mais plus rien publier, commenter ni uploader.
- Connexion : après 3 mauvais mots de passe, attente de 30 s, puis 60 s, 120 s... Les mots de passe trop faibles ou présents dans des fuites connues sont refusés (vérification anonyme : le mot de passe ne quitte jamais le navigateur).
- « Mot de passe oublié » répond toujours la même chose, que l'e-mail ait un compte ou non : impossible de deviner qui est inscrit.
- La page a une politique de sécurité (CSP) : elle ne charge du code que depuis elle-même et les services prévus, ce qui bloque la plupart des attaques par injection de code.

### Limites gratuites (fin 2026, à vérifier sur leurs sites)

- Supabase : 500 Mo de base de données (largement assez : les fichiers n'y sont pas), 50 000 joueurs actifs par mois. Un projet sans activité pendant 7 jours est mis en pause : il suffit de le relancer depuis le tableau de bord.
- Backblaze B2 : 10 Go de stockage ; téléchargements gratuits jusqu'à 3 fois le stockage par jour.
