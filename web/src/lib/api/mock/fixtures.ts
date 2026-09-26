/**
 * SYNTHETIC development fixtures in the contract 0.2.1-draft graph shape.
 * Simplified from public Mumbai procedures for demo purposes only — not official
 * guidance. Fees and times are illustrative; unknown values stay `unknown`.
 */

import type {
  Condition,
  Evidence,
  Fee,
  Graph,
  Question,
  RequirementGroup,
  RequirementNode,
  StepNode,
  Why,
} from '../types.ts';

export type GraphDefinition = Omit<Graph, 'state' | 'evaluation'>;

export interface ProcedureTemplate {
  id: string;
  title: string;
  summary: string;
  jurisdictionId: string;
  jurisdictionName: string;
  graph: GraphDefinition;
}

const REVIEWED_AT = '2026-09-20T10:00:00.000Z';

const knownWhy = (text: string, evidenceIds: string[] = [], conditionIds: string[] = []): Why => ({
  status: 'known',
  text,
  conditionIds,
  requirementGroupIds: [],
  evidenceIds,
  reviewedAt: null,
});

const unknownFee: Fee = { status: 'unknown', amount: null, currency: null, note: null, evidenceIds: [] };
const inr = (amount: number, note: string, evidenceIds: string[] = []): Fee => ({
  status: 'published',
  amount,
  currency: 'INR',
  note,
  evidenceIds,
});

function step(
  s: Pick<StepNode, 'id' | 'title' | 'description'> &
    Partial<Omit<StepNode, 'id' | 'title' | 'description' | 'kind'>> & { whyText?: string }
): StepNode {
  const { whyText, ...rest } = s;
  return {
    kind: 'step',
    conditionId: null,
    actionable: true,
    department: null,
    office: null,
    applicationUrl: null,
    formUrl: null,
    fee: unknownFee,
    evidenceIds: [],
    reviewStatus: 'unreviewed',
    why: whyText ? knownWhy(whyText, s.evidenceIds ?? []) : knownWhy('Part of this procedure.', s.evidenceIds ?? []),
    ...rest,
  };
}

function req(id: string, title: string, description: string, evidenceIds: string[] = []): RequirementNode {
  return {
    id,
    kind: 'requirement',
    requirementKind: 'document',
    title,
    description,
    evidenceIds,
    reviewStatus: 'unreviewed',
    why: knownWhy('Listed as a required document for this step.', evidenceIds),
  };
}

function group(
  id: string,
  targetStepId: string,
  mode: 'all' | 'any',
  memberNodeIds: string[],
  conditionId: string | null = null,
  evidenceIds: string[] = []
): RequirementGroup {
  return { id, targetStepId, mode, memberNodeIds, conditionId, evidenceIds };
}

function evidence(e: Pick<Evidence, 'id' | 'sourceTitle' | 'sourceUrl' | 'excerpt' | 'claimText'> & Partial<Evidence>): Evidence {
  return {
    claimId: `claim_${e.id}`,
    sourceId: `src_${e.id}`,
    sourceVersionId: `src_${e.id}_v1`,
    sourceType: 'synthetic',
    jurisdictionId: 'in-mh-mumbai',
    pageNumber: null,
    section: null,
    fetchedAt: REVIEWED_AT,
    reviewedAt: null,
    publishedDate: null,
    effectiveDate: null,
    reviewStatus: 'unreviewed',
    ...e,
  };
}

/** Build one edge per group member, as the contract requires. */
function edgesFor(groups: RequirementGroup[]) {
  return groups.flatMap((g) =>
    g.memberNodeIds.map((member) => ({
      id: `edge_${member}__${g.targetStepId}__${g.id}`,
      sourceNodeId: member,
      targetStepId: g.targetStepId,
      requirementGroupId: g.id,
      evidenceIds: g.evidenceIds,
    }))
  );
}

// ---------------------------------------------------------------------------
// Template 1: Building plan approval (BMC, Mumbai)
// ---------------------------------------------------------------------------

