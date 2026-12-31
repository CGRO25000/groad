# Groad

Navigation GPS off-road, hors ligne : voiture, moto, quad, vélo, randonnée. Application web installable (PWA), ou application Android : tout reste sur l'appareil, sauf ce que l'on choisit d'envoyer à un service en ligne (suivi en direct, synchronisation chiffrée, suggestions, et statistiques d'usage si on les accepte ; voir « Base de données en ligne »).

## Développer

```
npm ci
npm run dev        # serveur de développement
npm test           # tests unitaires
npm run build      # types + build de production (dist/)
npm run e2e        # tests de bout en bout sur le build (PW_CHANNEL=msedge pour utiliser un navigateur installé)
npm run icons      # régénère les icônes PWA depuis public/icon.svg
npm run phone      # simulateur téléphone dans le navigateur (cadre, GPS simulé, services simulés, guide des améliorations)
npm run phone:touch  # vraie fenêtre tactile (Pixel 7) avec les services simulés ; -- --small pour un petit téléphone, -- --live pour les vrais services
```

## Confort sur téléphone

- Les données GPS se replient en une pastille (signal et vitesse) ; un toucher les déplie. Elles se masquent quand un panneau est ouvert.
- Les feuilles du bas suivent le doigt, vers le haut comme vers le bas : un glissé court change d'un cran (agrandie, réduite), un grand glissé la monte tout en haut de la page (plein écran) ou la descend tout en bas (seule la poignée reste). Un toucher sur la poignée ramène la taille normale ; au clavier, flèches haut/bas, Début et Fin. Sur un petit écran, les boutons latéraux se retirent quand il reste peu de carte, et la barre d'outils de l'éditeur ne garde que ses icônes.
- « Naviguer » affiche durée, distance et difficulté à côté du bouton « Démarrer la navigation », toujours visibles ; la carte se cadre au-dessus de la feuille.
- Clavier à l'écran : dès qu'un champ de texte est actif et que le clavier rogne l'écran, les feuilles du bas se posent au-dessus de lui et ne dépassent pas la zone visible, les boutons flottants et l'échelle de la carte s'effacent, et dans l'éditeur de parcours les chiffres clés et la barre d'outils laissent la place aux adresses proposées. Le champ actif reste visible dans sa feuille, un toucher sur la carte referme le clavier, de même que le choix d'un lieu ou d'un point (c'est géré par `src/app/useKeyboard.ts`, qui publie `--kb-h` et `--vv-h`).
- Toucher la carte choisit un point, sans ouvrir de menu : sa fiche propose « Y aller » (ouvre « Naviguer » avec ce point pour destination, l'itinéraire se calcule aussitôt) ou un repère. Un autre toucher le déplace, la croix le retire ; un double toucher zoome sans rien choisir, et les lieux et repères déjà affichés gardent leur propre fiche. Le point n'est pas choisi pendant une édition, un enregistrement, une navigation, une mesure ou la pose d'un lieu.
- Au plus deux notifications à la fois ; le rappel de sauvegarde n'apparaît jamais en pleine navigation, enregistrement ou création de parcours.
- Dans les listes, toucher une carte ouvre son détail (chevron) ; le détail s'ouvre en haut, et « Importer un fichier » et « Scanner un QR code » tiennent sur une ligne.
- **Même affichage sur tous les téléphones** : toute l'interface est dessinée en `rem`, et Android multiplie la taille de texte par défaut par le réglage « taille de police » du téléphone. `index.css` fixe donc la base à 16 px ; Réglages › Ergonomie › « Suivre la taille de texte du téléphone » (désactivé par défaut) rend la taille du système pour qui en a besoin (`data-text-size` sur `<html>`, lu avant le premier affichage par `index.html`). L'application Android force aussi le zoom du texte à 100 % (`MainActivity.java`). La barre d'actions du bas tient sur un écran de 320 px (et défile au lieu de déborder si la police est agrandie). Un navigateur trop ancien (sans `color-mix` ni les unités `dvh`, c'est-à-dire avant Chrome 111) affiche un bandeau qui demande de le mettre à jour (`src/app/browserSupport.ts`). `e2e/display.e2e.ts` vérifie l'absence de débordement sur huit tailles d'écran (320×568 à 768×1024, paysage compris) et simule une police système agrandie.

## Simulateur téléphone

`npm run phone` ouvre `/phone.html` : l'application dans un cadre aux dimensions d'un téléphone (iPhone SE à Pro Max, Pixel, très petit écran, paysage), avec :

- **Voir les améliorations** : un bouton par fonction (feuille qui suit le doigt, adresse exacte, viseur de l'éditeur, recalcul, pannes) qui ouvre l'écran concerné et dit quoi regarder. « Préparer la démo » donne les accords nécessaires au profil du cadre, place le véhicule près de Sonceboz et importe trois parcours d'exemple (créez d'abord un profil dans le cadre).
- **Services en ligne simulés** (`public/demo-services.js`) : recherche d'adresse (Photon, Nominatim, Open-Meteo), itinéraires BRouter, sans Internet ; les tuiles de carte restent réelles. On peut régler le délai de réponse, mettre Photon en panne, ralentir le serveur d'itinéraire ou le rendre instable.
- **Position GPS simulée** : suit un parcours ou une trace enregistrés à la vitesse voulue, avec un curseur « Écart au parcours » pour provoquer un recalcul.

La souris remplace le doigt dans le cadre. `npm run phone:touch` ouvre une vraie fenêtre de navigateur en mode tactile (poignées agrandies, point qui monte au-dessus du doigt) : Edge ou Chrome doit être installé. Le profil d'essai y est créé en mémoire seulement. Ces deux outils ne sont pas inclus dans la version publiée (`GROAD_PHONE=1` les garde dans `dist/`).

## Outils de terrain

Panneau « Outils » (carte, colonne de gauche), classé du plus utile au moins utile (le Garage en quatrième, l'Aide en dernier) ; « Marquer ici » est un bouton de la carte, à droite, et n'est donc pas dans la liste.

- **Marquer ici** : pose un repère à la position GPS en un toucher (danger, passage difficile, barrière, source, point de vue, bivouac), avec note et photos. Il apparaît sur la carte, dans la sauvegarde, et dans le road book des parcours passant à moins de 75 m.
- **Coordonnées** : position en WGS84 (décimal et DMS), Suisse MN95 (LV95), France Lambert-93 et plus code, copie et message de secours prêt à envoyer. Recherche par coordonnées (tous ces formats, plus code court complété par la zone affichée).
- **Retour au départ** : guidage par la trace déjà parcourue (enregistrement en cours, ou fil d'Ariane du GPS d'au moins 150 m).
- **Mesurer** : distance cumulée, cap, altitudes et dénivelé entre des points posés sur la carte (relief du modèle de terrain).
- **Inclinomètre et boussole** : pente, dévers et cap d'après les capteurs du téléphone fixé sur le véhicule, avec mise à zéro. Les capteurs ne sont testables que sur un vrai téléphone ; seuils de prudence indicatifs.
- **Statistiques et entretien** : kilomètres, heures et dénivelé par année et par véhicule ; rappels d'entretien (vidange, chaîne, pneus…) calculés d'après les traces enregistrées avec ce véhicule. Un rappel peut se compter en kilomètres, en heures de sortie (durée des traces) ou en mois : le premier seuil atteint le déclenche.
- **Garage** : accès direct depuis Outils aux véhicules, au manuel d'entretien et à la vue 3D (voir « Garage » ci-dessous).
- **Suivi en direct** : un lien que l'on envoie à un proche, qui voit votre position sur une carte, en direct, dans son navigateur (voir « Suivi en direct » ci-dessous).
- **Sécurité** : détection de chute, minuterie de retour, contact d'urgence et demande d'aide (voir « Sécurité » ci-dessous).
- **Cartes hors ligne** : télécharger une zone de 5 à 30 km sans parcours (voir « Cartes hors ligne par zone » ci-dessous).
- **Aide** : guide d'utilisation (voir « Aide et suggestions » ci-dessous).
- **Suggestions** : un formulaire pour proposer une amélioration ou signaler un problème (voir « Aide et suggestions » ci-dessous).

Les conversions suisses utilisent des formules approchées (environ 1 m) : à ne pas employer pour du cadastre.

## Aide et suggestions

**Aide** : Outils › « Aide », Réglages › « Guide d'utilisation », ou le lien de la carte de bienvenue. Une quinzaine de sujets dépliables (premiers pas, naviguer, créer, suivre, enregistrer, importer et sauvegarder, voyages, hors ligne, 3D, outils, garage, suivi en direct, réglages, données et services en ligne, dépannage), une recherche qui ignore accents et ordre des mots, et un bouton qui ouvre l'écran décrit. Le contenu est dans `src/features/help/helpTopics.ts` : à mettre à jour avec les fonctions.

**Suggestions** : Outils › « Suggestions » (ou depuis l'aide et les réglages). Type (idée, problème, autre), message, contact facultatif et informations techniques facultatives (version, navigateur, taille d'écran, langue, connexion : jamais la position ni les parcours). Chaque suggestion est d'abord gardée sur l'appareil (« Mes suggestions » : copier, partager, supprimer avec annulation) ; rien ne part sans un toucher sur le bouton. Le canal de réception se fixe à la compilation (`.env.example`) :

| Réglage | Effet |
| --- | --- |
| `VITE_FEEDBACK_URL` (HTTPS, ou `http://localhost` en développement) | « Envoyer » fait un `POST` JSON `{ kind, message, contact, createdAt, app }` (`app` : informations techniques ou `null`) ; toute réponse 2xx vaut réception, l'envoi en erreur peut être relancé depuis la liste. Le service fourni dans `api/` (`POST /api/feedback`, voir « Service d'API ») convient ; un autre doit autoriser l'origine de l'application (CORS) et limiter le débit. |
| `VITE_FEEDBACK_EMAIL` | « Écrire l'e-mail » ouvre la messagerie de l'utilisateur avec le message prérempli. |
| aucun | « Enregistrer sur cet appareil » : l'utilisateur copie ou partage la suggestion. |

