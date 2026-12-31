import type { PanelId } from '@/app/uiStore';

// Ce que le bouton d'un sujet ouvre : un panneau, ou l'un des trois modes de la barre du bas.
export type HelpTarget = PanelId | 'quicknav' | 'create' | 'record';

export interface HelpTopic {
  id: string;
  title: string;
  // Une phrase : ce que l'on peut faire.
  summary: string;
  steps?: string[];
  tips?: string[];
  // Mots que l'on peut taper sans qu'ils figurent dans le texte.
  keywords?: string[];
  action?: { label: string; target: HelpTarget };
}

export const HELP_TOPICS: HelpTopic[] = [
  {
    id: 'start',
    title: 'Premiers pas',
    summary: "Centrer la carte sur vous, choisir votre véhicule et faire un premier trajet.",
    steps: [
      "Touchez « Centrer sur ma position » (ou le bouton de localisation, en bas à droite de la carte) et acceptez la demande de position du navigateur.",
      "Dans Réglages › Création de parcours, choisissez votre véhicule par défaut : voiture, moto, quad, vélo ou randonnée.",
      "Touchez « Naviguer » pour aller quelque part tout de suite, ou « Créer » pour tracer un parcours à votre idée.",
      "Installez Groad sur l'écran d'accueil (Réglages › À propos) : il s'ouvre alors comme une application et garde la carte en mémoire.",
    ],
    tips: ["Vos parcours, traces et réglages restent sur cet appareil : pensez à une sauvegarde (Réglages › Sauvegarde)."],
    keywords: ['debuter', 'commencer', 'installer', 'application', 'gps', 'position', 'vehicule'],
  },
  {
    id: 'navigate',
    title: 'Aller quelque part (Naviguer)',
    summary: "Calculer un itinéraire depuis votre position et le suivre en un geste.",
    steps: [
      "Touchez « Naviguer » dans la barre du bas.",
      "Tapez une adresse ou un lieu, ou touchez l'épingle pour le choisir sur la carte. Les destinations récentes sont proposées.",
      "Choisissez le véhicule et le type de trajet : Route, Mixte ou Terrain. Pour un véhicule à moteur, « Sans péages » et « Sans autoroutes » contournent ces voies quand une autre route existe ; à moto, « Un maximum de virages » préfère les petites routes sinueuses aux grands axes.",
      "L'itinéraire se calcule : durée, distance, difficulté et profil d'altitude s'affichent. Changer de véhicule ou de réglage le recalcule.",
      "Touchez « Démarrer la navigation ». L'icône de disquette enregistre l'itinéraire dans Mes parcours.",
    ],
    tips: ["Le calcul d'itinéraire est fait par un serveur : il faut l'autoriser une fois (la demande s'affiche), et une connexion Internet."],
    keywords: ['destination', 'adresse', 'itineraire', 'gps', 'aller', 'trajet', 'altitude', 'denivele'],
    action: { label: 'Ouvrir Naviguer', target: 'quicknav' },
  },
  {
    id: 'create',
    title: 'Créer un parcours',
    summary: "Tracer un parcours point par point, avec étapes, boucle et profil d'altitude.",
    steps: [
      "Touchez « Créer ». Posez le départ et l'arrivée par adresse, en touchant la carte ou avec « ma position ».",
      "Ajoutez des étapes : toucher la carte, ou appui long sur le tracé. Glissez un point pour le déplacer, touchez un point milieu pour l'insérer.",
      "Réglez véhicule, part de terrain et difficulté ; pour un véhicule à moteur, vous pouvez éviter les péages et les autoroutes. « Boucle » ramène le parcours au départ.",
      "Développez le panneau pour voir le profil d'altitude, les pentes et le dénivelé ; toucher le graphique place un repère sur la carte.",
      "Touchez Enregistrer. Le parcours est dans Mes parcours.",
    ],
    tips: ["Annuler et Rétablir sont dans la barre d'outils (ou Ctrl+Z / Ctrl+Y au clavier)."],
    keywords: ['tracer', 'etape', 'boucle', 'editeur', 'point', 'denivele', 'profil'],
    action: { label: 'Créer un parcours', target: 'create' },
  },
  {
    id: 'follow',
    title: 'Suivre un parcours',
    summary: "Naviguer sur un parcours enregistré, avec guidage, road book et recalcul.",
    steps: [
      "Ouvrez Mes parcours, touchez un parcours puis « Démarrer la navigation ».",
      "Le panneau montre la distance restante, l'heure d'arrivée et la vitesse. Le chevron le développe : durée restante, profil d'altitude avec votre position, prochaines indications, points d'attention et d'intérêt.",
      "L'icône livre ouvre le road book ; l'icône haut-parleur coupe ou active la voix ; « Recentrer » ramène la carte sur vous.",
      "Hors du parcours, Groad propose de recalculer (réglable dans Réglages › Navigation).",
      "Arrêtez en deux touchers : le premier arme le bouton, le second confirme.",
    ],
    tips: ["Gardez l'écran allumé : un site web ne peut pas guider écran verrouillé (Réglages › GPS › Garder l'écran allumé).", "Avant de partir, la fiche du parcours (Météo et lumière du jour) anime la météo prévue le long du trajet : « Lancer la météo du trajet »."],
    keywords: ['navigation', 'guidage', 'voix', 'roadbook', 'road book', 'recalcul', 'recentrer', 'arret'],
    action: { label: 'Ouvrir Mes parcours', target: 'routes' },
  },
  {
    id: 'record',
    title: 'Enregistrer une trace',
    summary: "Enregistrer votre sortie avec le GPS, puis la retrouver, l'analyser et la partager.",
    steps: [
      "Touchez « Enregistrer », choisissez l'activité puis démarrez.",
      "Mettez en pause quand vous le souhaitez. Une sauvegarde continue protège la trace d'un rechargement de la page.",
      "Terminez, donnez un nom : la trace est dans Mes parcours › Enregistrés.",
      "Ouvrez-la pour voir ses statistiques, son profil, ses photos et lancer l'analyse des voies (avec votre accord).",
    ],
    keywords: ['trace', 'gpx', 'sortie', 'enregistrement', 'pause', 'enregistrer'],
    action: { label: 'Enregistrer une trace', target: 'record' },
  },
  {
    id: 'share',
    title: 'Importer, exporter, partager, sauvegarder',
    summary: "Échanger des parcours avec d'autres appareils et protéger vos données.",
    steps: [
      "Mes parcours › « Importer un fichier » lit les fichiers GPX, KML et Groad ; « Scanner un QR code » lit un lien de partage.",
      "Dans la fiche d'un parcours ou d'une trace, le bouton « Partager ou exporter » range tout au même endroit : lien, WhatsApp, SMS, QR code, fichier GPX, FIT ou Groad, et Strava ou Garmin Connect. Le fichier FIT (Garmin, Wahoo, Strava) devient une course à suivre pour un parcours, une activité pour une trace. Un voyage a le même bouton dans son onglet Partager.",
      "Réglages › Sauvegarde exporte tous vos parcours, traces, repères et réglages dans un fichier, et les restaure.",
    ],
    tips: ["Un lien de partage simplifie le tracé : pour un parcours exact, envoyez le fichier."],
    keywords: ['gpx', 'fichier', 'qr', 'lien', 'sauvegarde', 'restaurer', 'importer', 'exporter', 'telecharger'],
    action: { label: 'Ouvrir Mes parcours', target: 'routes' },
  },
  {
    id: 'trips',
    title: 'Voyages de plusieurs jours',
    summary: "Regrouper des étapes jour par jour, avec préparation, statistiques et lancement.",
    steps: [
      "Mes parcours › onglet Voyages : créez un voyage et ajoutez des étapes (des parcours existants), ou saisissez les lieux dans l'itinéraire automatique : les étapes se calculent seules et se recalculent quand les lieux changent. « Sans repasser » évite de repasser deux fois au même endroit.",
      "Dans le détail d'une étape, tout ce par quoi le trajet passe est une sous-étape : vos lieux, les pauses, repas et hébergements proposés. Le crayon en change le nom, la catégorie, la note, la durée de l'arrêt ou le lieu ; on les monte, descend ou retire, et le tracé du jour passe par chacune.",
      "Chaque jour a sa couleur sur la carte ; ouvrez un voyage pour voir distances, durées, difficulté et points d'intérêt par jour.",
      "« Lancer le voyage » démarre la navigation de la première étape restante ; à l'arrivée, l'étape est cochée et la suivante est proposée.",
      "Réglages du voyage : choisissez un symbole et une couleur pour le reconnaître dans la liste. La corbeille de la liste supprime un voyage (annulable pendant quelques secondes).",
      "Onglet Partager : les photos de toutes les étapes sont réunies, jour par jour ; envoyez-les d'un coup par messagerie ou en archive .zip.",
    ],
    keywords: ['voyage', 'etapes', 'jours', 'multi', 'itineraire automatique', 'preparer'],
    action: { label: 'Ouvrir les voyages', target: 'trips' },
  },
  {
    id: 'offline',
    title: 'Utiliser sans Internet',
    summary: "Télécharger la carte et le relief d'un parcours pour rouler sans réseau.",
    steps: [
      "Ouvrez un parcours ou une trace puis « Carte hors ligne » : Groad estime le nombre de tuiles et la place nécessaire, puis les télécharge le long du tracé.",
      "Activez Réglages › Hors ligne › Mode hors ligne pour éviter toute requête inutile en zone sans réseau.",
      "Outils › Cartes hors ligne : téléchargez une zone (5 à 30 km autour du centre de la carte ou de votre position), sans parcours. Dans cette zone, « Naviguer » et les recalculs de parcours se font sur l'appareil (calcul approximatif).",
      "La navigation, le road book et l'enregistrement fonctionnent sans réseau ; le calcul d'un nouvel itinéraire, la recherche d'adresse et la météo demandent Internet.",
    ],
    tips: ["Téléchargez en Wi-Fi, avant de partir : une carte détaillée peut peser plusieurs dizaines de Mo."],
    keywords: ['hors ligne', 'offline', 'sans reseau', 'tuiles', 'telecharger', 'carte', 'wifi'],
  },
  {
    id: 'view3d',
    title: 'Vue 3D et survol accéléré',
    summary: "Voir le relief et dérouler un trajet en accéléré au-dessus des montagnes.",
    steps: [
      "Le bouton « 3D » (colonne de droite) allume le relief ; inclinez la carte à deux doigts.",
      "Dans la fiche d'un parcours ou d'une trace, « Survol 3D accéléré » déroule le trajet : lecture/pause, curseur pour aller n'importe où, vitesses ×15 à ×120.",
      "Le survol montre les villages et villes traversés (pancartes), la pente du moment (le tracé se colore selon la pente), la prochaine direction à prendre, les passages difficiles et les points d'intérêt à venir.",
      "L'icône liste de la barre ouvre les détails : chiffres clés, profil d'altitude avec la position, puis les jalons du trajet. Un toucher sur un jalon saute juste avant lui.",
      "Toucher la carte met le survol en pause ; la croix l'arrête.",
    ],
    keywords: ['3d', 'relief', 'survol', 'accelere', 'montagne', 'inclinaison', 'video', 'pente', 'localites', 'village', 'jalons', 'direction', 'apercu'],
  },
  {
    id: 'tools',
    title: 'Outils de terrain',
    summary: "Repères, coordonnées, retour au départ, mesure, inclinomètre.",
    steps: [
      "Marquer ici (bouton de la carte, à droite) : pose un repère à votre position (danger, source, bivouac…), avec note et photos.",
      "Coordonnées : WGS84, LV95, Lambert-93 et plus code ; copie, message de secours et recherche par coordonnées.",
      "Retour au départ : guide par le chemin déjà parcouru (après 150 m avec le GPS actif).",
      "Mesurer : distance, cap et dénivelé entre des points de la carte. Inclinomètre : pente, dévers et cap avec les capteurs du téléphone.",
    ],
    keywords: ['repere', 'coordonnees', 'lv95', 'mesure', 'inclinometre', 'boussole', 'secours', 'retour'],
    action: { label: 'Ouvrir les outils', target: 'tools' },
  },
  {
    id: 'garage',
    title: 'Garage, manuel et entretien',
    summary: "Gérer vos véhicules, leur manuel, leur vue 3D et leurs rappels d'entretien.",
    steps: [
      "Outils › Garage : ajoutez un véhicule en tapant sa marque et son modèle (le catalogue complète, même avec une faute de frappe).",
      "« Manuel et 3D » ouvre la fiche : vue 3D, manuel, rappels. Un bouton mène au manuel officiel du constructeur : sa page de manuels, ou une recherche limitée à son site officiel. Rien n'est copié dans l'application.",
      "Suivez un entretien : il se compte en kilomètres, en heures ou en mois d'après vos traces, et se retrouve dans Statistiques.",
    ],
    keywords: ['vehicule', 'moto', 'quad', 'entretien', 'vidange', 'manuel', 'rappel', 'reservoir'],
    action: { label: 'Ouvrir le garage', target: 'garage' },
  },
  {
    id: 'live',
    title: 'Partager ma position en direct',
    summary: "Un lien pour qu'un proche vous suive sur une carte, sans compte ni application.",
    steps: [
      "Outils › Suivi en direct › « Démarrer le partage en direct ».",
      "Envoyez le lien par message, WhatsApp, SMS ou QR code. Quiconque possède le lien voit votre position.",
      "Gardez Groad ouvert, écran allumé. Arrêtez le partage quand vous voulez avec la bulle violette « Arrêter le partage de position » (en haut de la carte, et à côté de la bulle rouge d'arrêt de la navigation) : la position est effacée du serveur.",
      "Pendant une navigation, ouvrez « Options » puis « Partager mon trajet » : le partage démarre aussitôt avec le tracé, et vos proches voient votre position, votre vitesse, votre avancement et l'heure d'arrivée estimée. À votre arrivée, le partage s'arrête tout seul et leur page affiche « Arrivé à destination ».",
      "Sur leur page, « Me prévenir à l'arrivée » déclenche une notification et un signal sonore à la fin du trajet, tant que la page reste ouverte. À l'arrivée, « Prévenir un proche de mon arrivée » prépare aussi un message « Bien arrivé » dans la messagerie de votre choix.",
      "« Partager ma position » (écran GPS) envoie une position ponctuelle : le lien ouvre une carte Groad dans le navigateur du destinataire, avec un bouton Itinéraire. Rien n'est stocké sur un serveur.",
      "« Partager le trajet » (itinéraire rapide ou liste des parcours) envoie le tracé à ceux qui partent avec vous : leur navigateur ouvre Groad et propose d'importer le parcours.",
      "Sortie de groupe : dans le même panneau, collez le lien de suivi de chaque membre. Tous se voient sur la carte, avec leur distance, et le plus éloigné est signalé. « Copier le lien du groupe » donne une page qui montre tout le monde.",
    ],
    tips: ["Il faut que le service de suivi soit installé sur le site : sinon le panneau dit que le suivi n'est pas disponible."],
    keywords: ['suivi', 'direct', 'proche', 'lien', 'position', 'partager', 'securite'],
    action: { label: 'Ouvrir le suivi en direct', target: 'live' },
  },
  {
    id: 'safety',
    title: 'Sécurité : chute, minuterie de retour, appel à l\'aide',
    summary: "Prévenir un proche si vous ne rentrez pas ou après une chute, sans jamais d'envoi automatique à votre place.",
    steps: [
      "Outils › Sécurité › « Détection de chute » : un choc violent à vitesse de route suivi d'une immobilité lance un compte à rebours de 30 secondes. Sans réponse, l'alarme sonne et le message d'alerte est préparé avec votre position.",
      "Renseignez un contact d'urgence : l'alerte propose de l'appeler, de lui écrire (SMS, WhatsApp) ou de partager le message. Les numéros d'urgence de votre pays (Paramètres › Pays) sont proposés, le 112 par défaut.",
      "Minuterie de retour : annoncez l'heure à laquelle vous comptez être rentré. Sans réponse à cette heure, l'alerte se prépare ; si le suivi en direct est actif, votre contact voit aussi l'heure dépassée, même si votre téléphone ne répond plus.",
      "« Essayer l'alerte » montre le déroulement sans rien envoyer ; « Demander de l'aide » ouvre aussitôt l'alerte.",
    ],
    tips: ["Un site web ne fonctionne que si Groad reste ouvert, écran allumé, et que le GPS est actif : ce n'est pas un appareil de secours. En cas de doute, appelez le 112."],
    keywords: ['securite', 'chute', 'accident', 'alerte', 'urgence', 'secours', 'minuterie', 'retour', 'sos', '112', 'contact', 'alarme'],
    action: { label: 'Ouvrir la sécurité', target: 'safety' },
  },
  {
    id: 'sync',
    title: 'Synchroniser mes appareils',
    summary: 'Retrouver parcours, traces, voyages, véhicules et réglages sur un autre téléphone, avec une sauvegarde chiffrée.',
    steps: [
      'Réglages › Synchronisation entre appareils › « Créer un code » : le code de 20 caractères reste sur l\'appareil.',
      'Sur l\'autre appareil, saisissez ce code, puis « Récupérer » : l\'écran de restauration montre ce qui sera ajouté et demande confirmation.',
      'La sauvegarde est chiffrée (AES-256) avant l\'envoi avec une clé tirée du code : le service ne peut pas la lire. Les photos n\'en font pas partie (8 Mo maximum).',
    ],
    tips: ['Sans le code, la sauvegarde est perdue pour tout le monde. Le fichier de sauvegarde reste possible, photos comprises.'],
    keywords: ['synchronisation', 'sync', 'appareil', 'telephone', 'chiffre', 'code', 'cloud', 'sauvegarde'],
    action: { label: 'Ouvrir les réglages', target: 'settings' },
  },
  {
    id: 'settings',
    title: 'Réglages utiles',
    summary: "Thème, gants, écran allumé, voix, navigation 3D, sorties de parcours.",
    steps: [
      "Thème : clair, sombre ou nuit, avec bascule automatique après le coucher du soleil.",
      "Mode gants / véhicule : agrandit les boutons.",
      "Navigation : annonces vocales, vibration, navigation en 3D, seuil de sortie de parcours et recalcul automatique.",
      "Services en ligne : autorisez ou non la recherche d'adresse, l'analyse des traces et la météo.",
      "Langue (français, allemand, italien, anglais ; les textes pas encore traduits restent en français) et économie de batterie (jamais, automatique sous 20 %, toujours).",
    ],
    keywords: ['theme', 'nuit', 'gants', 'voix', 'vibration', 'reglages', 'parametres'],
    action: { label: 'Ouvrir les réglages', target: 'settings' },
  },
  {
    id: 'privacy',
    title: 'Vos données et les services en ligne',
    summary: "Ce qui reste sur l'appareil, ce qui part sur Internet, et seulement avec votre accord.",
    steps: [
      "Parcours, traces, repères, photos, véhicules et réglages restent sur cet appareil, sans compte.",
      "Un service en ligne n'est appelé qu'après votre accord : itinéraires (BRouter), adresses (Photon, Nominatim), analyse des voies (Overpass), météo (Open-Meteo).",
      "Les fonds de carte sont chargés depuis leurs fournisseurs : ils voient votre adresse IP et la zone affichée.",
      "Réglages › Confidentialité et Services en ligne permettent de tout retirer ou refuser.",
    ],
    keywords: ['confidentialite', 'donnees', 'prive', 'rgpd', 'consentement', 'services', 'internet'],
    action: { label: 'Ouvrir les réglages', target: 'settings' },
  },
  {
    id: 'trouble',
    title: 'Dépannage',
    summary: "Le GPS ne répond pas, la carte reste vide, un itinéraire échoue…",
    steps: [
      "Le GPS ne répond pas : autorisez la position pour ce site dans le navigateur, activez la localisation du téléphone, sortez à découvert. Le site doit être ouvert en HTTPS.",
      "La carte reste vide : vérifiez la connexion ; hors ligne, seules les zones téléchargées s'affichent.",
      "Pas d'itinéraire : autorisez le calcul d'itinéraire (Réglages › Itinéraire automatique) ; essayez un autre véhicule ou un départ plus proche d'une voie.",
      "L'écran se verrouille : activez Réglages › GPS › Garder l'écran allumé.",
      "Une page paraît ancienne après une mise à jour : fermez puis rouvrez l'application.",
    ],
    tips: ["Rien de ce qui précède ? Utilisez « Proposer une amélioration » pour signaler le problème."],
    keywords: ['probleme', 'bug', 'erreur', 'panne', 'gps', 'carte vide', 'ne marche pas', 'aide'],
  },
];

// Minuscules et sans accents : « Dépannage » et « depannage » se valent.
export function normalizeText(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

function haystack(topic: HelpTopic): string {
  return normalizeText([topic.title, topic.summary, ...(topic.steps ?? []), ...(topic.tips ?? []), ...(topic.keywords ?? [])].join(' '));
}

// Les sujets dont le texte contient tous les mots tapés (dans n'importe quel ordre) ; tous quand la saisie est vide.
export function searchTopics(topics: HelpTopic[], query: string): HelpTopic[] {
  const words = normalizeText(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return topics;
  return topics.filter((topic) => {
    const text = haystack(topic);
    return words.every((word) => text.includes(word));
  });
}