const buildingEvidence: Evidence[] = [
  evidence({
    id: 'ev_dcpr_notice',
    sourceTitle: 'Development Control and Promotion Regulations for Greater Mumbai 2034 (sample excerpt)',
    sourceUrl: 'https://www.mcgm.gov.in/',
    claimText: 'Development needs a notice to the Commissioner with title documents, site plans and DP remarks.',
    excerpt:
      'Every person who intends to carry out development shall give notice in writing to the Commissioner, accompanied by title documents, site plans and DP remarks.',
    section: 'Regulation 3 (sample)',
  }),
  evidence({
    id: 'ev_fire_highrise',
    sourceTitle: 'Mumbai Fire Brigade — high-rise building guidance (sample excerpt)',
    sourceUrl: 'https://mumbaifirebrigade.in/',
    claimText: 'Buildings taller than 15 m need a provisional Fire NOC before plan approval.',
    excerpt:
      'For any building having a height exceeding 15 metres, a provisional fire No Objection Certificate is required before approval of plans.',
  }),
  evidence({
    id: 'ev_tree_act',
    sourceTitle: 'Maharashtra (Urban Areas) Protection and Preservation of Trees Act, 1975 (sample excerpt)',
    sourceUrl: 'https://www.mcgm.gov.in/',
    claimText: 'Tree Authority permission is needed before felling or transplanting a tree.',
    excerpt: 'No person shall fell or transplant any tree without the prior permission of the Tree Authority.',
    section: 'Section 8 (sample)',
  }),
  evidence({
    id: 'ev_structural',
    sourceTitle: 'BMC Building Proposal checklist (sample excerpt)',
    sourceUrl: 'https://autodcr.mcgm.gov.in/',
    claimText: 'A structural stability certificate from a licensed engineer is needed before plan scrutiny.',
    excerpt:
      'Structural stability certificate from a licensed Structural Engineer registered with MCGM is to be submitted before scrutiny of plans.',
  }),
];

const buildingConditions: Condition[] = [
  { id: 'cond_tall', answerKey: 'q_height_over_15m', operator: 'equals', value: true, evidenceIds: ['ev_fire_highrise'] },
  { id: 'cond_trees', answerKey: 'q_trees_affected', operator: 'equals', value: true, evidenceIds: ['ev_tree_act'] },
  { id: 'cond_land_own', answerKey: 'q_land_ownership', operator: 'equals', value: 'own', evidenceIds: ['ev_dcpr_notice'] },
  { id: 'cond_land_lease', answerKey: 'q_land_ownership', operator: 'equals', value: 'lease', evidenceIds: ['ev_dcpr_notice'] },
];

const buildingQuestions: Question[] = [
  {
    id: 'q_height_over_15m',
    text: 'Will your building be taller than 15 metres?',
    hint: 'That is roughly 5 floors. Your architect can tell you the exact height.',
    type: 'boolean',
    options: [],
    required: true,
    evidenceIds: ['ev_fire_highrise'],
    why: knownWhy('Buildings taller than 15 metres need a fire safety approval (Fire NOC).', ['ev_fire_highrise'], ['cond_tall']),
  },
  {
    id: 'q_land_ownership',
    text: 'Do you own the land, or is it on lease?',
    hint: 'This decides which proof of the land you need to submit.',
    type: 'choice',
    options: [
      { value: 'own', label: 'I own the land' },
      { value: 'lease', label: 'It is on lease' },
    ],
    required: true,
    evidenceIds: ['ev_dcpr_notice'],
    why: knownWhy('Owners and leaseholders submit different proof of the land.', ['ev_dcpr_notice'], ['cond_land_own', 'cond_land_lease']),
  },
  {
    id: 'q_trees_affected',
    text: 'Will building work cut or move any trees on your plot?',
    hint: 'You can skip this for now. The tree step will wait for your answer.',
    type: 'boolean',
    options: [],
    required: false,
    evidenceIds: ['ev_tree_act'],
    why: knownWhy('Cutting or moving trees needs permission from the Tree Authority.', ['ev_tree_act'], ['cond_trees']),
  },
];

