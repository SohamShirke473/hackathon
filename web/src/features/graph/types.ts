/**
 * Core Types for Municipal Bureaucracy Path Visualizer (PSWB02)
 * Feature: Graph Visualization & Roadmaps Persistence
 * Primary Owner: Sahil
 *
 * NOTE: As per product requirements, we strictly distinguish:
 * 1. Applicability (applicable / not_applicable / unknown_condition)
 * 2. Readiness (ready / blocked / needs_information)
 * 3. Citizen Completion (self-reported checklist, NOT government verification)
 * 4. Evidence Review Status (reviewed / draft)
 */

export type ApplicabilityStatus =
  | 'applicable'
  | 'not_applicable'
  | 'unknown_condition';

export type ReadinessStatus =
  | 'ready'
  | 'blocked'
  | 'needs_information';

export type DependencyType =
  | 'prerequisite'     // Standard strict prerequisite (A must precede B)
  | 'alternative_or'   // OR requirement (A or B satisfies requirement group)
  | 'conditional';     // Conditional branch based on applicant attribute

export type SourceType =
  | 'official_portal'
  | 'municipal_circular'
  | 'gazette_notification'
  | 'statutory_act';

export interface StepCondition {
  field: string;
  label: string;
  operator: 'equals' | 'greater_than' | 'in';
  expectedValue: string | number | boolean;
  userAnswer?: string | number | boolean;
  isSatisfied?: boolean;
}

export interface RequirementGroup {
  id: string;
  title: string;
  type: 'ALL_REQUIRED' | 'ANY_ONE_REQUIRED'; // AND vs OR
  description?: string;
  stepIds: string[];
}

export interface EvidenceReference {
  id: string;
  sourceTitle: string;
  sourceUrl: string;
  excerpt: string;
  pageNumber?: number;
  sourceType: SourceType;
  reviewStatus: 'reviewed' | 'draft';
  officialPublishedDate?: string;
  lastReviewedAt: string;
}

export interface RoadmapStep {
  id: string;
  code: string;
  title: string;
  description: string;
  department: string;
  officialPortalUrl?: string;
  estimatedDuration?: string;
  estimatedFee?: string; // If published; unknown remains undefined
  
  // Status attributes
  applicability: ApplicabilityStatus;
  readiness: ReadinessStatus;
  isCompleted: boolean; // Citizen self-reported checklist
  isParallel: boolean;  // Sourced as capable of running concurrently
  
  // Dependency & Grouping attributes
  unmetPrerequisiteIds: string[];
  requirementGroupId?: string;
  condition?: StepCondition;
  evidenceIds: string[];

  // Data Integrity Warnings
  inconsistencyWarning?: boolean; // Set true when downstream is checked but prerequisite is unchecked
}

export interface RoadmapDependencyEdge {
  id: string;
  sourceStepId: string; // Prerequisite step
  targetStepId: string; // Dependent step
  dependencyType: DependencyType;
  requirementGroupId?: string;
  isBlocked: boolean; // Computed: true if sourceStep is not completed
  label?: string;
}

export interface EvaluatedRoadmap {
  id: string;
  procedureId: string;
  procedureTitle: string;
  procedureVersion: string; // Pinned version for procedural integrity
  jurisdictionId: string;
  jurisdictionName: string;
  lastEvaluatedAt: string;
  
  steps: RoadmapStep[];
  dependencies: RoadmapDependencyEdge[];
  requirementGroups: RequirementGroup[];
  evidenceMap: Record<string, EvidenceReference>;
  
  summary: {
    totalApplicableSteps: number;
    completedSteps: number;
    readySteps: number;
    blockedSteps: number;
    progressPercentage: number;
  };
  
  warnings: string[];
}

/**
 * Props Contract between Dhruv (Enclosing Page) and Sahil (Graph Visualizer)
 */
export interface RoadmapGraphProps {
  roadmap: EvaluatedRoadmap;
  selectedStepId?: string | null;
  onSelectStep: (stepId: string) => void;
  onToggleStepComplete: (stepId: string, isCompleted: boolean) => void;
  className?: string;
  readOnly?: boolean;
}