Le service de réception, s'il existe, s'ajoute au tableau des services tiers ci-dessous.

## Garage

Outils › Garage (ou Réglages › Garage) : chaque véhicule a un type (4x4, moto, quad, VTT), une marque, un modèle, une année modèle (facultative), un réservoir, une consommation, un aspect sur la carte.

- **Catalogue** : plus de 1 500 modèles (motos, quads, 4x4, voitures, utilitaires, VTT) proposés à la saisie, même avec une faute de frappe (« husqvarma », « fe350 »). Aucune liste ne peut être exhaustive : la saisie reste libre, un modèle absent du catalogue prend le gabarit le plus proche de sa marque.
- **Fiche d'un véhicule** (bouton « Manuel et 3D ») : trois onglets.
  - *Vue 3D* : rendu de studio (reflets, ombre douce) du gabarit du véhicule (moto tout-terrain, trail ou routière, quad utilitaire ou sport, 4x4, pick-up, voiture, fourgon, VTT), à la couleur du véhicule : il tourne seul, se fait pivoter et zoomer au doigt, et une *vue technique* rend la carrosserie transparente pour montrer moteur, transmission et châssis. Choisir un organe y amène la caméra. Des repères signalent les organes à entretenir (vert : en ordre, orange : bientôt, rouge : à faire) ; un toucher ouvre la fiche de l'organe avec sa fréquence et ses instructions. La liste des organes donne le même accès sans la 3D, et remplace la vue si WebGL est absent. Le moteur 3D (Three.js) ne se charge qu'à l'ouverture de l'onglet. Les modèles sont générés par le code : proportions et emplacements approximatifs, pas des plans du constructeur.
  - *Manuel* : fiche technique, liste des entretiens et recherche tolérante dans les instructions (« vidnage », « quand changer la chaîne ? »).
  - *Rappels* : suivre un entretien du manuel ou tous d'un coup ; ils se comptent en heures et kilomètres d'après les traces enregistrées, puis se retrouvent dans « Statistiques et entretien ».
- **Manuel officiel du constructeur** : un bouton de la fiche ouvre, dans un nouvel onglet, la page des manuels de la marque pour 17 constructeurs (KTM, Husqvarna, GasGas, Yamaha, Honda, Kawasaki, BMW, BMW Motorrad, Can-Am, Polaris, CFMOTO, Beta, Sherco, Rieju, Royal Enfield, Harley-Davidson, Indian) ; vous y choisissez votre modèle et votre année. Pour une centaine d'autres marques (motos, quads, 4x4, voitures, utilitaires, VTT électriques), il lance une recherche limitée au site officiel de la marque, avec le modèle et l'année ; sans site connu, c'est une recherche web du manuel du propriétaire. Seul un lien est ouvert, en vous laissant choisir : aucun manuel n'est copié ni stocké dans l'application ou sur l'appareil, et la requête (marque, modèle, année) ne part vers le moteur de recherche que lorsque vous touchez le bouton.
- **Exemple** : « Exemple : Husqvarna FE 350 Enduro » crée la moto avec son manuel détaillé et ses rappels. Les intervalles (huile, soupapes, filtre à air, liquide de frein…) dépendent de l'année modèle (2023 et avant, 2024 et après) ; sans année, les plus prudents sont retenus. Ils viennent du carnet d'entretien Husqvarna tel que relayé par des guides ; les autres (bougie, piston, roulements…) sont marqués « indicatif ». Les autres véhicules reçoivent un manuel générique de leur gabarit, entièrement indicatif.

Le manuel est un résumé simplifié : le manuel du constructeur et votre atelier font foi, en particulier pour les couples de serrage, les quantités et les organes de sécurité.

## Guidage

Pour les nouveaux itinéraires calculés, les intersections, bifurcations et sorties de rond-point fournies par BRouter sont annoncées à l'avance ; le préavis augmente avec la vitesse. Les annonces vocales s'activent depuis le panneau de navigation ou les réglages.

**Profil d'altitude** : « Naviguer » montre le profil de l'itinéraire calculé (avec le dénivelé + et −) avant de démarrer ; le panneau de navigation, développé par son chevron, le garde avec un point à la position du véhicule, et toucher le graphique place un repère sur la carte. Un parcours enregistré réutilise son profil ; sinon (itinéraire rapide, trace, tracé recalculé) les altitudes sont lues dans les tuiles de relief, déjà en mémoire si la carte a été téléchargée ; sans elles, le profil l'indique sans bloquer le départ.

Les parcours créés avant cette amélioration, les traces GPX et les recalculs locaux n'ont pas toujours de données d'intersection : le bandeau indique alors « Guidage simplifié ». Pour obtenir les indications détaillées, calculez un nouvel itinéraire en ligne. Les noms de rues, voies de circulation et fermetures en temps réel ne sont pas garantis : suivez la signalisation et gardez la maîtrise du véhicule.

**Recalcul** : hors du parcours, l'application calcule un trajet depuis la position actuelle jusqu'à un point du parcours situé devant (d'autant plus loin que l'on s'en est éloigné). Si ce trajet est démesuré par rapport à la distance à vol d'oiseau, une jonction plus lointaine est essayée et la plus courte au total est gardée. Si le véhicule a roulé pendant le calcul et n'est plus près du nouveau tracé, le calcul repart de sa position. Un serveur qui ne répond pas est abandonné au bout de 12 s (après une nouvelle tentative) : la navigation ne reste jamais bloquée sur « Recalcul… ».

## Suivi en direct

Outils › « Suivi en direct » : l'application envoie la position au service de suivi toutes les 10 secondes en roulant (30 secondes à l'arrêt) et donne un **lien** (`/live.html#identifiant`) à transmettre par message, WhatsApp, SMS ou QR code. La personne qui l'ouvre voit la position, la vitesse, le cap, la trace déjà parcourue et, si on le souhaite, le tracé de la navigation en cours, dans un navigateur, sans compte ni installation. Un rappel « Position partagée » reste en haut de la carte tant que le partage est actif, avec une bulle violette « Arrêter le partage de position » (pictogramme de position barrée), volontairement différente de la bulle rouge qui arrête la navigation ; pendant une navigation, cette bulle violette se place aussi juste à côté de la rouge. Le partage reprend après un rechargement, s'arrête de lui-même au bout de 24 h, et l'arrêt est renvoyé au retour du réseau s'il n'a pas pu l'être.