const buildingSteps: StepNode[] = [
  step({
    id: 's_title_search',
    title: 'Check land ownership papers',
    description:
      'A lawyer checks 30 years of property records to confirm the land is legally yours and has no loans or disputes on it.',
    department: { id: 'dept_igr', name: 'Sub-Registrar office (Registration Dept.)' },
    applicationUrl: 'https://igrmaharashtra.gov.in/',
    fee: inr(1500, 'Search fee (sample)'),
    evidenceIds: ['ev_dcpr_notice'],
  }),
  step({
    id: 's_dp_remarks',
    title: 'Get zoning remarks for your plot',
    description:
      'Find out what the city plan allows on your plot, for example whether part of it is kept aside for a road or a garden.',
    department: { id: 'dept_dp', name: 'BMC Development Plan department' },
    applicationUrl: 'https://autodcr.mcgm.gov.in/',
    evidenceIds: ['ev_dcpr_notice'],
  }),
  step({
    id: 's_structural',
    title: 'Get the structural safety certificate',
    description:
      'A licensed structural engineer checks that the building design is safe, including for earthquakes, and tests the soil.',
    department: { id: 'dept_bp', name: 'Licensed structural engineer' },
    evidenceIds: ['ev_structural'],
  }),
  step({
    id: 's_fire_noc',
    title: 'Get fire safety approval (Fire NOC)',
    description: 'The fire brigade approves your fire escape routes and fire-fighting equipment plan.',
    conditionId: 'cond_tall',
    department: { id: 'dept_fire', name: 'Mumbai Fire Brigade' },
    office: { id: 'off_fire_hq', name: 'Mumbai Fire Brigade headquarters', address: 'Byculla, Mumbai' },
    evidenceIds: ['ev_fire_highrise'],
  }),
  step({
    id: 's_tree_noc',
    title: 'Get tree cutting permission',
    description: 'If trees on your plot will be cut or moved, the Tree Authority must allow it first.',
    conditionId: 'cond_trees',
    department: { id: 'dept_tree', name: 'BMC Tree Authority' },
    evidenceIds: ['ev_tree_act'],
  }),
  step({
    id: 's_iod',
    title: 'Get building plan approval (IOD)',
    description:
      "The BMC's first approval of your building plan. It lists the conditions you must meet before construction can start.",
    department: { id: 'dept_bp_bmc', name: 'BMC Building Proposal department' },
    applicationUrl: 'https://autodcr.mcgm.gov.in/',
    evidenceIds: ['ev_dcpr_notice', 'ev_structural'],
  }),
];

const buildingRequirements: RequirementNode[] = [
  req('r_sale_deed', 'Sale deed or conveyance deed', 'The registered document showing how you got the land.'),
  req('r_property_card', 'Property card or 7/12 extract', 'Government land record showing the owner.'),
  req('r_cts_number', 'Plot CTS / survey number and location plan', 'Identifies your plot on the city map.'),
  req('r_soil_report', 'Soil test report', 'From a soil testing lab, arranged by your engineer.'),
  req('r_elec_bill', 'Recent electricity bill of the site', 'Latest bill in the owner’s name.'),
  req('r_lease_deed', 'Registered lease agreement', 'Registered copy of the lease or development agreement.'),
];

const buildingGroups: RequirementGroup[] = [
  group('g_title_docs', 's_title_search', 'all', ['r_sale_deed', 'r_property_card'], null, ['ev_dcpr_notice']),
  group('g_dp_docs', 's_dp_remarks', 'all', ['r_cts_number'], null, ['ev_dcpr_notice']),
  group('g_struct_prereq', 's_structural', 'all', ['s_title_search', 's_dp_remarks'], null, ['ev_structural']),
  group('g_struct_docs', 's_structural', 'all', ['r_soil_report'], null, ['ev_structural']),
  group('g_fire_prereq', 's_fire_noc', 'all', ['s_dp_remarks'], null, ['ev_fire_highrise']),
  group('g_tree_prereq', 's_tree_noc', 'all', ['s_dp_remarks'], null, ['ev_tree_act']),
  group('g_iod_struct', 's_iod', 'all', ['s_structural'], null, ['ev_structural']),
  group('g_iod_fire', 's_iod', 'all', ['s_fire_noc'], 'cond_tall', ['ev_fire_highrise']),
  group('g_iod_tree', 's_iod', 'all', ['s_tree_noc'], 'cond_trees', ['ev_tree_act']),
  group('g_iod_proof_own', 's_iod', 'any', ['r_elec_bill', 'r_property_card'], 'cond_land_own', ['ev_dcpr_notice']),
  group('g_iod_proof_lease', 's_iod', 'all', ['r_lease_deed'], 'cond_land_lease', ['ev_dcpr_notice']),
];

