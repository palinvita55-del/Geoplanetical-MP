# Geoplanetical MULTIPLAYER

[Русский](../README.md) · [English](README.en.md) · [简体中文](README.zh-CN.md) · [Deutsch](README.de.md) · **Français** · [Español](README.es.md)

**[Télécharger pour Windows x64](https://github.com/palinvita55-del/Geoplanetical-MP/releases/download/v1.0.0-rc.10/Geoplanetical-Coop-1.0.0-rc.10-win64.zip)** · [Page de la version](https://github.com/palinvita55-del/Geoplanetical-MP/releases/tag/v1.0.0-rc.10) · [Télécharger les 9 captures d’écran](https://github.com/palinvita55-del/Geoplanetical-MP/releases/download/v1.0.0-rc.10/Geoplanetical-MULTIPLAYER-1.0.0-rc.10-screenshots.zip)

Gouvernez un pays avec vos amis, dirigez des États différents ou suivez la campagne sur le globe. Dans un même pays, vous pouvez vous partager la direction du parti au pouvoir ou rejoindre des partis différents et négocier dans des canaux privés.

| Version du mod | Version du jeu | Places | Connexion |
| --- | --- | --- | --- |
| **1.0.0-rc.10** · préversion | Geoplanetical **1.2.8** · build Steam 27533061 | 2 à 8, hôte et spectateurs compris | Réseau local, Radmin VPN |

[Installation](#installation) · [Langue](#langue-des-menus-et-de-la-console) · [Mise à jour](#mise-à-jour) · [Première partie](#première-partie) · [Fonctionnalités](#fonctionnalités) · [Sauvegardes](#sauvegardes) · [Dépannage](#dépannage)

![Deux joueurs ont choisi la Russie dans le salon. L’un dirige le gouvernement, l’autre le Parti communiste](screenshots/coop.png)

*Un pays, deux partis. Pour partager un parti, choisissez les mêmes valeurs dans **Pays** et **Rôle et parti**.*

*Les captures montrent la version russe de rc.7. Depuis rc.9, le calendrier suit toujours le joueur le plus lent. Le bouton qui permettait de régler ce comportement a disparu.*

## Nouveautés de rc.10

- L’hôte envoie les données de chaque journée dès la fin du calcul. Chaque client confirme la journée après avoir appliqué les données, même pendant le téléchargement d’une sauvegarde personnelle.
- Les couches climatiques conservent toute leur précision. L’hôte garde une version précédente de la carte pour chaque connexion, ignore les champs inchangés et envoie uniquement les lignes modifiées lorsque c’est possible.
- Le mod découpe les gros messages en blocs de 16 Kio et ajuste la quantité de données en transit en fonction des accusés de réception. Les mises à jour de la partie passent avant les copies en arrière-plan. Les brefs tests de connexion passent en tête de file.
- Dans **Connexion**, l’hôte voit la file d’attente, les données en transit et la taille de la fenêtre de transmission. Le rythme du calendrier dépend aussi du temps de calcul et de la vitesse à laquelle chaque joueur applique les nouvelles données.

**Passez tout le groupe et le serveur dédié à rc.10.** Le protocole a changé. Depuis rc.8 ou rc.9, effectuez une [mise à jour manuelle](#mise-à-jour).

[Journal des modifications](https://github.com/palinvita55-del/Geoplanetical-MP/releases/download/v1.0.0-rc.10/Geoplanetical-Coop-1.0.0-rc.10-Changes.md) · [Résultats des tests réseau](https://github.com/palinvita55-del/Geoplanetical-MP/releases/download/v1.0.0-rc.10/Geoplanetical-MP-rc.10-results.md)

## Installation

1. Installez Geoplanetical **1.2.8** sur chaque PC. Vérifiez que tout le monde utilise le même build du jeu, la même version du mod et les mêmes mods actifs.
2. Ouvrez [Releases → v1.0.0-rc.10](https://github.com/palinvita55-del/Geoplanetical-MP/releases/tag/v1.0.0-rc.10), dépliez **Assets** et téléchargez **`Geoplanetical-Coop-1.0.0-rc.10-win64.zip`**. Cette archive contient le lanceur et son environnement d’exécution. Les archives **Source code** et **source.zip** servent au développement.
3. Fermez le jeu. Extrayez **tout le ZIP** dans un dossier distinct, par exemple `C:\Games\Geoplanetical MULTIPLAYER`. Gardez les dossiers `web`, `mod` et `runtime` à côté de l’EXE.
4. Exécutez **`Geoplanetical-Coop.exe`**. Dans le menu principal, cliquez sur **Multijoueur**. Laissez le lanceur ouvert jusqu’à la fermeture du jeu.

Le ZIP contient tout le nécessaire pour jouer. Inutile d’installer Rust ou Node.js séparément. Le menu des mods du jeu ne permet pas l’accès au réseau. Le lanceur démarre donc le jeu installé et charge le composant réseau en mémoire, sans copier le jeu ni remplacer les fichiers Steam. Vous pouvez activer ou désactiver **Geoplanetical MULTIPLAYER** dans **Mods**. Pour jouer en réseau, passez par le lanceur.

> Le mod s’appelait auparavant Geoplanetical Coop. Le nom `Geoplanetical-Coop.exe` et l’identifiant du mod restent les mêmes pour préserver votre profil, la disposition des fenêtres et vos archives de campagnes.

<details>
<summary>Démarrer depuis la bibliothèque Steam ou indiquer le chemin du jeu</summary>

Dans l’Explorateur de fichiers, faites un clic droit sur l’EXE et choisissez **Copier en tant que chemin d’accès**. Testez le lancement direct, puis fermez le jeu. Si le champ **Propriétés → Général → Options de lancement** de Steam est vide, ajoutez cette ligne en adaptant le chemin.

```text
"C:\Games\Geoplanetical MULTIPLAYER\Geoplanetical-Coop.exe" --steam-launch %command%
```

Si ce champ contient déjà des options, conservez-les et lancez directement l’EXE. Pour rétablir le démarrage habituel, supprimez uniquement la ligne ajoutée.

Si le lanceur ne trouve pas le jeu, ouvrez PowerShell dans le dossier du mod et indiquez le dossier réel de Geoplanetical.

```powershell
.\Geoplanetical-Coop.exe --game "D:\Games\Geoplanetical"
```

</details>

## Langue des menus et de la console

**Dans le ZIP prêt à jouer de rc.10**, ouvrez **Multijoueur → ⚙** (ou **Мультиплеер → ⚙**), choisissez **Français** et redémarrez le jeu. Vous pouvez aussi choisir **Русский**, **English** ou **Язык игры / Auto** pour suivre la langue du jeu. Certaines commandes restent en russe.

**Dans une version compilée à partir de cette branche**, ouvrez **Multijoueur → ⚙ → Язык** (langue). Les choix disponibles incluent **Русский**, **English**, **Deutsch** et **简体中文** (chinois simplifié). Vous pouvez aussi suivre automatiquement la langue du jeu ou utiliser la traduction française partielle. Ce guide indique le libellé russe des commandes qui restent à traduire.

Chaque participant peut changer la langue instantanément sans quitter le salon. Les noms des joueurs et des serveurs ainsi que les messages restent tels qu’ils ont été saisis. Les nouveaux messages du lanceur suivent le réglage choisi. Les diagnostics du jeu, de Windows et des bibliothèques tierces peuvent conserver leur langue d’origine.

Le lanceur enregistre ce choix dans `%LOCALAPPDATA%\Geoplanetical Coop\language.txt`. Pour définir la langue dès le premier message de la console le temps d’un lancement, utilisez `--lang ru`, `--lang en`, `--lang de` ou `--lang zh`. Pour vérifier la compatibilité en anglais, exécutez cette commande dans PowerShell.

```powershell
.\Geoplanetical-Coop.exe --lang en --compatibility
```

## Mise à jour

**Pour la version prête à jouer de rc.10 et les versions antérieures, effectuez la mise à jour manuellement.** Les anciens lanceurs peuvent signaler une erreur d’accès à GitHub ou une erreur HTTP 301. Le téléchargement est accessible sans connexion à un compte.

1. Sauvegardez la campagne et fermez le jeu. Convenez d’une même version du mod pour tout le groupe.
2. Ouvrez la [liste des versions](https://github.com/palinvita55-del/Geoplanetical-MP/releases) et téléchargez le fichier **win64.zip** qui correspond à votre version du jeu.
3. Extrayez-le dans un dossier distinct et lancez `Geoplanetical-Coop.exe` depuis ce dossier. Actualisez le chemin des raccourcis et les options de lancement Steam si nécessaire. Conservez l’ancien dossier jusqu’à ce que vous ayez vérifié la campagne.

Au premier démarrage, le lanceur met à jour le fichier de description du mod dans votre profil. Si un ancien lanceur réclame son `mod.json` lors d’un retour en arrière, fermez le jeu, mettez le fichier actuel de côté et recopiez le fichier d’origine du dossier `mod` de la version précédente dans `%APPDATA%\Geoplanetical\mods\geoplanetical-coop`.

**Les versions compilées depuis `main`** peuvent rechercher les versions publiques sans connexion à GitHub ni demande des identifiants Git enregistrés.

1. Depuis le menu principal, ouvrez **Multijoueur → ⚙ → Mises à jour**.
2. Pour les versions **rc**, choisissez **Stables et préversions**. Le canal **Versions stables** ignore les préversions.
3. Cliquez sur **Vérifier**. Si une mise à jour est disponible, quittez le salon, revenez au menu principal, cliquez sur **Mettre à jour et redémarrer**, puis confirmez avec **Installer**.
4. Après le redémarrage, vérifiez la version dans le titre de la fenêtre **Jeu en réseau**.

![Canal des versions stables et des préversions avec vérification au démarrage activée](screenshots/updates.png)

**Vérifier GitHub au démarrage** lance la recherche en arrière-plan. Vous confirmez chaque installation. Désactivez la vérification pour jouer hors ligne. Changer de canal ne rétablit pas une ancienne version.

Lorsque le jeu est fermé, exécutez `Обновить.cmd` dans le dossier de la version compilée depuis `main` pour utiliser le canal choisi. Pour les préversions, vous pouvez aussi exécuter `.\Geoplanetical-Coop.exe --update --preview` dans PowerShell.

Si le lanceur a conservé la version précédente, fermez le jeu et lancez `Откатить.cmd` pour la restaurer. La version du jeu dans Steam reste la même.

Après la mise à jour, lancez l’EXE depuis le dossier principal et conservez les sous-dossiers `versions`. Si vous déplacez l’installation, corrigez le chemin dans Steam. Utilisez un nouvel emplacement pour votre première sauvegarde. Revenir à rc.5 nécessite Geoplanetical 1.2.7.

## Première partie

### Hôte

1. Choisissez **Multijoueur → Créer**. Saisissez votre nom, celui du serveur et le nombre de places.
2. Dans **Réseau hôte**, sélectionnez Ethernet ou Wi-Fi pour une partie en réseau local. Si vos amis utilisent Radmin VPN, choisissez son adaptateur. Vous pouvez définir un mot de passe.
3. Cliquez sur **Ouvrir la session → Copier l’invitation**. Envoyez à vos amis l’invitation au format `GC5-…` ou communiquez séparément l’adresse et le code de session. Transmettez le mot de passe à part.

<details>
<summary>Afficher la fenêtre de création du salon</summary>

![Formulaire avec le nom, le réseau, le nombre de places et le mot de passe](screenshots/connect.png)

L’adresse `127.0.0.1` de la capture sert à tester sur un seul ordinateur. Pour jouer sur plusieurs PC, choisissez un adaptateur accessible aux invités.

</details>

### Invité

1. Sélectionnez **Multijoueur → Rejoindre**, saisissez votre nom et collez l’invitation dans le champ du dessous.
2. Saisissez le mot de passe si nécessaire et cliquez sur **Se connecter**.
3. Dans le salon, choisissez un pays et un parti. Tapez le nom du pays et appuyez sur **Entrée** pour le rechercher. Le parti au pouvoir est sélectionné par défaut. Pour observer, cochez **Spectateur · sans pays ni parti**. Cliquez sur **Prêt** et confirmez à nouveau après tout changement de rôle.

**Le réseau local fonctionne sans Internet** si le jeu de base démarre hors ligne. Pour permettre la découverte du salon, l’hôte coche **Показывать в выбранной сети** (afficher sur le réseau choisi) avant de le créer. Les invités ouvrent **Rejoindre → Réseau local → Найти комнаты** (rechercher des salons). Le salon est masqué par défaut. Si un salon est visible et sans mot de passe, toute personne du réseau choisi peut le rejoindre. Le nom du joueur est enregistré sur son PC.

<details>
<summary>Configurer le réseau local et Steam P2P</summary>

Pour une partie en réseau local, utilisez le même routeur ou le même réseau filaire. Vérifiez que Geoplanetical démarre sur chaque PC en mode hors ligne de Steam. Dans Windows, autorisez les connexions entrantes uniquement sur un réseau privé de confiance. Le jeu utilise TCP 41941 via `Geoplanetical-Coop.exe` et la recherche de salons utilise UDP 41942 via `runtime\node.exe`. Si la recherche échoue sur le réseau local ou le VPN, utilisez une invitation. Aucune redirection de port sur le routeur n’est nécessaire en réseau local.

Pour le mode expérimental **Steam P2P**, les deux participants doivent exécuter Steam en ligne. L’hôte choisit ce mode et saisit les SteamID64 des invités en les séparant par des virgules. L’invité indique l’adresse `steam:ID` reçue et le code de session. Une connexion directe peut révéler votre adresse réseau à l’autre joueur. Les connexions entre comptes différents restent à tester. En cas de problème, utilisez le réseau local ou Radmin VPN.

</details>

Lorsque tout le monde est prêt, l’hôte clique sur **Démarrer**. Attendez les états **В игре** (en jeu) et **Смотрит** (en observation) avant de lever la pause. L’hôte charge la campagne et règle la vitesse. Les invités peuvent rejoindre la partie en cours. Utilisez une seule fenêtre de jeu par PC.

### Temps partagé et pause

Utilisez **la barre d’espace ou le bouton de pause** pour suspendre la partie pour tout le monde. Tout joueur qui contrôle un pays peut reprendre à la dernière vitesse choisie par l’hôte. Si aucune vitesse n’a encore été choisie, la partie démarre à la première. La pause automatique à l’ouverture d’une fenêtre chez un invité ne concerne que lui. Les spectateurs mettent uniquement leur propre vue en pause.

**Chaque jour de jeu**, l’hôte attend que tous les joueurs aient appliqué la date en cours. Une connexion lente ralentit le calendrier de tout le groupe. Pendant la transmission, les dates affichées peuvent brièvement différer d’un jour. Le jour suivant commence une fois toutes les confirmations reçues. Le jeu ne rattrape pas le temps perdu. Survolez **Multijoueur** pour savoir qui est encore en cours de synchronisation. Les spectateurs et les personnes sans place de joueur dans le salon ne ralentissent pas le jeu.

Pour changer de pays, revenez au menu principal, choisissez à nouveau le pays et le parti et confirmez que vous êtes prêt. Utilisez **Quitter le salon** pour partir. L’hôte met fin à la partie avec **Fermer la session**. La croix à côté d’un participant déconnecté libère sa place.

![Les deux joueurs ont choisi des pays différents et sont prêts à démarrer](screenshots/lobby.png)

## Fonctionnalités

<details>
<summary>Guide des onglets</summary>

| Onglet | Actions disponibles |
| --- | --- |
| Session | Définir les règles, les admissions, les réservations de places et les modèles |
| Équipe | Répartir les droits, transférer la direction et se mettre d’accord sur les décisions et les tâches |
| Négociations | Créer un groupe, inviter un médiateur et signer un accord |
| Carte | Poser un repère, envoyer des coordonnées, enregistrer un favori ou partager la caméra |
| Archives | Reprendre une campagne, exporter une copie ou changer d’hôte |
| Connexion | Vérifier la latence et le trafic, ouvrir le journal ou redemander les données |
| Monde | Consulter les indicateurs des pays et les événements en mode spectateur |

</details>

### Diriger un même pays ou des États différents

| Mode | Comment jouer |
| --- | --- |
| Même pays et même parti | Choisissez le même rôle et partagez les tâches. Un joueur peut gérer le budget et la construction, un autre la diplomatie et la défense. |
| Même pays, partis différents | Choisissez le même pays et des partis différents. Discutez dans le canal national et préparez vos projets en privé dans celui de votre parti. |
| Pays différents | Dirigez vos États, coordonnez vos actions, faites la paix ou menez des guerres indépendantes. |
| Spectateur | Suivez la carte du monde, les guerres et les changements de frontières sans choisir de pays ni de parti. |

Le premier joueur à choisir un pays en prend la direction. Dans **Équipe**, le dirigeant ou l’hôte répartit les droits dans six domaines. Vous pouvez transférer la direction, partager une liste de tâches et vous concerter sur les décisions de guerre et de paix. Les pouvoirs de chaque parti restent soumis aux règles du jeu. L’hôte peut aussi jouer dans l’opposition.

Chaque joueur donne des ordres dans la limite de ses droits. L’hôte les traite dans l’ordre. Si deux personnes changent le même réglage, la dernière valeur acceptée s’applique. La répartition des postes vous appartient.

<details>
<summary>Afficher la répartition des droits</summary>

![Droits de l’équipe pour l’économie, la défense, la diplomatie, le parti, la construction et les affaires intérieures](screenshots/team.png)

</details>

### Discussion et négociations

La discussion est accessible dans le salon et sur la carte. Écrivez un message et appuyez sur **Entrée** ou cliquez sur **Envoyer**. Réduisez la fenêtre avec **×** ou **Échap**. Le bouton affiche le nombre de messages non lus. L’hôte conserve en mémoire les 80 derniers messages publics, de 320 caractères chacun au maximum. Les nouveaux arrivants peuvent aussi les lire.

- Passez de la discussion générale aux canaux du pays ou du parti, aux messages directs et aux groupes privés. Vous pouvez citer un message, mentionner un joueur ou inviter un médiateur. L’hôte peut épingler des messages importants.
- Dans la fenêtre de paix, envoyez une proposition à un autre pays. Le destinataire voit les conditions et le délai de réponse. Il peut accepter, refuser ou proposer d’autres conditions. L’expéditeur peut retirer son offre avant la réponse.
- Deux pays peuvent déclarer la guerre à la même cible l’un après l’autre. Pour ouvrir des fronts indépendants, chacun déclare sa propre guerre par la voie diplomatique. Les ordres, les scores de guerre et les traités de paix sont distincts. Une province ne peut être attribuée deux fois. Rejoindre un allié vous engage dans la même guerre que lui.
- Dans **Négociations**, vous pouvez aussi signer un accord écrit. Il appartient aux joueurs de le respecter. Pour appliquer les conditions de paix dans le jeu, utilisez la fenêtre de paix habituelle.

![Offre de paix de l’Ukraine à la Russie avec trois réponses possibles](screenshots/peace.png)

<details>
<summary>Paix entre joueurs et guerres indépendantes</summary>

1. Si vous dirigez le gouvernement russe, par exemple, ouvrez la guerre avec l’Ukraine et la fenêtre habituelle de négociation. Choisissez les conditions, vérifiez-les et signez l’offre. Pour une paix blanche, retirez toutes les exigences. La guerre continue pendant l’examen de l’offre.
2. Si un joueur dirige le gouvernement ukrainien, il reçoit une fiche de proposition. Une seule réponse du parti au pouvoir suffit. Après la signature, vérifiez les listes de guerres des deux camps. Le jeu prend la décision pour les pays contrôlés par l’IA.
3. **Faire une contre-proposition** ouvre les négociations. L’offre initiale reste valable jusqu’à l’envoi de la contre-proposition. L’expéditeur peut cliquer sur **Retirer l’offre**. Une offre remplacée ou retirée ne peut plus recevoir de réponse. Chaque version du traité s’applique une seule fois.
4. Le délai de réponse est de 30 jours de jeu, jour de l’envoi compris. Après un refus, l’expéditeur doit attendre 30 jours. L’autre camp peut proposer ses conditions immédiatement. Si le parti signataire perd son autorité, reprenez les négociations depuis le début.

Deux guerres indépendantes ne nécessitent aucun réglage particulier du salon. Il est impossible d’ouvrir une seconde guerre entre les deux mêmes États. Si les deux emplacements de guerre sont déjà occupés, le jeu refuse toute nouvelle déclaration.

Vous ne pouvez pas réclamer une province occupée par un participant à une autre guerre ni prendre la dernière province d’un joueur en multijoueur. Vérifiez à nouveau les provinces disponibles après la première paix. Si le pays existe toujours, le second conflit peut continuer jusqu’à la signature d’un traité distinct.

</details>

### Repères, caméra et plans communs

1. Choisissez un canal de discussion. Ses membres verront les repères qui y sont envoyés.
2. Dans **Carte**, réglez le type, le libellé, la couleur et la durée d’affichage. Faites **Alt + clic droit** sur le point voulu du globe. Le repère reste fixé à ses coordonnées lorsque vous faites tourner le globe.
3. Choisissez deux points pour une flèche. Pour une ligne ou une zone, sélectionnez plusieurs points, puis appuyez sur **Entrée**. **Échap** annule le brouillon.

**Partager les coordonnées** envoie le centre de votre vue. Le destinataire peut s’y rendre avec **Voir sur la carte**. Vous pouvez enregistrer un favori, rassembler le groupe, montrer votre curseur ou autoriser un autre joueur à suivre votre caméra. Vérifiez les destinataires avant le partage. Le partage s’arrête si les membres du canal changent.

<details>
<summary>Afficher les outils de la carte</summary>

![Choix du repère, de la couleur et de la durée, partage des coordonnées et commandes de la caméra](screenshots/map-tools.png)

</details>

### Spectateurs

Un invité peut choisir d’observer dès son arrivée. Les champs du pays et du parti disparaissent et leur sélection est effacée. Chaque spectateur occupe une place. L’hôte reste joueur. Dans une campagne en cours, cliquez sur **Observer**. Le globe donne accès à la carte politique, à la population, au PIB, aux guerres et à l’historique des frontières. Les spectateurs déplacent librement leur caméra et peuvent discuter. Ils ne dirigent aucun pays et leur départ ne suspend pas la partie.

Faites tourner le globe avec la souris, zoomez avec la molette et survolez un territoire pour voir le pays et sa population. Ouvrez **Войны** (guerres) pour voir les camps. L’hôte transmet les changements de date, de frontières et de guerres. **Multijoueur** ou **Échap** ouvre la liste des participants et la discussion. Le cabinet, les ordres, les négociations privées et les sauvegardes sont indisponibles en observation.

Pour jouer, cliquez sur **Retour au salon**, décochez le mode spectateur, choisissez un pays et un parti, puis cliquez sur **Prêt**.

![Globe en mode spectateur sans pays sélectionné](screenshots/world-map.png)

### Connexion et fenêtres

Faites glisser **Multijoueur** avec le bouton gauche de la souris ou sélectionnez-le avec **Tab** et déplacez-le avec **Alt + flèches**. Le jeu mémorise sa position. Déplacez une fenêtre par sa barre de titre et redimensionnez-la par le coin inférieur droit. La connexion, le salon et la diplomatie ont chacun leurs propres réglages. Dans une fenêtre étroite, la discussion passe sous la liste des joueurs. Ajustez l’opacité dans **⚙**.

Survolez le bouton pour obtenir des précisions. Un globe vert indique une connexion normale. L’orange signale une latence d’au moins 250 ms ou une confirmation de journée en attente. Le rouge indique une coupure. Chaque invité voit son ping vers l’hôte. L’hôte voit le ping le plus élevé des invités. L’infobulle précise le nom de la personne et indique si elle est spectatrice. Sans invité, le chiffre disparaît. **Connexion** affiche les statistiques par connexion, le journal des commandes et **Запросить обновление** pour recevoir à nouveau les données du jeu.

| Raccourci | Action |
| --- | --- |
| **Ctrl + Maj + M** | Ouvrir ou réduire la fenêtre multijoueur |
| **Ctrl + Maj + H** | Masquer ou réafficher toute l’interface du mod |
| **Ctrl + Maj + R** | Rétablir la position, la taille et l’opacité initiales des fenêtres |

<details>
<summary>Afficher les statistiques de connexion</summary>

![Onglet Connexion avec ping, variation de latence, coupures et journal des commandes](screenshots/network.png)

</details>

## Sauvegardes

### Continuer seul en tant qu’invité

1. Pendant la campagne, choisissez **Multijoueur → Sauvegarder pour moi** ou **Échap → Sauvegarder**. Pour conserver une date précise, appuyez d’abord sur la **barre d’espace**.
2. Nommez un nouvel emplacement et attendez la confirmation d’écriture. À la fin du transfert, vous disposerez d’un fichier `.gsav` ordinaire sur votre ordinateur.
3. Quittez la campagne et le salon. Chargez la sauvegarde depuis le menu habituel de Geoplanetical 1.2.8. Vous pouvez jouer en solo sans le mod ni l’hôte. Vous retrouvez votre pays et votre parti à la date de la copie.

La copie solo évolue indépendamment de la campagne commune. Les traités de paix acceptés sont conservés. Les offres en attente restent dans la partie en réseau. Dans votre copie, la guerre continue et vous pouvez négocier avec l’IA. Le fichier personnel ne contient ni la discussion, ni l’invitation, ni la liste des joueurs. Les spectateurs ne peuvent pas créer de sauvegarde personnelle.

<details>
<summary>Reprendre un transfert de sauvegarde interrompu</summary>

L’hôte tient compte du calcul de journée déjà en cours. La vitesse reste la même, mais la préparation de la copie peut retarder brièvement le jeu. Même lorsque la barre atteint 100 %, attendez la confirmation d’écriture.

En cas de coupure, laissez le jeu ouvert. L’hôte conserve le transfert inachevé pendant deux minutes au maximum. Le transfert reprend au premier bloc manquant, puis le mod vérifie la somme SHA-256. Aucune donnée incomplète ou endommagée n’est enregistrée dans l’emplacement. Demandez une nouvelle copie si le délai expire, si vous fermez le jeu ou si l’hôte termine la session.

</details>

### Reprendre la campagne en groupe

Créez un nouveau salon et envoyez une nouvelle invitation. La procédure dépend du type de sauvegarde.

| Type | Chargement | Conservation |
| --- | --- | --- |
| Point de contrôle du mod | Dans **Archives**, l’hôte choisit le point selon sa date et la liste des joueurs, puis clique sur **Continuer**. | Les six derniers points non épinglés par campagne et par version du jeu. Les points manuels sont épinglés automatiquement. |
| Fichier `.gsav` ordinaire de l’hôte | Attendez que les invités soient prêts, puis ouvrez le menu de chargement, également accessible par **Charger** dans le salon. Le fichier définit le rôle de l’hôte. Les invités n’ont besoin d’aucun fichier. | Les trois dernières copies automatiques par campagne. Les sauvegardes manuelles et les anciennes copies sans marque de sauvegarde automatique sont conservées. |

L’hôte peut sauvegarder via le menu habituel. **Multijoueur → Sauvegarder** crée un emplacement distinct `Coop-D<jour>-<numéro>`. Par défaut, la sauvegarde automatique se déclenche tous les 30 jours de jeu ou après 10 minutes si la date a changé. Vous pouvez aussi choisir 7 ou 90 jours, ou le mode **Вручную** (manuel).

<details>
<summary>Reprendre une ancienne campagne et rétablir les rôles</summary>

Avant de passer de 1.2.7 à 1.2.8, conservez la copie d’origine. L’hôte peut ouvrir l’ancien point de contrôle et continuer en 1.2.8.

Pour les sauvegardes de 0.5.0 et 0.5.1, le mod cherche sur le PC de l’hôte la dernière liste de participants correspondant à la campagne et à la date. Les places sont attribuées selon les profils locaux, indépendamment du nom affiché dans la discussion. Vérifiez le rôle proposé et cliquez sur **Prêt**. Vous pouvez le modifier avant d’entrer en jeu. Si la liste est inconnue, choisissez les rôles manuellement. Aucun pays n’est attribué aux spectateurs, même si l’ancienne liste en indiquait un.

</details>

### Changer d’hôte

1. Le futur hôte autorise la réception de copies dans **Archives**. L’hôte actuel le désigne comme hôte de secours et clique sur **Changer d’hôte**.
2. Attendez la confirmation et comparez l’identifiant court de la copie à celui des archives. Plusieurs copies peuvent avoir la même date.
3. Tout le monde revient au menu. Le nouvel hôte crée un salon, choisit la copie confirmée dans les archives, sélectionne son pays et son parti et envoie les invitations. Les actions postérieures à la dernière copie transférée peuvent être perdues.

Pour une nouvelle campagne, après avoir quitté le rôle ou après un redémarrage du client, autorisez à nouveau la réception de copies et désignez l’hôte de secours.

L’export `.gcpack` permet de transférer une campagne multijoueur. Il peut contenir la liste des participants, des identifiants de profil et une partie de la discussion générale. Partagez-le uniquement avec des personnes de confiance.

## Dépannage

| Problème | Vérifications |
| --- | --- |
| GitHub renvoie une erreur 404 ou le lanceur signale un refus d’accès | Téléchargez **win64.zip** manuellement depuis [Releases](https://github.com/palinvita55-del/Geoplanetical-MP/releases). Voir [Mise à jour](#mise-à-jour). |
| Le bouton **Multijoueur** manque | Lancez l’EXE du mod, vérifiez **Mods → Geoplanetical MULTIPLAYER** et redémarrez le jeu. Essayez **Ctrl + Maj + H** et **Ctrl + Maj + R**. |
| Un invité ne trouve pas le salon | Vérifiez les adaptateurs et utilisez une invitation. Sur un réseau privé de confiance, le jeu utilise TCP 41941 et la recherche de salons UDP 41942. |
| Accès refusé après une mise à jour | Comparez le jeu, le mod et les autres mods actifs. Lancez `Проверить файлы.cmd` et `Проверить игру.cmd`. Recherchez des conflits avec les mods qui utilisent des scripts. |
| La date reste bloquée | Survolez **Multijoueur**. Si un nom apparaît, attendez la fin de la synchronisation. La partie reprendra automatiquement. En cas de pause, appuyez sur la **barre d’espace**. |
| Un invité perd la connexion | Laissez le jeu ouvert pour la reconnexion. Après un redémarrage, choisissez **Rejoindre → Недавние** (sessions récentes). Si l’hôte a recréé le salon, demandez une nouvelle invitation. |

Les principaux modes de connexion sont le réseau local et Radmin VPN. Steam P2P et la discussion vocale sont expérimentaux. Utilisez un réseau de confiance. Les messages transitent par l’hôte. Gardez vos invitations, fichiers de profil et archives de campagnes privés.

<details>
<summary>Pauses automatiques et reconnexion</summary>

Le mod compare la date, le pays, le parti, les droits et les guerres. Si deux vérifications consécutives confirment un écart, il redemande les données. Utilisez **Actualiser la carte** pour une vérification manuelle.

La déconnexion d’un joueur met la partie en pause pour tout le monde. Appuyez sur la **barre d’espace** après son retour ou la libération de sa place. Vérifiez la dernière action après la reconnexion. Une commande dont le résultat est inconnu n’est pas répétée automatiquement.

Le ping inclut le transfert des données et l’attente du traitement des messages par le mod sur les deux PC. S’il augmente uniquement lors des transferts de sauvegardes, l’hôte peut limiter leur débit dans **Session**. En cas de latence même dans un salon vide, comparez le réseau local et le VPN si vous avez accès aux deux.

En cas de coupure, la place reste réservée jusqu’à cinq minutes. Après un plantage, relancez le lanceur, ouvrez **Rejoindre → Недавние**, sélectionnez le salon et cliquez sur **Se connecter**. Saisissez à nouveau le mot de passe si nécessaire. Pour reprendre votre rôle, il faut la même session ouverte, votre place réservée et le même profil. Un départ volontaire ou une exclusion libère la place. Si l’hôte redémarre, il crée un nouveau salon et charge la copie commune.

</details>

<details>
<summary>Historique des connexions et profil local</summary>

`%LOCALAPPDATA%\Geoplanetical Coop\network-v5.json` conserve jusqu’à six connexions récentes, les salons favoris, les codes d’invitation, les données de reconnexion et jusqu’à 96 listes de participants aux campagnes. Les données de reconnexion restent valables 24 heures après une connexion réussie. La place dans un salon ouvert reste réservée cinq minutes au maximum. Le profil ne stocke pas les mots de passe.

Ne communiquez ce fichier à personne. Dans les sessions récentes, **Очистить** (effacer) supprime l’historique des connexions et les données de reconnexion. Les listes de participants restent dans le profil.

</details>

<details>
<summary>Compatibilité, désactivation et désinstallation</summary>

Si la somme de contrôle de la simulation ne correspond plus après une mise à jour du jeu, attendez une version compatible du mod. Ne remplacez pas les fichiers Steam pour contourner cette vérification. L’interface de débogage locale du lanceur sur `127.0.0.1` doit rester accessible uniquement depuis cet ordinateur.

Pour désactiver le mod, décochez-le dans **Mods** et redémarrez le jeu. Pour le retirer complètement, fermez le jeu et le lanceur, retirez la ligne ajoutée dans Steam et conservez les campagnes qui vous intéressent. Supprimez le dossier d’installation du mod et `%APPDATA%\Geoplanetical\mods\geoplanetical-coop\mod.json`. Pour effacer aussi l’historique et les listes de participants, vous pouvez supprimer le fichier de profil séparément. Conservez les sauvegardes ordinaires et les autres mods.

</details>

## Pour aller plus loin

[120 fonctionnalités et limites (en russe)](../ВОЗМОЖНОСТИ.md) · [Tests pour les développeurs (en russe)](TESTING.md) · [Galerie](screenshots) · [Toutes les versions](https://github.com/palinvita55-del/Geoplanetical-MP/releases)

## Compiler à partir des sources

Ces instructions concernent cette branche. Pour les versions publiées, consultez les [sources de rc.10 pour Geoplanetical 1.2.8](https://github.com/palinvita55-del/Geoplanetical-MP/tree/v1.0.0-rc.10#сборка-из-исходников) ou l’[archive de 0.5.1 pour Geoplanetical 1.2.7](https://github.com/palinvita55-del/Geoplanetical-MP/tree/v0.5.1).

Pour jouer, utilisez l’archive win64. Elle contient quatre modules de vérification intégrés au jeu. L’archive des sources comprend tous les tests, le code du lanceur et les paramètres de compilation. Extrayez-la dans un dossier distinct. Si vous utilisez cette archive, exécutez `git init` dans ce dossier pour que le lanceur reconnaisse la copie de travail sans manifeste de version.

La compilation du lanceur nécessite Rust avec prise en charge de l’édition 2024 et les outils MSVC. Pour l’exécuter, placez le binaire Windows 64 bits de Node.js 24.22.1 dans `runtime/node.exe`. Le ZIP prêt à jouer contient déjà les deux exécutables.

```powershell
cargo test --locked --release
cargo build --locked --release
Copy-Item -LiteralPath .\target\release\geocoop.exe -Destination .\Geoplanetical-Coop.exe
```

`src` contient le lanceur et le transport réseau. `web` regroupe l’interface, les sessions réseau et l’adaptateur du jeu. Les tests sont dans `tests`. Le fichier `docs/TESTING.md` de l’archive des sources présente les commandes et les résultats attendus. Les licences tierces figurent dans [THIRD-PARTY-NOTICES.txt](../THIRD-PARTY-NOTICES.txt) et [runtime/LICENSE](../runtime/LICENSE).