- Le lien est un secret : 16 octets aléatoires, placés dans le fragment de l'adresse (jamais envoyé aux journaux de l'hébergeur). La clé d'écriture reste sur l'appareil et n'est pas dans le lien.
- Un site web ne peut envoyer la position que **application ouverte, écran allumé** (l'écran est maintenu allumé pendant le partage). Un suivi écran verrouillé demanderait une application native.
- Aucune donnée n'est envoyée tant que l'utilisateur n'a pas touché « Démarrer le partage en direct » (ou « Partager mon trajet » en navigation).
- **Avancement et arrivée** (quand le tracé est partagé) : la page de suivi projette la position sur le tracé et affiche le parcouru, le restant, la barre de progression et l'**heure d'arrivée estimée** (distance restante ÷ vitesse récente lissée ; « — » tant que la personne ne roule pas). L'arrivée est constatée à 120 m ou moins de la fin (après 60 % du parcours pour une boucle) et retenue même quand le partage s'arrête ensuite : la page dit alors « Arrivé à destination », sinon « Trajet terminé ». Tout est calculé sur la page : aucun champ de plus côté serveur. `src/features/live/tripProgress.ts`.
- **Arrêter le partage à mon arrivée** (par défaut avec un tracé) : à l'arrivée de la navigation, la dernière position part tout de suite, puis le partage s'arrête 30 s plus tard (le temps que la page de suivi la voie).
- **« Me prévenir à l'arrivée »** (page de suivi) : notification du navigateur (avec accord), bip, vibration et titre de l'onglet, **tant que la page reste ouverte** ou en arrière-plan : un site ne peut pas être réveillé une fois fermé (il faudrait un service de notifications push). À l'arrivée, « Prévenir un proche de mon arrivée » prépare aussi un message « Bien arrivé » dans la messagerie choisie.
- **« Partager mon trajet »** (bouton « Options » du panneau de navigation, ou bouton du panneau sur grand écran) est le bouton de partage unique de la navigation : un toucher démarre le partage avec le tracé et l'arrêt à l'arrivée, puis le panneau « Suivi en direct » propose « Envoyer le lien ». Si un partage sans tracé était déjà actif, le tracé s'y ajoute (même lien). La page de suivi affiche l'heure d'arrivée, le restant, la vitesse, le cap et la durée en route.

### Position envoyée une fois

« Partager ma position » (écran GPS et enregistrement) envoie un lien `live.html#pos=lat,lng,précision,heure&n=nom` : la position est dans le fragment (jamais envoyé à un serveur), et la page de suivi la montre sur une carte Groad, avec l'heure de la mesure, un bouton Itinéraire, la copie des coordonnées et un avertissement quand elle date de plus de 15 minutes. Aucun service en ligne n'est utilisé. `src/features/share/positionLink.ts`.

### Partager un trajet

« Partager le trajet » (itinéraire rapide, icône de chaque parcours de « Mes parcours ») ouvre la feuille de partage de l'appareil avec le lien `#r1=…` du tracé simplifié ; le destinataire l'ouvre dans Groad et confirme l'import. `src/features/share/shareRoute.ts`.

Service attendu (même site, `/api/live` ; `VITE_LIVE_API_URL` en désigne un autre qui autorise l'origine de l'application). Il est fourni dans `api/` (voir « Service d'API ») : sans lui, le panneau répond que le suivi n'est pas disponible.

| Requête | Rôle |
| --- | --- |
| `POST /api/live` avec `{ name, route, returnBy? }` | crée le partage ; répond `201 { id, key }` (`id` : 22 caractères base64url, `key` : clé d'écriture secrète) |
| `PUT /api/live/{id}` avec `Authorization: Bearer <key>` et `{ position: { lng, lat, accuracy, speed, heading, at }, route?, returnBy? }` | met à jour la position (et le tracé ou l'heure de retour s'ils changent ; `returnBy` : ms, `null` pour l'effacer) ; `204` ; `401`, `403` ou `404` si le partage est fini ou la clé fausse ; `429` au-delà d'une mise à jour toutes les 2 s |
| `DELETE /api/live/{id}` avec `Authorization: Bearer <key>` | arrête et efface la position ; `204` |
| `GET /api/live/{id}` | lecture publique : `{ name, route, position, returnBy, ended, startedAt, updatedAt, now }` (`now` : heure du serveur) ; `404` si inconnu ou expiré |
| `GET /api/live?ids=a,b,c` | lecture de 1 à 10 partages d'un coup (sortie de groupe) : `{ now, shares: { <id>: instantané ou null } }` |

Le serveur doit valider chaque champ (bornes, tailles), comparer la clé par empreinte, refuser plus d'une mise à jour toutes les 2 s par partage, effacer la position à l'arrêt et au plus tard 12 h après la dernière mise à jour, et répondre `Cache-Control: no-store`.

## Sécurité

Outils › « Sécurité ». Rien ne part tout seul vers les secours ni vers un proche : l'application prépare l'alerte, vous l'envoyez d'un toucher.

- **Détection de chute** : tant que le GPS est actif, les capteurs de mouvement guettent un choc violent (4,5 g, ou 6,5 g en sensibilité « prudente ») alors que le véhicule roulait à plus de 9 km/h, suivi de 6 secondes d'immobilité sans reprise de la route. Un compte à rebours de 30 secondes (son et vibration) demande « Je vais bien » ; sans réponse, l'alarme sonne et l'écran propose d'appeler les numéros d'urgence du pays choisi (112 par défaut ; en Suisse aussi 144, 117, 118 et la Rega, en France le 15, 17 et 18, etc.), d'appeler ou d'écrire au contact d'urgence (SMS, WhatsApp, partage) avec un message contenant la position et le lien de suivi. Le suivi en direct démarre alors tout seul (réglable). Sur iOS, l'accès aux capteurs se demande au moment de l'activation.
- **Minuterie de retour** : une heure de retour annoncée ; à son terme, même compte à rebours (2 minutes), avec « Je suis rentré » ou « Encore 30 minutes ». Quand le suivi en direct est actif, l'heure est aussi envoyée au service : la page de suivi affiche « heure dépassée de N min », même si le téléphone ne répond plus.
- **Limites** : un site web ne tourne que si Groad reste ouvert, écran allumé, avec le GPS actif. La détection est réglée sur des chocs de véhicule (pas sur une chute à pied lent) et n'a pas été étalonnée sur des chutes réelles : seuils indicatifs, à essayer avec « Essayer l'alerte ». Ce n'est pas un appareil de secours.

## Sortie de groupe

Outils › Suivi en direct › « Sortie de groupe » : chacun démarre son partage, puis colle le lien de suivi des autres. Chaque membre apparaît sur la carte (repère coloré et nom), avec sa distance, l'âge de sa position, sa vitesse et un éventuel retard sur son heure de retour ; le plus éloigné est signalé. « Copier le lien du groupe » donne un lien `live.html#a,b,c` qui ouvre une page de suivi de tout le groupe, sans application. 10 membres au plus ; la lecture passe par `GET /api/live?ids=`.

## Cartes hors ligne par zone

Outils › « Cartes hors ligne » télécharge fond de carte et relief dans un rayon de 5, 10, 20 ou 30 km autour du centre de la carte ou de votre position, sans parcours. La zone atteint le zoom 14 (celui du routeur local) : dans la zone, « Naviguer » et les recalculs en navigation se calculent sur l'appareil, sans réseau (même algorithme approximatif que pour le recalcul). « Naviguer » se rabat aussi sur ce calcul local quand le serveur d'itinéraire ne répond pas et que les cartes sont déjà là.

## Synchronisation entre appareils

Réglages › « Synchronisation entre appareils ». Un code de 20 caractères tiré au hasard (près de 100 bits) reste sur l'appareil ; il donne, par PBKDF2 (600 000 itérations), un identifiant, une clé d'accès et une clé de chiffrement AES-256-GCM distincts. La sauvegarde (celle du fichier, sans les photos, 8 Mo au plus) est chiffrée sur l'appareil puis envoyée à `PUT /api/sync/{id}` ; le service ne voit que des octets illisibles et l'empreinte de la clé d'accès. « Récupérer » la déchiffre et ouvre l'écran de restauration habituel : rien n'est remplacé sans confirmation. Sans le code, la sauvegarde est perdue pour tout le monde ; elle est effacée du service après un an sans renouvellement.

## Économie de batterie, langues, rapports de plantage

- **Économie de batterie** (Réglages) : jamais, automatique (sous 20 % hors charge, si le navigateur donne le niveau) ou toujours. Elle retire les animations, dessine la carte en résolution standard, n'allume pas la 3D en navigation et espace par deux les envois du suivi en direct et par trois les lectures du groupe.
- **Langues** (Réglages) : français, allemand, italien, anglais. Le texte français sert de clé (`src/i18n`, `t('…')`) : un texte sans traduction reste en français. Sont traduits la barre du bas, les boutons de la carte, Outils, les titres de Réglages et les nouvelles fonctions ci-dessus ; le reste de l'interface (aide, garage, parcours…) est encore en français. Un test vérifie que tout texte passé à `t()` a ses trois traductions.
- **Rapports de plantage** (Réglages, seulement si `VITE_FEEDBACK_URL` est défini) : désactivés par défaut ; si l'utilisateur les accepte, une erreur qui arrête l'application envoie au service de suggestions (kind `crash`) son message, sa pile d'appels, la version et le navigateur, dont les nombres décimaux (coordonnées), adresses e-mail et identifiants de suivi sont retirés. Un rapport par 10 minutes au plus.

## Créer et modifier un parcours

Panneau « Créer » : départ et arrivée par adresse (numéro de rue compris), ma position ou toucher sur la carte, étapes, boucle, véhicule, terrain, difficulté et, pour les véhicules à moteur, « Éviter les péages » / « Éviter les autoroutes ». Sur téléphone, les chiffres clés (distance, dénivelé, durée, difficulté) restent visibles en haut de la feuille même réduite, et les réglages de véhicule et de boucle se déplient d'un toucher.

- **Adresse exacte** : la liste distingue adresses, communes et lieux. Quand la saisie ressemble à une adresse (« 12 rue du Midi Bienne ») sans résultat portant le numéro, « Chercher l'adresse exacte » (ou Entrée) interroge le service d'adresses exactes.
- **Fautes de frappe** : si aucun nom ne correspond à la saisie (« Biene », « Besanson », « St Imier », « 2605 Sonceboz Suisse »), l'application cherche aussi le début des mots, les abréviations développées et la saisie sans numéro ni pays (trois requêtes de plus au plus, seulement dans ce cas), classe les noms par ressemblance (accents, tirets, inversions et confusions courantes comme s/c tolérés) puis par proximité de la carte, et l'indique au-dessus de la liste (« Pas de nom identique »). Les arrêts et quais d'une même gare ne font qu'une ligne, classée après la commune. Si Photon ne répond pas, il est laissé de côté 30 secondes pour ne pas attendre son délai à chaque frappe, et les villes de secours bénéficient de la même tolérance.
- **Modifier le tracé au doigt** : glisser un point le déplace (il monte au-dessus du doigt pour rester visible, avec une légère vibration) ; toucher un point milieu ou appuyer longuement sur le tracé en crée un ; toucher un point le sélectionne. Les poignées sont plus grandes sur écran tactile.
- **Viseur** : un réticule au centre de la carte visible permet de poser (« Ajouter ici ») ou de déplacer le point sélectionné (« Déplacer ici ») avec précision, sans que le doigt masque la carte ; la feuille se réduit d'elle-même. Le point sélectionné se supprime depuis la barre au-dessus de la feuille. Annuler et rétablir restent dans la barre d'outils.
- **Poser au toucher** : tant que l'option est désactivée, un toucher sur la carte désélectionne le point ou rappelle comment ajouter un point (une fois par session), avec un bouton pour l'activer.
- **Départ et arrivée** : le parcours affiché porte au départ un repère en goutte à la couleur et au symbole du parcours, et à l'arrivée un repère à damier (sur une boucle, le départ seul) ; la destination de la navigation rapide et l'arrivée d'un voyage ont le même damier. Les pointes des repères sont sur les extrémités du tracé.
- **Légendes** : « Type de voie » (pastilles au trait de la couleur de la voie) et « Pente du profil » (échelle graduée de six bandes avec le pourcentage sous chacune, les bandes absentes du profil étant atténuées) sont titrées et séparées, pour ne pas confondre les deux jeux de couleurs.
- **Sections** : dans les panneaux (réglages, détail d'un parcours, voyage, création), chaque section est un cadre à liseré avec un titre précédé d'un repère de couleur ; `src/components/SectionCard.tsx`.

## Calcul d'itinéraire

Les requêtes au serveur d'itinéraire ont un délai maximal de 20 s et sont rejouées une fois en cas de panne réseau, de dépassement de délai ou de serveur surchargé. Les itinéraires déjà calculés pendant la session sont réutilisés (annuler, rétablir, revenir à un réglage), le profil du véhicule est envoyé dès le choix du véhicule, et la navigation rapide part de la position déjà connue sans attendre un signal plus précis. Dans un voyage, les lieux de pause d'une journée se cherchent ensemble.

**Éviter les péages et les autoroutes** (4x4, moto et quad) : deux options dans « Créer › Véhicule et terrain », dans « Naviguer » (« Sans péages », « Sans autoroutes »), dans l'itinéraire automatique d'un voyage et, par défaut, dans Réglages › Création de parcours. Le choix est mémorisé avec chaque parcours (et son fichier, sa sauvegarde, son partage) et repris par les recalculs en navigation. Pour BRouter, les voies `toll=yes`, `motorway`, `motorway_link` et `motorroad=yes` coûtent 30 fois plus cher ; le routeur local de secours applique le même surcoût aux voies à péage et aux autoroutes des tuiles. Éviter n'est pas interdire : si aucune autre voie n'existe, le trajet les emprunte quand même. La vignette autoroutière suisse n'est pas un péage au sens d'OpenStreetMap : seule l'option « autoroutes » l'évite. Un profil différent est envoyé au serveur par combinaison de réglages ; le vélo et la randonnée ne sont pas concernés.

**Un maximum de virages** (moto) : même emplacement que les deux options précédentes (« Créer › Véhicule et terrain », « Naviguer », itinéraire automatique d'un voyage, Réglages › Création de parcours). Le profil BRouter de la moto reçoit un `curvyfactor` : les petites routes sinueuses (secondaires, tertiaires, chemins) coûtent moins cher que les grands axes (autoroutes, voies rapides, nationales), et les carrefours pénalisent moins le trajet. Comme pour les péages, c'est une préférence et non une interdiction. Le routeur local de secours applique le même principe aux classes de voies des tuiles. La fiche d'un parcours ou d'une trace affiche aussi sa sinuosité (« Virages » : Plutôt droite, Quelques virages, Sinueuse, Très sinueuse), mesurée d'après le cumul des changements de direction par kilomètre (`routes/curves.ts`).

## Voyages

Panneau « Voyages » du dock : plusieurs parcours enchaînés, une étape par jour. Un voyage ouvert a cinq onglets ; dès qu'il a des étapes, toute sa carte s'affiche (un trait coloré par jour, flèches de sens, pastille numérotée au départ de chaque jour, repère à damier à l'arrivée) et la vue est cadrée sur l'ensemble ; « Masquer » / « Carte » la retire ou la remet, « Tout voir » recadre.

- **Étapes** : chaque jour est une carte à son en-tête coloré (pastille du jour, date, nom du parcours) avec distance, durée, dénivelé et difficulté en gros chiffres, horaires, actions et résumé ; ajout depuis « Mes parcours », ordre, jour et heure d'arrivée prévus, jours de repos, hébergement (adresse, téléphone, référence, coût), notes, étape faite, traces associées.
- **Points d'intérêt de chaque journée** (détail d'une étape) : liste des repères du parcours (belvédère, point d'eau, ravitaillement, pauses et nuit proposées par le calcul automatique). On en ajoute par recherche de lieu ou coordonnées, « Ma position », « Centre de la carte » ou un toucher sur la carte, ou on les cherche le long du trajet (tuiles de la carte, hors ligne si la zone est téléchargée). Chacun se modifie (type, nom, note), se supprime, se localise (kilomètre et heure estimée). Ils s'affichent sur la carte du voyage, dans l'onglet Préparer, les statistiques, le résumé texte et l'agenda `.ics`. Un nouveau calcul automatique remplace les repères qu'il avait proposés et garde les vôtres. Sur la carte, chaque repère est une épingle colorée avec son pictogramme, son nom et sa catégorie (« Point de vue », « Point d'eau »…) ; dans les listes, une grande tuile colorée porte le pictogramme et la catégorie est écrite au-dessus du nom ; toucher un repère affiche aussi sa note. Dans la création d'un parcours, une section « Points d'intérêt » toujours visible liste ceux du parcours (à localiser ou retirer) et propose « Chercher des lieux » (le long du tracé ou autour de soi) pour en ajouter ; on peut aussi en ajouter depuis le détail du parcours enregistré ou d'une journée de voyage.
- **Itinéraire automatique** (haut de l'onglet Étapes, encadré en couleur d'accent) : on saisit les lieux dans l'ordre (adresse, coordonnées, ma position, centre de la carte), avec une nuit imposée si on le veut, le véhicule, le terrain et les options du trajet (« Sans péages », « Sans autoroutes », « Sans repasser » : ne pas repasser deux fois au même endroit, activé par défaut). Dès que le trajet est calculé (BRouter, après consentement), les étapes sont créées sans autre geste : journées équilibrées selon la conduite maximale (en terminant de préférence à un lieu saisi proche de la coupure), pauses (repas vers 12 h 30, pauses courtes, ravitaillement si l'autonomie du véhicule l'exige), hébergement près de chaque fin de journée, départ plus tôt quand le coucher du soleil l'impose. Chaque journée devient un parcours (types de voie, passages notables, profil d'altitude, pauses et nuit comme repères). Le trajet se recalcule seul quand les lieux ou les réglages changent (une signature `autoSig` évite les boucles) ; si des étapes ont été ajoutées ou modifiées à la main, un bouton « Recalculer » demande confirmation. Un nouveau calcul garde notes et cases cochées. « Sans repasser » : les tronçons déjà parcourus sont détectés (`noRepeat.ts`) et le routeur reçoit des zones à éviter (`nogos`) ; si un doublon reste inévitable, un message le signale.
- **Sous-étapes** : le détail d'une étape affiche l'arborescence du jour (départ, sous-étapes, fin de journée). Tout ce par quoi le trajet passe est une sous-étape que l'on modifie : les lieux saisis, les points d'intérêt ajoutés (belvédère, point d'eau, passage…), mais aussi les pauses, repas, ravitaillements et hébergements proposés par le calcul (`TripWaypoint`, marqués `auto`). Le crayon ouvre le nom, la catégorie, la note, la durée de l'arrêt et le lieu (on peut le déplacer par une recherche) ; on les monte, descend, retire, ou on impose la nuit à l'un d'eux. Le tracé de la journée passe par chacune : les pauses et nuits proposées sont choisies parmi des lieux proches de la route, et le tracé est calculé vers eux avec les autres lieux (`autoRoute.ts`, calcul en deux passes : propositions, puis trajet passant par elles). Après un ajout, un déplacement, une suppression ou une modification de lieu, seul le trajet est recalculé (`mode: 'route'`, jours et pauses inchangés) ; un changement de lieux ou de réglage (conduite maximale, véhicule, options) refait tout (`mode: 'plan'`) et ne garde parmi les propositions que les sous-étapes que vous avez modifiées ou déplacées (`kept`). La signature du trajet (`routeSig`) évite les calculs en double. Les autres repères du parcours qui ne sont pas des sous-étapes restent de simples repères (« Passer par ici » les convertit). Les voyages calculés avant cette version gardent leurs pauses en texte jusqu'au prochain calcul. Dans le détail d'une étape il ne reste que les notes à saisir ; les frais par étape sont dans Stats. Pauses et hébergements viennent des tuiles de la carte (hors ligne si la zone est téléchargée) ; sans elles, les sous-étapes proposées sont posées sur le trajet, sans nom.
- **Réglages** : nom, description, symbole et couleur (12 pictogrammes et 9 couleurs, repris dans la liste des voyages et l'en-tête du voyage), premier jour, heure de départ, conduite maximale par jour, pauses, véhicule du garage, participants, prix du carburant, devise ; duplication, remise à zéro, suppression avec annulation (aussi par la corbeille de chaque voyage dans la liste).
- **Stats** : prévues (distance, dénivelé, durée, jour par jour, profil d'altitude surmonté de la difficulté jour par jour (bande colorée par jour selon sa note, position des passages difficiles à signaler, d'attention ou sérieux, liste jour par jour), terrain et difficulté, services, carburant et budget par personne) et réalisées d'après les traces associées, avec l'avancement.
- **Préparer** : liste de préparatifs (suggestions selon le véhicule) et récapitulatif des hébergements.
- **Partager** : un seul bouton « Partager ou exporter » ouvre une fenêtre qui range les choix : *Envoyer* (résumé texte, WhatsApp, e-mail), *Lien du voyage* (`#t1=…`, tracés simplifiés au besoin pour tenir dans le lien), *Fichier* (`.groad.json` avec les parcours, GPX du voyage, agenda `.ics`) et *Photos*. Les photos des parcours des étapes (et des traces associées) sont réunies dans le voyage, jour par jour, sous la fenêtre ; on les envoie d'un coup par la messagerie de l'appareil, ou en une archive `.zip` (`tripPhotos.ts`, `photos/zip.ts`, un fichier par photo nommé d'après le jour et l'étape). Les photos ne sont jamais envoyées sans ce geste, et ne sont ni dans le lien ni dans le fichier Groad. Le road book se prévisualise en dessous. À la réception, un écran d'import demande confirmation. Le même composant (`src/components/ShareMenu.tsx`) sert au détail d'un parcours ou d'une trace : *Envoyer* (Partager, lien, WhatsApp, SMS, QR code), *Fichier* (GPX, FIT, Groad), *Service en ligne* (Strava pour une trace, Garmin Connect).

« Lancer le voyage » démarre la navigation de la première étape restante ; à l'arrivée l'étape est cochée et la suivante est proposée en un toucher. Les étapes peuvent s'afficher sur la carte, une couleur par jour. Les tracés d'un lien sont simplifiés : pour un voyage exact, partager le fichier.

## Mes parcours

Trois onglets : **Créés** (parcours tracés ou importés à la main), **Voyages** (visible dès qu'un voyage a des étapes : chaque voyage est un groupe repliable avec ses étapes dans l'ordre, et un bouton pour l'ouvrir) et **Enregistrés** (traces). Les parcours produits par l'itinéraire automatique d'un voyage n'apparaissent que dans leur voyage ; un parcours créé à la main qui sert d'étape porte l'étiquette « Voyage : … · jour n » et reste dans Créés.

Chaque liste a une recherche (nom, notes, lieux, repères, nom du voyage) et un panneau de filtres : véhicule, période et dates, distance min/max, dénivelé minimal, terrain (surtout route, mixte, surtout terrain), difficulté, téléchargé hors ligne, dans un voyage ou non. Les critères actifs s'affichent en pastilles retirables, avec le nombre de résultats et la distance totale. Tri (récent, ancien, long, court, dénivelé, nom A-Z ou Z-A, difficulté) et regroupement (véhicule, mois, difficulté) sont mémorisés ; les filtres survivent à la fermeture du panneau.

**Météo en direct sur le trajet** : dans la fiche d'un parcours, « Météo et lumière du jour » donne les heures de lever et coucher du soleil et, après accord (Open-Meteo, quelques coordonnées arrondies à 1 km), la pluie, le vent, le gel et la chaleur prévus à l'heure de passage. Une fois les prévisions chargées, un lecteur anime la météo avant le départ : « Lancer la météo du trajet » fait avancer un curseur de l'origine à l'arrivée (16 secondes), un repère suit le tracé sur la carte, le ciel affiche l'ambiance prévue à cet endroit et à cette heure (soleil, nuages, brouillard, pluie, neige ou orage, avec pluie, flocons ou éclairs animés et vent), et une frise colorée résume tout le parcours. Le curseur « Position sur le trajet » se déplace aussi à la main (clavier : flèches, début, fin) et affiche la météo à ce point ; l'animation s'arrête alors. Les mouvements s'arrêtent si l'appareil demande moins d'animations (`prefers-reduced-motion`) ou en économie de batterie. Calculs dans `weather/animation.ts`, dessin dans `WeatherScene.tsx` et `WeatherPlayer.tsx`.

**Survol 3D accéléré** : dans la fiche d'un parcours ou d'une trace, « Survol 3D accéléré » ferme le panneau, allume la vue 3D et déroule le trajet en vol au-dessus du relief : la caméra suit le véhicule du garage, la partie déjà survolée se grise. Barre du bas : lecture/pause, curseur pour aller n'importe où dans le parcours, vitesse ×15, ×30, ×60 ou ×120 (multiple de la vitesse moyenne du parcours ; la durée du film s'affiche, 12 secondes au minimum). Toucher la carte met en pause ; la croix ou le bouton de position GPS arrête le survol. Le survol est refusé pendant une navigation, un enregistrement ou une édition.

Pour repérer le trajet avant de partir, le survol montre en plus :

- **Localités traversées** : une pancarte sur la carte à chaque village ou ville longé (noms lus dans les tuiles vectorielles du fond de carte, au plus 350 tuiles), et en haut une pancarte « Vous traversez… » puis « Prochaine localité… ».
- **Pentes** : le tracé se colore selon la pente (mêmes couleurs que le profil d'altitude : vert, jaune, orange, rouge, violet ; interrupteur dans les détails), les tronçons raides portent leur pourcentage, et la pente, l'altitude et le type de voie du moment s'affichent. Le profil enregistré du parcours sert ; sinon les altitudes sont lues dans les tuiles de relief.
- **Directions** : une flèche à chaque virage (les plus serrés d'abord quand la carte est chargée) et, en haut, la prochaine direction avec sa distance, puis l'arrivée.
- **Passages difficiles et réglementés, points d'intérêt, repères** : repères sur la carte (le prochain passage se détache), et un bandeau « passage difficile dans… » à moins de 5 km ; le prochain point d'intérêt à moins de 3 km.
- **Détails du trajet** (icône liste de la barre) : distance, durée, dénivelé, difficulté, plus long tronçon sans carburant noté, profil d'altitude avec la position, puis les jalons filtrables (localités, passages, intérêts, directions) ; un toucher saute juste avant le jalon.

Seules les tuiles de carte et de relief sont chargées, au lancement du survol ; sans réseau, le survol le dit (« Localités indisponibles ») et continue avec ce qu'il a. Les passages d'une trace enregistrée n'existent que si elle a été analysée.

## Profils et connexion

- Au premier lancement, l'écran de connexion propose de créer un profil (assistant en 5 étapes : nom et mot de passe facultatif ; pays d'origine, qui règle les numéros d'urgence de l'alerte, la devise des voyages et la zone affichée sur la carte au départ, avec la langue et le thème ; véhicule avec type, marque, modèle, nom et autonomie, et ce qu'il faut éviter par défaut (péages, autoroutes) ; navigation (annonces vocales, vibrations, écran allumé, vue 3D, alertes, tableau de bord, mode gants, retour sur le parcours) ; services en ligne, position GPS et statistiques d'usage anonymes), chaque réglage étant modifiable ensuite dans les Paramètres ou de se connecter avec Google.
- Un profil est **local à l'appareil** : parcours, traces, photos, garage et réglages vivent dans un espace de stockage (localStorage + IndexedDB) propre au profil. Plusieurs profils peuvent coexister sur un même appareil.
- Le mot de passe facultatif d'un profil (PBKDF2-SHA-256, salé) en verrouille l'ouverture ; les données ne sont pas chiffrées pour autant. Il n'existe aucun moyen de le récupérer.
- Réglages › Compte : modifier le nom, verrouiller, changer de profil, supprimer le profil et ses données.
- Les données d'une version antérieure (« OffRoad Nav ») sont reprises par le premier profil créé sur l'appareil. Les anciens fichiers `.offroad.json` et sauvegardes restent lisibles.
- Aucune synchronisation entre appareils : utiliser Réglages › Sauvegarde, ou les fichiers et liens de partage de parcours.

### Connexion Google

1. Console Google Cloud › API et services › Identifiants › Créer des identifiants › ID client OAuth, type **Application Web**.
2. « Origines JavaScript autorisées » : l'adresse de production (`https://…`) et `http://localhost:5173` pour le développement. Aucune URI de redirection n'est nécessaire.
3. Copier `.env.example` en `.env` et renseigner `VITE_GOOGLE_CLIENT_ID`, puis relancer le build (la variable est lue à la compilation ; la politique de sécurité de la page ajoute alors uniquement le script et la fenêtre du bouton Google).

Sans serveur, la signature du jeton Google n'est pas vérifiée : Google sert à ouvrir un profil local (nom, e-mail, photo), pas à protéger des données distantes. Le jeton est contrôlé (émetteur, destinataire, validité, nonce).

## Déployer

- Servir en **HTTPS** (GPS, service worker et installation l'exigent) à la racine d'un domaine, avec repli sur `index.html` pour toutes les adresses.
- `public/_headers` (Netlify, Cloudflare Pages) et `public/staticwebapp.config.json` (Azure Static Web Apps) donnent les en-têtes de sécurité, la mise en cache (`sw.js` et `index.html` jamais en cache) et le repli. Pour un autre hébergeur, reprendre les mêmes valeurs.
- La page `public/phone.html` (simulateur téléphone) et `public/demo-services.js` ne sont pas inclus dans le build, sauf avec `GROAD_PHONE=1`.
- `live.html` est la page de suivi ouverte par les personnes qui n'ont pas l'application : construite avec elle, elle n'est ni mise hors ligne ni remplacée par elle. Le suivi en direct a besoin du service décrit dans la section « Suivi en direct ».
- **GitHub Pages** (gratuit ; remplace Netlify, dont le quota gratuit est épuisé) : `.github/workflows/pages.yml` construit le site avec `GROAD_BASE=/groad/` et le publie à chaque envoi sur `main`. À activer une fois : dépôt GitHub › Settings › Pages › Source « GitHub Actions ». Adresse : `https://cgro25000.github.io/groad/`. `GROAD_BASE` règle la base du site (manifeste, service worker, liens) ; sans lui, le site est servi à la racine. Les en-têtes de `public/_headers` ne s'y appliquent pas (la politique de sécurité du contenu reste dans les pages). Après un changement d'adresse : Supabase › Authentication › URL Configuration (Site URL `https://cgro25000.github.io/groad/`, Redirect URL `https://cgro25000.github.io/groad/account.html`), et `VITE_PUBLIC_URL=https://cgro25000.github.io/groad` pour les APK.

## Service d'API

`api/` contient les fonctions Azure (modèle v4, Node 22) que Azure Static Web Apps héberge avec le site, sous `/api` : suivi en direct (`/api/live`), suggestions et rapports de plantage (`POST /api/feedback`, 5 par heure et par adresse, adresse hachée) et synchronisation chiffrée (`/api/sync/{id}`). La logique (`api/src/core`) est séparée d'Azure et testée avec `npm test` dans `api/` (`node:test`). Quand `VITE_SUPABASE_URL` est renseigné, l'application utilise la base Supabase à la place de ces trois fonctions (voir « Base de données en ligne »).

- Stockage : un conteneur Azure Blob (`groad`) ; chaîne de connexion dans le réglage d'application `GROAD_STORAGE_CONNECTION`. Sans lui, les données restent en mémoire (développement seulement, tout est perdu au redémarrage). Ajoutez une règle de cycle de vie du conteneur qui supprime les blobs de plus de 2 jours dans `live/` et `rate/`, et de plus d'un an dans `sync/` : le code refuse déjà de servir un document expiré mais ne supprime pas tout.
- Les suggestions arrivent dans `feedback/` du conteneur (lisibles avec l'Explorateur de stockage). `GROAD_RATE_SALT` sale l'empreinte des adresses ; `GROAD_ALLOWED_ORIGIN` autorise une autre origine (CORS).
- Déploiement : `api_location: api` dans l'action Azure Static Web Apps. Non déployé ni essayé sur Azure depuis ce dépôt : seuls la logique et la compilation sont testées ici.
- Local : `cd api && npm install && npm start` (Azure Functions Core Tools), avec `VITE_LIVE_API_URL=http://localhost:7071/api/live` et `VITE_SYNC_API_URL=http://localhost:7071/api/sync` côté application.

## Base de données en ligne (Supabase)

Une base PostgreSQL gérée par [Supabase](https://supabase.com) rassemble ce que l'application envoie à un serveur : comptes, suggestions, rapports de plantage, statistiques d'usage, suivi en direct et synchronisation chiffrée. Quand elle est configurée, elle remplace `api/` (Azure) ; sans elle, rien ne change et les services `/api` du site restent utilisés : l'application publiée sur Netlify continue de fonctionner telle quelle tant que les variables ci-dessous ne sont pas posées.

**Mise en place (une fois)**

1. Créer un projet sur supabase.com, dans une région européenne.
2. Créer la base : coller dans SQL Editor › Run chaque fichier de `supabase/migrations/`, dans l'ordre (`20261230090000_groad_init.sql`, puis `20261230180000_groad_accounts.sql`), ou `npx supabase link --project-ref <réf>` puis `npx supabase db push`, ou Actions › « Base de données » › Run workflow (variable `SUPABASE_PROJECT_REF`, secrets `SUPABASE_ACCESS_TOKEN` et `SUPABASE_DB_PASSWORD`).
3. Authentication › Providers › Email : pour une inscription sans courriel de confirmation, désactiver « Confirm email ». Avec la confirmation, le lien du courriel ouvre l'adresse du site (Authentication › URL Configuration), qui ne sera plus servie par Netlify une fois l'application retirée.
4. Project Settings › API : copier « Project URL » et la clé « anon » (ou « publishable »). Netlify : soit Site configuration › Environment variables (`VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY`), soit la section `[build.environment]` de `netlify.toml` à la racine du dépôt (déjà renseignée pour le projet actuel ; ces valeurs sont publiques), puis relancer un déploiement.

| Table (schéma `public`) | Contenu | Écrite par |
| --- | --- | --- |
| `profiles` | un profil par compte en ligne : e-mail, nom, plateforme, version, jours d'activité, accords en vigueur et, avec accord, profil détaillé | inscription, `touch_profile`, `update_my_profile`, `record_consent` |
| `consents` | registre des accords, une ligne par décision (type, version, date, empreinte de l'adresse IP) | `record_consent` |
| `plans`, `subscriptions`, `entitlement_grants`, `billing_events` | offres, abonnements, droits accordés à la main, évènements des services de paiement (rien n'est payant aujourd'hui) | le service de paiement (fonction serveur), `admin.grant_plan` |
| `feedback` | suggestions et rapports de plantage, avec `status` (new, read, done, ignored) et `note` à renseigner | `submit_feedback` |
| `usage_events` | statistiques d'usage : nom de l'événement, appareil (identifiant aléatoire), plateforme, version | `log_events` |
| `live_sessions` | partages de position en direct (effacés au plus tard 12 h après la dernière position) | `live_create`, `live_update`, `live_end` |
| `sync_backups` | sauvegardes chiffrées de bout en bout (illisibles sans la phrase secrète) | `sync_put` |

**Y accéder facilement** : tableau de bord Supabase › Table Editor (filtrer, modifier `status`, exporter en CSV) ; le schéma `admin` (liste déroulante du Table Editor) contient des vues prêtes à lire, aussi dans SQL Editor :

```sql
select * from admin.feedback_inbox;  -- suggestions, les nouvelles d'abord, avec l'e-mail du compte
select * from admin.users;           -- comptes, dernière connexion et dernière activité
select * from admin.daily_usage;     -- appareils et comptes actifs par jour
select * from admin.feature_usage;   -- fonctions les plus utilisées (30 jours)
select * from admin.live_now;        -- partages en cours
select admin.purge_old_data();       -- ménage : événements de plus de 400 jours, partages et sauvegardes périmés
```

Pour planifier le ménage chaque nuit : activer l'extension `pg_cron` (Database › Extensions) puis `select cron.schedule('groad-purge', '0 3 * * *', 'select admin.purge_old_data()');`.

**Sécurité** : les tables sont fermées (RLS activée, droits retirés aux rôles `anon` et `authenticated`) ; l'application n'appelle que des fonctions qui valident, bornent et limitent le débit par adresse hachée et salée (suggestions 5/h, partages 20/h, événements 120/h par appareil). La clé « anon » est publique par conception : les droits sont dans la base. `npm test` rejoue la migration dans PostgreSQL (PGlite) et vérifie les droits, les limites et les formats (`src/features/cloud/schema.test.ts`) ; la base n'a pas été essayée sur un vrai projet Supabase depuis ce dépôt.

**Confidentialité** : les statistiques d'usage sont proposées dans Réglages › « Compte en ligne » › « Statistiques d'usage anonymes », désactivées par défaut. Elles envoient des noms d'événements (panneau ouvert, navigation, enregistrement ou partage lancé…) avec un identifiant aléatoire d'installation, la plateforme et la version, jamais une position, un nom de parcours ou un texte libre. Le compte en ligne (e-mail et mot de passe, gérés par Supabase Auth) est facultatif ; « Supprimer mon compte en ligne » efface le compte, son profil et ses statistiques (les suggestions restent, sans l'identité). Le suivi en direct (lien secret) et la synchronisation (sauvegarde chiffrée) gardent la confidentialité décrite plus haut.

**Faire évoluer la base** : ajouter un nouveau fichier `supabase/migrations/AAAAMMJJHHMMSS_nom.sql` (jamais modifier un fichier déjà appliqué), l'appliquer comme à l'étape 2, ajouter un test dans `schema.test.ts`.

## Comptes, profils et offres

Un **profil d'appareil** (écran de connexion, nom, mot de passe facultatif) reste sur l'appareil : il ne remonte jamais en base, par conception. Un **compte en ligne** (Paramètres › Compte en ligne) est un compte Supabase Auth facultatif : c'est lui qui apparaît dans la base (`auth.users`, `public.profiles`, tableau de bord › Authentication › Users). Le nom du profil de l'appareil devient le nom du compte à l'inscription.

**Ce qui est gardé** (migration `20261230180000_groad_accounts.sql`) :

| Donnée | Où | Condition |
| --- | --- | --- |
| e-mail, nom affiché, plateforme, version, langue, jours d'activité | `profiles` | compte créé |
| accords (conditions, confidentialité, âge de 16 ans, statistiques, profil détaillé, nouveautés), horodatés et versionnés | `consents` (registre) et colonnes de `profiles` | à l'inscription puis à chaque changement |
| année de naissance (jamais la date), genre, pays, types de véhicules, fréquence de sortie, usages | `profiles` | seulement avec l'accord « profil détaillé » : la base refuse toute valeur sans lui (contrainte `profiles_details_need_consent`) et retirer l'accord les efface |
| offre et abonnements | `plans`, `subscriptions`, `entitlement_grants`, `billing_events` | tout le monde a l'offre « free », qui inclut aujourd'hui toutes les fonctions |

**Lire les profils** (SQL Editor) :

```sql
select * from admin.users;                  -- comptes : tranche d'âge, genre, pays, usages, accords, offre
select * from admin.demographics;           -- répartition par âge, genre, pays, activité, fréquence, usage (accords donnés seulement)
select * from admin.consents_summary;       -- combien de comptes ont accepté les conditions, les statistiques, le profil détaillé, les nouveautés
select * from admin.signups_daily;          -- inscriptions par jour
select * from admin.plan_summary;           -- comptes par offre
select * from admin.subscriptions_overview; -- abonnements
select admin.grant_plan('<id du compte>', 'pro', 30, 'promo', 'essai'); -- offre un accès (durée en jours, vide = sans fin)
```

Avant de partager une répartition hors du projet, masquer les groupes de moins de 5 personnes.

**Droits des personnes**, tous dans Paramètres › Compte en ligne : export de toutes les données en JSON (`export_my_data`), correction du profil (`update_my_profile`), retrait de chaque accord (`record_consent` ; retirer le profil détaillé efface les données), suppression du compte (`delete_my_account`, refusée tant qu'un abonnement payant se renouvelle ; les écritures de paiement que la loi oblige à garder perdent alors leur identité). L'âge minimum est de 16 ans, contrôlé aussi par le serveur (`too_young`).

**Pages légales** : `public/terms.html` et `public/privacy.html` (français et anglais). Leur version est `LEGAL_VERSION` dans `src/features/legal/legal.ts` : la changer (et le numéro dans les deux pages, vérifié par `legal.test.ts`) redemande l'accord à chaque compte. **À compléter avant l'ouverture au public** : l'éditeur (nom, adresse, e-mail de contact, lieu du for), marqué `[à compléter…]` dans les deux pages. Les textes sont un point de départ à faire relire par un juriste avant de faire payer. L'adresse de la politique à donner à Google Play est `https://<site>/privacy.html`.

**Mot de passe oublié et liens des e-mails** : « Mot de passe oublié ? » envoie un lien vers `/account.html`, où l'on choisit un nouveau mot de passe ; le lien de confirmation d'adresse y arrive aussi. Dans Supabase › Authentication › URL Configuration : Site URL = l'adresse du site, et ajouter `https://<site>/account.html` aux Redirect URLs.

**Avant d'ouvrir les inscriptions au public** (réglages Supabase, hors du code) :

- **SMTP personnalisé** (Authentication › SMTP : Resend, Brevo…) : sans lui, Supabase n'envoie des messages qu'aux membres de l'équipe, 2 par heure, donc ni confirmation d'adresse ni mot de passe oublié pour les autres.
- **CAPTCHA** (Authentication › Attack Protection) contre les inscriptions automatiques ; il demande une clé chez un fournisseur (Cloudflare Turnstile, hCaptcha) et un petit ajout dans l'application.
- Garder « Confirm email » activé ; « Leaked password protection » existe sur le plan Pro.
- Le plan gratuit n'a pas de sauvegarde automatique et met le projet en pause après une semaine sans activité (la tâche « Garder la base active » l'évite).

**Faire payer plus tard** : le socle est prêt, rien n'est restreint aujourd'hui.

- Prêt : les tables d'offres et d'abonnements (fournisseur `google_play`, `app_store`, `stripe` ou `manual`, période, essai, délai de grâce, résiliation), des évènements de paiement sans doublon, `my_entitlements()` (l'offre en vigueur, même sans compte), et côté application `src/features/billing/entitlements.ts` : `can('liveShare')` et `useCan()`, droits gardés pour le hors-ligne, échéances respectées. Les offres citent des identifiants de fonctions (`FEATURES`) dans `plans.features` : changer cette liste change les droits sans publier l'application.
- À faire pour ouvrir : choisir les fonctions payantes et poser `can()` aux endroits voulus ; sous Android, Google Play Billing est obligatoire pour les contenus numériques, avec vérification de l'achat côté serveur (une fonction Edge qui écrit `subscriptions`) ; Stripe en option pour le web, avec ses webhooks ; conditions de vente, TVA, mentions légales ; remplacer les services gratuits à usage non commercial (voir « Avant une diffusion large »).

## Application Android (enregistrement écran verrouillé)

Le même code tourne dans une application Android (Capacitor, dossier `android/`). Un navigateur coupe la position dès que l'écran se verrouille ; l'application la garde grâce à un service au premier plan (notification « Groad »), **seulement** pendant un enregistrement, une navigation ou un partage en direct, et le GPS ordinaire reste au premier plan le reste du temps. Les envois du suivi passent par le client HTTP natif, car Android freine les requêtes de la WebView après quelques minutes en arrière-plan.

- **Obtenir l'APK sans Android Studio** : Actions › « Android » › Run workflow, puis télécharger l'artefact `groad-android-debug` et l'installer sur le téléphone (autoriser les sources inconnues). Variables du dépôt à renseigner (Settings › Secrets and variables › Actions › Variables) : `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_PUBLIC_URL`.
- **Garder Netlify comme seule source (recommandé)** : un navigateur ne peut pas suivre la position écran verrouillé, seule l'application Android le peut. Plutôt que d'embarquer une copie du site, l'application peut charger le site Netlify : `CAPACITOR_SERVER_URL=https://groad-app.netlify.app npm run android:site` en local, ou la variable du dépôt `CAPACITOR_SERVER_URL` pour le workflow « Android ». Chaque déploiement Netlify met alors l'application à jour (plus d'APK à reconstruire), seul le service GPS en arrière-plan reste natif. Conséquences : une connexion est nécessaire au premier lancement (ensuite le service worker garde le site hors ligne, comme la PWA) ; les données sont celles du site chargé, donc **séparées** de celles d'une copie embarquée (exporter une sauvegarde avant de changer de mode, ou passer par la synchronisation chiffrée) ; sans adresse, l'application garde sa copie embarquée, comme avant. Les deux APK sont dans `release/` : `Groad-test.apk` (copie embarquée) et `Groad-netlify.apk` (charge le site Netlify, qui ne se met plus à jour depuis que son quota gratuit est épuisé : préférer `Groad-test.apk`, dont les liens de partage pointent vers GitHub Pages).- **En local** (Node 24 minimum, exigé par Capacitor 9, JDK 21 et Android SDK) : `npm run android` (build web puis `cap sync`), puis soit `npm run android:open` et ▶ dans Android Studio, soit `cd android && ./gradlew assembleDebug` : l'APK est dans `android/app/build/outputs/apk/debug/`.
- **Installer une nouvelle version de test** : l'APK de test est signé avec une clé de debug propre à chaque machine ou exécution. Pour remplacer une version déjà installée par un APK construit ailleurs, désinstaller d'abord l'ancienne (les données locales de l'application sont alors perdues). Une clé de signature fixe sera créée avec la publication sur Google Play.
- **Réglages du téléphone** : localisation « tout le temps » ou « pendant l'utilisation », notifications autorisées, et Paramètres › Applications › Groad › Batterie › « Sans restriction » (sinon Android peut arrêter le suivi).
- **`VITE_PUBLIC_URL`** (ex. `https://groad.example`) : adresse publique qui sert `live.html`. L'application Android n'a pas d'adresse web : ses liens de suivi, de groupe et de partage pointent là. Après le retrait de l'application de Netlify, `live.html` (la page ouverte par les proches, qui n'ont pas l'application) doit rester servie quelque part : le même site Netlify réduit à cette page, ou GitHub Pages.
- **Limites** : connexion Google non proposée (profils locaux et compte en ligne) ; identifiant `app.groad.mobile` (`capacitor.config.json`, `android/app/build.gradle`) à choisir avant toute publication, puis à ne plus changer ; l'APK de test est signé avec la clé de debug (une publication sur le Play Store demande une clé de signature). Le projet Android est généré et la logique testée (`nativeGps.test.ts`), mais il se compile en local (JDK 21 et SDK en ligne de commande) mais n'a pas été essayé de bout en bout sur un téléphone : faire un premier essai (enregistrement écran éteint) avant de retirer le site de Netlify.

## Services tiers

Appelés uniquement avec l'accord de l'utilisateur (assistant d'accueil ou Réglages), sauf les fonds de carte. L'ajout du service d'adresses de secours nécessite de réautoriser la recherche d'adresse sur les profils existants :

| Usage | Service |
| --- | --- |
| Fond de carte, relief, recherche de lieux (tuiles) | OpenFreeMap, tuiles d'altitude AWS (Terrarium) |
| Couches de carte facultatives (quand elles sont choisies) | tile.openstreetmap.org, OpenTopoMap, EOX Sentinel-2 cloudless, Waymarked Trails |
| Itinéraire automatique | brouter.de (adresse modifiable) |
| Recherche d'adresse | photon.komoot.io ; adresses exactes (numéro de rue) quand Photon ne répond pas ou sur demande : nominatim.openstreetmap.org (données OpenStreetMap, une requête par seconde au plus, jamais à chaque frappe) ; en dernier secours pour les villes : geocoding-api.open-meteo.com (données GeoNames, CC BY 4.0) |
| Analyse des traces | overpass-api.de |
| Météo | api.open-meteo.com |
| Connexion Google (facultative) | accounts.google.com |
| Suivi en direct (si démarré) | base Supabase si `VITE_SUPABASE_URL` est renseigné, sinon service de suivi du site (`/api/live`) |
| Suggestions (si « Envoyer » est configuré) | base Supabase, sinon service défini par `VITE_FEEDBACK_URL` ; au toucher du bouton seulement |
| Synchronisation (si utilisée) | base Supabase, sinon service du site (`/api/sync`) ; sauvegarde chiffrée sur l'appareil |
| Compte en ligne et statistiques d'usage (facultatifs, si Supabase est configuré) | base Supabase : compte à la demande, statistiques seulement après accord |
| Export vers Strava ou Garmin Connect | simples liens ouverts dans un nouvel onglet : Groad n'y envoie rien |

## Avant une diffusion large

Les services publics ci-dessus sont gratuits mais à usage raisonnable : pour beaucoup d'utilisateurs, héberger son propre BRouter, Photon, Overpass et ses tuiles, ou souscrire un plan chez un fournisseur. Le service gratuit Open-Meteo est réservé à un usage non commercial et soumis à des limites de requêtes. La couche satellite EOX Sentinel-2 est sous licence **CC BY-NC-SA 4.0 (usage non commercial)** ; les tuiles `tile.openstreetmap.org` sont soumises à la [politique d'usage des tuiles OSM](https://operations.osmfoundation.org/policies/tiles/). Une page de politique de confidentialité au nom de l'éditeur reste à rédiger.

## Pistes hors périmètre actuel

Ces fonctions demandent un serveur ou une application native : notifications d'arrivée à une page de suivi fermée (notifications push). Une enveloppe native (Capacitor) donnerait le GPS et le suivi écran verrouillé ; elle demande Android Studio ou Xcode et des essais sur appareil, et n'est pas faite.