const buildingGraph: GraphDefinition = {
  schemaVersion: 2,
  contractVersion: '0.2-draft',
  dataMode: 'synthetic',
  title: 'Building plan approval',
  procedure: {
    id: 'proc_bmc_building',
    versionId: 'proc_bmc_building_v1',
    jurisdictionId: 'in-mh-mumbai',
    title: 'Building plan approval (BMC, Mumbai)',
    status: 'fixture',
  },
  questions: buildingQuestions,
  conditions: buildingConditions,
  nodes: [...buildingSteps, ...buildingRequirements],
  requirementGroups: buildingGroups,
  edges: edgesFor(buildingGroups),
  parallelGroups: [{ id: 'par_title_dp', stepIds: ['s_title_search', 's_dp_remarks'], evidenceIds: ['ev_dcpr_notice'] }],
  evidence: buildingEvidence,
};

// ---------------------------------------------------------------------------
// Template 2: Shop & Establishment registration (Mumbai)
// ---------------------------------------------------------------------------

const shopEvidence: Evidence[] = [
  evidence({
    id: 'ev_shops_act',
    sourceTitle: 'Maharashtra Shops and Establishments Act, 2017 (sample excerpt)',
    sourceUrl: 'https://mahakamgar.maharashtra.gov.in/',
    claimText: 'Every establishment must be registered or send an intimation.',
    excerpt: 'Every employer of an establishment shall apply for registration or give intimation of commencement of business.',
  }),
  evidence({
    id: 'ev_fssai',
    sourceTitle: 'FSSAI — licensing and registration of food businesses (sample excerpt)',
    sourceUrl: 'https://foscos.fssai.gov.in/',
    claimText: 'Food businesses need FSSAI registration or a licence.',
    excerpt: 'No person shall commence or carry on any food business except under a licence or registration.',
  }),
  evidence({
    id: 'ev_skysign',
    sourceTitle: 'BMC — skysign and advertisement permission (sample excerpt)',
    sourceUrl: 'https://portal.mcgm.gov.in/',
    claimText: 'Shop signboards need BMC permission.',
    excerpt: 'No sky sign or advertisement shall be erected or displayed without written permission of the Commissioner.',
  }),
];

const shopConditions: Condition[] = [
  { id: 'cond_food', answerKey: 'q_sells_food', operator: 'equals', value: true, evidenceIds: ['ev_fssai'] },
  { id: 'cond_signboard', answerKey: 'q_signboard', operator: 'equals', value: true, evidenceIds: ['ev_skysign'] },
];

const shopQuestions: Question[] = [
  {
    id: 'q_sells_food',
    text: 'Will your shop sell or serve food?',
    hint: 'Includes packaged snacks, tea, sweets or a restaurant.',
    type: 'boolean',
    options: [],
    required: true,
    evidenceIds: ['ev_fssai'],
    why: knownWhy('Food businesses need an FSSAI food licence or registration.', ['ev_fssai'], ['cond_food']),
  },
  {
    id: 'q_signboard',
    text: 'Will you put up a signboard outside the shop?',
    hint: 'You can skip this and decide later.',
    type: 'boolean',
    options: [],
    required: false,
    evidenceIds: ['ev_skysign'],
    why: knownWhy('Signboards outside a shop need BMC permission.', ['ev_skysign'], ['cond_signboard']),
  },
];

const shopSteps: StepNode[] = [
  step({
    id: 's_collect_docs',
    title: 'Collect ID and address proof',
    description: 'Keep your identity proof and proof of the shop address ready. You will upload these online.',
    evidenceIds: ['ev_shops_act'],
  }),
  step({
    id: 's_shop_registration',
    title: 'Register your shop (Shop & Establishment)',
    description: 'Apply online to register your shop. You get a registration certificate to display in the shop.',
    department: { id: 'dept_labour', name: 'Labour Department, Maharashtra' },
    applicationUrl: 'https://mahakamgar.maharashtra.gov.in/',
    evidenceIds: ['ev_shops_act'],
  }),
  step({
    id: 's_fssai',
    title: 'Get a food licence (FSSAI)',
    description: 'Register your food business with the food safety authority before you start selling.',
    conditionId: 'cond_food',
    department: { id: 'dept_fssai', name: 'Food Safety and Standards Authority of India' },
    applicationUrl: 'https://foscos.fssai.gov.in/',
    fee: inr(100, 'Basic registration, per year (sample)', ['ev_fssai']),
    evidenceIds: ['ev_fssai'],
  }),
  step({
    id: 's_signboard',
    title: 'Get signboard permission',
    description: 'Apply to the BMC for permission to put up your shop signboard.',
    conditionId: 'cond_signboard',
    department: { id: 'dept_bmc_license', name: 'BMC Licence department' },
    evidenceIds: ['ev_skysign'],
  }),
];

