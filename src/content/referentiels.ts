import type { IconName } from '../ui/assets';

export type ReferenceCategory = 'ias3' | 'catastrophe';
export type ReferenceKind = 'official' | 'international' | 'learning' | 'project' | 'local';

export interface ReferenceEntry {
  id: string;
  category: ReferenceCategory;
  title: string;
  publisher: string;
  version: string;
  kind: ReferenceKind;
  icon: IconName;
  description: string;
  keywords: string;
  url?: string;
  format?: string;
  domain?: string;
}

// Catalogue embarqué : aucun document externe n'est chargé automatiquement.
// La date concerne la vérification des liens, pas une validation médicale du corpus.
export const REFERENCES_CHECKED = '20.12.2026';

export const REFERENCES: readonly ReferenceEntry[] = [
  {
    "id": "ias3",
    "category": "ias3",
    "title": "Règlement First Aid IAS niveau 3",
    "publisher": "Interassociation de sauvetage (IAS)",
    "version": "Doc. 30 · 05.12.2022",
    "kind": "official",
    "icon": "profile",
    "description": "Objectifs de formation, cadre de pratique, évaluation du patient et exigences du niveau 3.",
    "keywords": "competences cours secouriste Smedrix",
    "url": "https://www.144.ch/wp-content/uploads/2023/04/First-Aid-IVR-Doc.-30-Kursreglement-IVR-Stufe-3-f.pdf",
    "format": "PDF"
  },
  {
    "id": "xabcde",
    "category": "ias3",
    "title": "XABCDE · Bilan primaire",
    "publisher": "IAS / révision SECUR-QUIZ",
    "version": "Règlement IAS niveau 3 · 2022",
    "kind": "learning",
    "icon": "airway",
    "description": "Repère pédagogique pour organiser l’évaluation du patient : X, hémorragie majeure ; A, voies aériennes ; B, respiration ; C, circulation ; D, état neurologique ; E, examen et environnement.",
    "keywords": "ABCDE CABCDE bilan hémorragie traumatisme surveillance",
    "url": "https://www.144.ch/fr/assurance-qualite/premiers-secours/",
    "format": "Page officielle",
    "domain": "approche-c-abcde-et-hemorragies"
  },
  {
    "id": "src",
    "category": "ias3",
    "title": "BLS-AED-SRC · Guidelines 2025",
    "publisher": "Swiss Resuscitation Council (SRC)",
    "version": "Directives de cours 2025",
    "kind": "official",
    "icon": "circulation",
    "description": "Directives de formation et algorithme BLS-AED. Attention : une partie du corpus de quiz est historiquement indexée sur le SRC 2021 ; la révision du contenu doit être validée par un instructeur.",
    "keywords": "RCP réanimation défibrillation DAE arrêt cardiaque",
    "url": "https://www.resuscitation.ch/fr/guidelines-2025",
    "format": "Page officielle",
    "domain": "reanimation-cardiopulmonaire-src-2021"
  },
  {
    "id": "src-algo",
    "category": "ias3",
    "title": "Algorithme BLS-AED-SRC 2025",
    "publisher": "Swiss Resuscitation Council (SRC)",
    "version": "V1.0 · 12.11.2025",
    "kind": "official",
    "icon": "circulation",
    "description": "Document graphique en français de l’algorithme de prise en charge. Consulter la publication originale du SRC.",
    "keywords": "RCP réanimation DAE PDF arrêt cardiaque",
    "url": "https://www.resuscitation.ch/fileadmin/user_upload/Kursinformationen/Kursinformationen_2025/20251112_Algorithmus_FR_1.0.pdf",
    "format": "PDF"
  },
  {
    "id": "casu",
    "category": "ias3",
    "title": "Alerte et régulation sanitaire 144",
    "publisher": "Hôpitaux universitaires de Genève (HUG)",
    "version": "Page institutionnelle",
    "kind": "official",
    "icon": "intervention",
    "description": "Mission de la centrale d’appels sanitaires urgents, informations utiles à l’alerte et organisation des secours genevois.",
    "keywords": "alarme appel transmission bilan Genève CASU",
    "url": "https://www.hug.ch/urgences-adultes/unite-urgences-sante-144",
    "format": "Page officielle",
    "domain": "alerte-et-transmission-du-bilan"
  },
  {
    "id": "katamed",
    "category": "catastrophe",
    "title": "Réseau national de médecine de catastrophe",
    "publisher": "OFPP · KATAMED",
    "version": "Page institutionnelle",
    "kind": "official",
    "icon": "catastrophe",
    "description": "Coordination sanitaire suisse lors de situations exceptionnelles. Documentation institutionnelle et rapport sur la réorientation du SSC.",
    "keywords": "SSC service sanitaire coordonné KATAMED afflux victimes Suisse",
    "url": "https://www.babs.admin.ch/fr/reseau-national-de-medecine-de-catastrophe-katamed",
    "format": "Page officielle"
  },
  {
    "id": "manv",
    "category": "catastrophe",
    "title": "Concept suisse de gestion des événements majeurs",
    "publisher": "IAS / KATAMED",
    "version": "Information du 27.05.2026",
    "kind": "project",
    "icon": "groups",
    "description": "Présentation des travaux sur les futures directives MANV. Cette publication décrit un projet ; elle ne constitue pas une directive opérationnelle en vigueur.",
    "keywords": "MANV IMV afflux catastrophe concept cantons",
    "url": "https://www.144.ch/fr/konzept-zur-bewaeltigung-von-grossereignissen/",
    "format": "Page officielle"
  },
  {
    "id": "methane",
    "category": "catastrophe",
    "title": "METHANE · Message initial",
    "publisher": "JESIP · Royaume-Uni",
    "version": "Doctrine interservices",
    "kind": "international",
    "icon": "methane",
    "description": "Repère pour structurer un compte rendu de scène : nature majeure de l’événement, localisation, type, dangers, accès, victimes et moyens de secours. Adapter au protocole cantonal enseigné.",
    "keywords": "METHANE ETHANE message transmission incident",
    "url": "https://www.jesip.org.uk/joint-doctrine/early-stages-of-an-incident-m-ethane/",
    "format": "Source internationale (EN)",
    "domain": "protocole-methane-et-transmission-imv"
  },
  {
    "id": "start",
    "category": "catastrophe",
    "title": "START · Pré-triage",
    "publisher": "CHEMM · HHS (États-Unis)",
    "version": "Source internationale",
    "kind": "international",
    "icon": "start",
    "description": "Documentation de l’algorithme START adulte utilisé comme modèle pédagogique dans SECUR-QUIZ. Ne pas assimiler cette source au protocole cantonal suisse.",
    "keywords": "START IMV triage priorités catégories victimes",
    "url": "https://chemm.hhs.gov/incident-primer/triage/start-triage",
    "format": "Source internationale (EN)",
    "domain": "algorithme-start-et-triage-imv"
  },
  {
    "id": "pma",
    "category": "catastrophe",
    "title": "PMA · Poste médical avancé",
    "publisher": "Révision SECUR-QUIZ / doctrine locale",
    "version": "Document local à fournir",
    "kind": "local",
    "icon": "pma",
    "description": "Repères de formation : organisation du PMA, réévaluation, suivi et évacuation. Le document institutionnel applicable doit être fourni par le formateur.",
    "keywords": "PMA poste médical avancé évacuation régulation réévaluation flux"
  },
  {
    "id": "tracer",
    "category": "catastrophe",
    "title": "TRACER · Suivi des victimes",
    "publisher": "Révision SECUR-QUIZ / doctrine PICA-HUG",
    "version": "Document local à fournir",
    "kind": "local",
    "icon": "tracer",
    "description": "Thème de formation consacré à la traçabilité et au suivi au PMA. Le protocole local complet n’est pas reproduit sans document autorisé et validé.",
    "keywords": "TRACER PICA suivi patients fiche victime identification PMA",
    "domain": "tracer-et-suivi-des-victimes-au-pma"
  },
  {
    "id": "brulures",
    "category": "catastrophe",
    "title": "Brûlures · Protocole local",
    "publisher": "Révision SECUR-QUIZ / BSC Genève",
    "version": "Document local à fournir",
    "kind": "local",
    "icon": "exposure",
    "description": "Thème du corpus lié aux situations de brûlures. La version officielle du protocole local et son périmètre de compétence doivent être confirmés par le formateur.",
    "keywords": "BSC PICA HUG brûlure brûlé thermique",
    "domain": "protocole-brulures-bsc-geneve"
  }
];

export const REFERENCE_KIND_LABEL: Record<ReferenceKind, string> = {
  official: 'Source officielle CH',
  international: 'Source internationale',
  learning: 'Repère pédagogique',
  project: 'Projet en cours',
  local: 'Protocole local à compléter',
};

const normalized = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('fr');

export function filterReferences(category: ReferenceCategory | 'all', query: string): ReferenceEntry[] {
  const terms = normalized(query).trim().split(/\s+/).filter(Boolean);
  return REFERENCES.filter((entry) => {
    if (category !== 'all' && entry.category !== category) return false;
    const haystack = normalized([entry.title, entry.publisher, entry.description, entry.keywords, entry.version, REFERENCE_KIND_LABEL[entry.kind]].join(' '));
    return terms.every((term) => haystack.includes(term));
  });
}
