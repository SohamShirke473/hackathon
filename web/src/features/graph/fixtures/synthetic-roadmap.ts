/**
 * Comprehensive Synthetic Fixture for Municipal Bureaucracy Path Visualizer
 * Scenario: BMC (Brihanmumbai Municipal Corporation) Building Plan Approval & IOD Clearance
 *
 * Demonstrates:
 * 1. AND Dependency: Step 4 requires Step 1 AND Step 2
 * 2. OR Document Alternative: Utility Proof accepts Electricity Bill OR Registered Lease (Group 1)
 * 3. Conditional Branch: Step 5 is required because building height > 15m (satisfied condition)
 * 4. Unresolved Condition: Step 6 requires applicant clarification (tree cutting requirement)
 * 5. Parallel Execution: Step 1 and Step 2 can proceed concurrently
 * 6. Evidence Provenance: Every step and rule links to official cited circulars/DCPR 2034
 */

import type { EvaluatedRoadmap, EvidenceReference } from '../types.ts';

export const SYNTHETIC_EVIDENCE_MAP: Record<string, EvidenceReference> = {
  'ev-dcpr-2034-sec3': {
    id: 'ev-dcpr-2034-sec3',
    sourceTitle: 'Development Control and Promotion Regulations for Greater Mumbai (DCPR-2034)',
    sourceUrl: 'https://www.mcgm.gov.in/irj/portal/anonymous/qldcpr2034',
    excerpt: 'Regulation 3(1): Every person who intends to carry out development, erect, re-erect or make alterations in any building shall give notice in writing to the Commissioner in the prescribed form accompanied by title documents, site plans, and DP remarks.',
    pageNumber: 24,
    sourceType: 'statutory_act',
    reviewStatus: 'reviewed',
    officialPublishedDate: '2018-05-08',
    lastReviewedAt: '2026-09-20T10:00:00Z',
  },
  'ev-fire-act-2006': {
    id: 'ev-fire-act-2006',
    sourceTitle: 'Maharashtra Fire Prevention and Life Safety Measures Act & Circular CFO/04',
    sourceUrl: 'https://fire.mcgm.gov.in/guidelines/highrise-noc',
    excerpt: 'Section 4: For any residential or commercial building having a height exceeding 15 meters, prior provisional Fire No Objection Certificate (NOC) from Chief Fire Officer is mandatory prior to issuance of Intimation of Disapproval (IOD).',
    pageNumber: 8,
    sourceType: 'municipal_circular',
    reviewStatus: 'reviewed',
    officialPublishedDate: '2020-01-15',
    lastReviewedAt: '2026-09-22T14:30:00Z',
  },
  'ev-tree-act-1975': {
    id: 'ev-tree-act-1975',
    sourceTitle: 'Maharashtra (Urban Areas) Protection and Preservation of Trees Act, 1975',
    sourceUrl: 'https://treeauthority.mcgm.gov.in/regulations',
    excerpt: 'Section 8: Prior permission of the Tree Authority shall be obtained if any tree is proposed to be felled or transplanted for any civil construction activity.',
    pageNumber: 12,
    sourceType: 'statutory_act',
    reviewStatus: 'reviewed',
    officialPublishedDate: '2019-11-04',
    lastReviewedAt: '2026-09-18T09:15:00Z',
  },
  'ev-auto-dcr-circular': {
    id: 'ev-auto-dcr-circular',
    sourceTitle: 'MCGM AutoDCR Building Proposal Department Operational Manual',
    sourceUrl: 'https://autodcr.mcgm.gov.in/portal/manuals/architect-scrutiny.pdf',
    excerpt: 'Checklist Item 2.4: Structural Stability Certificate issued and endorsed by licensed Structural Engineer registered with MCGM is compulsory before scrutiny of building elevation drawings.',
    pageNumber: 17,
    sourceType: 'official_portal',
    reviewStatus: 'reviewed',
    officialPublishedDate: '2022-03-30',
    lastReviewedAt: '2026-09-25T11:00:00Z',
  },
};