const shopRequirements: RequirementNode[] = [
  req('r_pan', 'PAN card', 'PAN of the owner or the business.'),
  req('r_aadhaar', 'Aadhaar card', 'Identity proof of the owner.'),
  req('r_rent_agreement', 'Rent agreement of the shop', 'If the shop is rented.'),
  req('r_shop_elec_bill', 'Electricity bill of the shop', 'If you own the shop premises.'),
  req('r_shop_photo', 'Photo of the shop front', 'Showing the shop name.'),
];

const shopGroups: RequirementGroup[] = [
  group('g_docs_id', 's_collect_docs', 'all', ['r_pan', 'r_aadhaar'], null, ['ev_shops_act']),
  group('g_docs_address', 's_collect_docs', 'any', ['r_rent_agreement', 'r_shop_elec_bill'], null, ['ev_shops_act']),
  group('g_reg_prereq', 's_shop_registration', 'all', ['s_collect_docs'], null, ['ev_shops_act']),
  group('g_fssai_prereq', 's_fssai', 'all', ['s_collect_docs'], null, ['ev_fssai']),
  group('g_sign_prereq', 's_signboard', 'all', ['s_shop_registration'], null, ['ev_skysign']),
  group('g_sign_docs', 's_signboard', 'all', ['r_shop_photo'], null, ['ev_skysign']),
];

const shopGraph: GraphDefinition = {
  schemaVersion: 2,
  contractVersion: '0.2-draft',
  dataMode: 'synthetic',
  title: 'Shop registration',
  procedure: {
    id: 'proc_shop_registration',
    versionId: 'proc_shop_registration_v1',
    jurisdictionId: 'in-mh-mumbai',
    title: 'Shop & Establishment registration (Mumbai)',
    status: 'fixture',
  },
  questions: shopQuestions,
  conditions: shopConditions,
  nodes: [...shopSteps, ...shopRequirements],
  requirementGroups: shopGroups,
  edges: edgesFor(shopGroups),
  parallelGroups: [{ id: 'par_reg_fssai', stepIds: ['s_shop_registration', 's_fssai'], evidenceIds: ['ev_shops_act'] }],
  evidence: shopEvidence,
};

export const PROCEDURE_TEMPLATES: ProcedureTemplate[] = [
  {
    id: 'tpl_bmc_building',
    title: 'Building plan approval',
    summary: 'Approvals you need from the BMC before you can build on your plot.',
    jurisdictionId: 'in-mh-mumbai',
    jurisdictionName: 'Mumbai (BMC)',
    graph: buildingGraph,
  },
  {
    id: 'tpl_shop_registration',
    title: 'Shop registration',
    summary: 'Register a new shop, and get a food licence or signboard permission if you need them.',
    jurisdictionId: 'in-mh-mumbai',
    jurisdictionName: 'Mumbai',
    graph: shopGraph,
  },
];

/** Plans that exist the first time the app runs, so the list isn't empty in demos. */
export const SEED_PLANS: {
  id: string;
  templateId: string;
  title: string;
  answers: Record<string, string | number | boolean | null>;
  completedStepIds: string[];
  declaredRequirementIds: string[];
  daysAgo: number;
}[] = [
  {
    id: 'a1b2c3d4-0000-4000-8000-000000000001',
    templateId: 'tpl_bmc_building',
    title: 'House on my plot in Andheri',
    answers: { q_height_over_15m: true, q_land_ownership: 'own' },
    completedStepIds: ['s_dp_remarks'],
    declaredRequirementIds: ['r_cts_number', 'r_sale_deed'],
    daysAgo: 2,
  },
  {
    id: 'a1b2c3d4-0000-4000-8000-000000000002',
    templateId: 'tpl_shop_registration',
    title: 'Tea stall in Dadar',
    answers: {},
    completedStepIds: [],
    declaredRequirementIds: [],
    daysAgo: 0,
  },
];
