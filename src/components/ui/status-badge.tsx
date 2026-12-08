import {
  ASSESSMENT_STATUS_META,
  EXTRACTION_STATUS_META,
  FINDING_SEVERITY_META,
  RECOMMENDATION_STATUS_META,
  VALIDATION_SEVERITY_META,
  cn,
} from '@/lib/utils';
import type {
  ExtractionFieldStatus,
  FindingSeverity,
  ProductComplianceStatus,
  RecommendationStatus,
  RequirementBindingNature,
  RequirementVerificationLevel,
  ValidationResultStatus,
  ValidationSeverity,
} from '@/types/domain';

export function AssessmentStatusBadge({ status }: { status: ProductComplianceStatus }) {
  const meta = ASSESSMENT_STATUS_META[status];
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold tracking-wide',
        meta.badgeClass
      )}
    >
      {meta.label}
    </span>
  );
}

export function ExtractionStatusBadge({ status }: { status: ExtractionFieldStatus }) {
  const meta = EXTRACTION_STATUS_META[status];
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium',
        meta.badgeClass
      )}
    >
      {meta.label}
    </span>
  );
}

export function ValidationSeverityBadge({ severity }: { severity: ValidationSeverity }) {
  const meta = VALIDATION_SEVERITY_META[severity];
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium',
        meta.badgeClass
      )}
    >
      {meta.label}
    </span>
  );
}

export function FindingSeverityBadge({ severity }: { severity: FindingSeverity }) {
  const meta = FINDING_SEVERITY_META[severity];
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium',
        meta.badgeClass
      )}
    >
      {meta.label}
    </span>
  );
}

export function RecommendationStatusBadge({ status }: { status: RecommendationStatus }) {
  const meta = RECOMMENDATION_STATUS_META[status];
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium',
        meta.badgeClass
      )}
    >
      {meta.label}
    </span>
  );
}

export function VerificationLevelBadge({ level }: { level: RequirementVerificationLevel }) {
  const map: Record<RequirementVerificationLevel, { label: string; cls: string }> = {
    VERIFIED_REQUIREMENT: {
      label: 'Verified Requirement',
      cls: 'bg-[#DCFCE7] text-[#15803D] border-[#BBF7D0] dark:bg-[#14532D] dark:text-[#4ADE80] dark:border-[#166534]',
    },
    DEMONSTRATION_RULE: {
      label: 'Demonstration Rule',
      cls: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800',
    },
    PENDING_VERIFICATION: {
      label: 'Pending Verification',
      cls: 'bg-[#FEF3C7] text-[#D97706] border-[#FDE68A] dark:bg-[#422006] dark:text-[#FBBF24] dark:border-[#78350F]',
    },
  };
  const meta = map[level];
  return (
    <span className={cn('inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium', meta.cls)}>
      {meta.label}
    </span>
  );
}

export function BindingNatureBadge({ nature }: { nature: RequirementBindingNature }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium',
        nature === 'BINDING_LEGAL'
          ? 'bg-muted text-foreground border-border'
          : 'bg-surface text-muted-foreground border-border'
      )}
    >
      {nature === 'BINDING_LEGAL' ? 'Binding Legal Scope' : 'Informational Guidance'}
    </span>
  );
}

export function ValidationResultStatusBadge({ status }: { status: ValidationResultStatus }) {
  const map: Record<ValidationResultStatus, { label: string; cls: string }> = {
    VALID: {
      label: 'VALID',
      cls: 'bg-[#DCFCE7] text-[#15803D] border-[#BBF7D0] dark:bg-[#14532D] dark:text-[#4ADE80] dark:border-[#166534]',
    },
    MISSING: {
      label: 'MISSING',
      cls: 'bg-[#FEF3C7] text-[#D97706] border-[#FDE68A] dark:bg-[#422006] dark:text-[#FBBF24] dark:border-[#78350F]',
    },
    INVALID: {
      label: 'INVALID',
      cls: 'bg-[#FEE2E2] text-[#DC2626] border-[#FECACA] dark:bg-[#450A0A] dark:text-[#F87171] dark:border-[#7F1D1D]',
    },
    CONFLICT: {
      label: 'CONFLICT',
      cls: 'bg-[#F3E8FF] text-[#7C3AED] border-[#E9D5FF] dark:bg-[#2E1065] dark:text-[#C4B5FD] dark:border-[#4C1D95]',
    },
    EXPIRED: {
      label: 'EXPIRED',
      cls: 'bg-[#FEE2E2] text-[#DC2626] border-[#FECACA] dark:bg-[#450A0A] dark:text-[#F87171] dark:border-[#7F1D1D]',
    },
    NEEDS_REVIEW: {
      label: 'NEEDS REVIEW',
      cls: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800',
    },
  };
  const meta = map[status];
  return (
    <span className={cn('inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold tracking-wide', meta.cls)}>
      {meta.label}
    </span>
  );
}