export const SYNTHETIC_ROADMAP_FIXTURE: EvaluatedRoadmap = {
  id: 'rdmp-mumbai-bldg-001',
  procedureId: 'bmc-building-plan-iod',
  procedureTitle: 'Building Plan Approval & Intimation of Disapproval (IOD)',
  procedureVersion: '2026.1-mumbai-dcpr',
  jurisdictionId: 'in-mh-mum',
  jurisdictionName: 'Brihanmumbai Municipal Corporation (BMC), Mumbai',
  lastEvaluatedAt: new Date().toISOString(),
  evidenceMap: SYNTHETIC_EVIDENCE_MAP,

  requirementGroups: [
    {
      id: 'grp-address-proof',
      title: 'Premises Ownership / Possession Proof',
      type: 'ANY_ONE_REQUIRED', // OR logic
      description: 'Provide either the latest Electricity Utility Bill OR Registered Lease Agreement',
      stepIds: ['step-address-elec', 'step-address-lease'],
    },
  ],

  steps: [
    {
      id: 'step-title-search',
      code: 'DOC_TITLE_SEARCH',
      title: 'Obtain 30-Year Title Search & Non-Encumbrance Report',
      description: 'Procure advocate-certified search report verifying clean title ownership of the plot from Sub-Registrar office records.',
      department: 'Revenue & Registration Department / Sub-Registrar',
      officialPortalUrl: 'https://igrmaharashtra.gov.in',
      estimatedDuration: '7-10 Days',
      estimatedFee: '₹1,500 Search Fee',
      applicability: 'applicable',
      readiness: 'ready',
      isCompleted: false,
      isParallel: true, // Parallel with Zoning Scrutiny
      unmetPrerequisiteIds: [],
      evidenceIds: ['ev-dcpr-2034-sec3'],
    },
    {
      id: 'step-zoning-dp',
      code: 'DCR_DP_REMARKS',
      title: 'Obtain Development Plan (DCPR 2034) Zoning Remarks',
      description: 'Download authenticated Development Plan 2034 reservation remarks and road widening line demarcations from MCGM GIS portal.',
      department: 'Chief Engineer (Development Plan), BMC',
      officialPortalUrl: 'https://autodcr.mcgm.gov.in',
      estimatedDuration: '3-5 Days',
      estimatedFee: '₹2,500',
      applicability: 'applicable',
      readiness: 'ready',
      isCompleted: false,
      isParallel: true, // Can proceed concurrently with title search
      unmetPrerequisiteIds: [],
      evidenceIds: ['ev-dcpr-2034-sec3'],
    },
    {
      id: 'step-address-elec',
      code: 'PROOF_ELEC_BILL',
      title: 'Electricity Meter Bill of Site (Option A)',
      description: 'Latest 3 months utility bill (BEST/Adani Electricity/MSEDCL) in the applicant or owner name.',
      department: 'Utility Provider (BEST / Adani Energy)',
      officialPortalUrl: 'https://www.adanielectricity.com',
      estimatedDuration: 'Immediate',
      applicability: 'applicable',
      readiness: 'ready',
      isCompleted: false,
      isParallel: true,
      requirementGroupId: 'grp-address-proof',
      unmetPrerequisiteIds: [],
      evidenceIds: ['ev-dcpr-2034-sec3'],
    },
    {
      id: 'step-address-lease',
      code: 'PROOF_REG_LEASE',
      title: 'Registered Lease / Concession Agreement (Option B)',
      description: 'Registered copy of lease deed or development agreement if title is not freehold.',
      department: 'Sub-Registrar of Assurances, Mumbai',
      officialPortalUrl: 'https://igrmaharashtra.gov.in',
      estimatedDuration: '1 Day',
      applicability: 'applicable',
      readiness: 'ready',
      isCompleted: false,
      isParallel: true,
      requirementGroupId: 'grp-address-proof',
      unmetPrerequisiteIds: [],
      evidenceIds: ['ev-dcpr-2034-sec3'],
    },
    {
      id: 'step-struct-cert',
      code: 'STRUCT_STABILITY_NOC',
      title: 'Structural Stability & Soil Test Certification',
      description: 'Submit structural design calculations conforming to NBC seismic zones along with geotechnical soil investigation test results.',
      department: 'Licensed Structural Engineer / BMC Building Proposal',
      officialPortalUrl: 'https://autodcr.mcgm.gov.in',
      estimatedDuration: '14 Days',
      estimatedFee: 'Professional Engineer Charges',
      applicability: 'applicable',
      readiness: 'blocked', // Blocked until Title Search AND DP Remarks are complete (AND logic)
      isCompleted: false,
      isParallel: false,
      unmetPrerequisiteIds: ['step-title-search', 'step-zoning-dp'],
      evidenceIds: ['ev-auto-dcr-circular'],
    },
    {
      id: 'step-fire-noc',
      code: 'CFO_PROVISIONAL_NOC',
      title: 'Chief Fire Officer (CFO) Provisional Fire Safety NOC',
      description: 'Mandatory fire evacuation plan and fire fighting equipment layout endorsement for buildings exceeding 15 meters in height.',
      department: 'Mumbai Fire Brigade, Byculla HQ',
      officialPortalUrl: 'https://fire.mcgm.gov.in',
      estimatedDuration: '21 Days',
      estimatedFee: '₹10 per sq. meter scrutiny fee',
      applicability: 'applicable',
      readiness: 'blocked',
      isCompleted: false,
      isParallel: true, // Can run in parallel with structural certification once DP remarks exist
      condition: {
        field: 'buildingHeightMeters',
        label: 'Building Height > 15m',
        operator: 'greater_than',
        expectedValue: 15,
        userAnswer: 24, // High-rise residential (24 meters)
        isSatisfied: true,
      },
      unmetPrerequisiteIds: ['step-zoning-dp'],
      evidenceIds: ['ev-fire-act-2006'],
    },
    {
      id: 'step-tree-noc',
      code: 'TREE_AUTHORITY_NOC',
      title: 'Tree Authority Clearance & Plantation Demarcation',
      description: 'Required if construction footprints impact existing protected trees on the parcel.',
      department: 'Tree Authority & Gardens Department, BMC',
      officialPortalUrl: 'https://treeauthority.mcgm.gov.in',
      estimatedDuration: '30 Days',
      applicability: 'unknown_condition', // Missing user answer! Needs clarification
      readiness: 'needs_information',
      isCompleted: false,
      isParallel: true,
      condition: {
        field: 'treeImpactOnPlot',
        label: 'Plot has existing trees impacted by proposed building footprint',
        operator: 'equals',
        expectedValue: true,
        userAnswer: undefined, // Unknown!
        isSatisfied: undefined,
      },
      unmetPrerequisiteIds: ['step-zoning-dp'],
      evidenceIds: ['ev-tree-act-1975'],
    },
    {
      id: 'step-iod-issuance',
      code: 'IOD_ISSUANCE_APPROVAL',
      title: 'Grant of Intimation of Disapproval (IOD)',
      description: 'Comprehensive sanction letter under Section 346 of BMC Act outlining 40+ statutory conditions to be satisfied before Commencement Certificate (CC).',
      department: 'Executive Engineer (Building Proposal), BMC',
      officialPortalUrl: 'https://autodcr.mcgm.gov.in',
      estimatedDuration: '30-45 Days',
      estimatedFee: 'Development charges + IOD scrutiny cess',
      applicability: 'applicable',
      readiness: 'blocked',
      isCompleted: false,
      isParallel: false,
      // Requires: Structural Stability AND Fire NOC AND (Electricity Bill OR Lease Deed)
      unmetPrerequisiteIds: [
        'step-struct-cert',
        'step-fire-noc',
        'grp-address-proof',
      ],
      evidenceIds: ['ev-dcpr-2034-sec3', 'ev-auto-dcr-circular'],
    },
  ],

  dependencies: [
    // Step 4 (Structural Stability) requires Step 1 (Title Search) AND Step 2 (Zoning DP)
    {
      id: 'dep-title-to-struct',
      sourceStepId: 'step-title-search',
      targetStepId: 'step-struct-cert',
      dependencyType: 'prerequisite',
      isBlocked: true,
      label: 'Title Ownership Required',
    },
    {
      id: 'dep-zoning-to-struct',
      sourceStepId: 'step-zoning-dp',
      targetStepId: 'step-struct-cert',
      dependencyType: 'prerequisite',
      isBlocked: true,
      label: 'Zoning Alignment Required',
    },
    // Step 5 (Fire NOC) requires Step 2 (Zoning DP)
    {
      id: 'dep-zoning-to-fire',
      sourceStepId: 'step-zoning-dp',
      targetStepId: 'step-fire-noc',
      dependencyType: 'conditional',
      isBlocked: true,
      label: 'Building Height > 15m',
    },
    // Step 6 (Tree NOC) requires Step 2 (Zoning DP)
    {
      id: 'dep-zoning-to-tree',
      sourceStepId: 'step-zoning-dp',
      targetStepId: 'step-tree-noc',
      dependencyType: 'conditional',
      isBlocked: true,
      label: 'Pending Tree Impact Answer',
    },
    // Step 7 (IOD Approval) requires Step 4, Step 5, and Utility Proof (Option A or B)
    {
      id: 'dep-struct-to-iod',
      sourceStepId: 'step-struct-cert',
      targetStepId: 'step-iod-issuance',
      dependencyType: 'prerequisite',
      isBlocked: true,
      label: 'Structural Clearance',
    },
    {
      id: 'dep-fire-to-iod',
      sourceStepId: 'step-fire-noc',
      targetStepId: 'step-iod-issuance',
      dependencyType: 'prerequisite',
      isBlocked: true,
      label: 'CFO Fire NOC',
    },
    {
      id: 'dep-elec-to-iod',
      sourceStepId: 'step-address-elec',
      targetStepId: 'step-iod-issuance',
      dependencyType: 'alternative_or',
      requirementGroupId: 'grp-address-proof',
      isBlocked: true,
      label: 'Address Proof (1 of 2)',
    },
    {
      id: 'dep-lease-to-iod',
      sourceStepId: 'step-address-lease',
      targetStepId: 'step-iod-issuance',
      dependencyType: 'alternative_or',
      requirementGroupId: 'grp-address-proof',
      isBlocked: true,
      label: 'Address Proof (1 of 2)',
    },
  ],

  summary: {
    totalApplicableSteps: 7, // 7 applicable, 1 unknown
    completedSteps: 0,
    readySteps: 4, // step-title-search, step-zoning-dp, step-address-elec, step-address-lease
    blockedSteps: 3, // step-struct-cert, step-fire-noc, step-iod-issuance
    progressPercentage: 0,
  },

  warnings: [
    'One conditional step ("Tree Authority Clearance") has unresolved plot tree impact. Clarification requested.',
    'Self-reported checklist progress is personal preparation tracking, NOT official government verification.',
  ],
};
