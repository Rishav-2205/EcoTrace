import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';
import type {
  DocumentCategory,
  ExtractionFieldStatus,
  FindingSeverity,
  FindingType,
  ProductComplianceStatus,
  RecommendationStatus,
  ValidationSeverity,
} from '@/types/domain';

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  const val = bytes / Math.pow(1024, i);
  return `${val.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

export function formatDate(dateIso: string | null | undefined): string {
  if (!dateIso) return 'Not assessed';
  const d = new Date(dateIso);
  if (Number.isNaN(d.getTime())) return dateIso;
  return d.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function formatDateTime(dateIso: string | null | undefined): string {
  if (!dateIso) return '—';
  const d = new Date(dateIso);
  if (Number.isNaN(d.getTime())) return dateIso;
  return d.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const DOCUMENT_CATEGORY_LABELS: Record<DocumentCategory, string> = {
  TECHNICAL_SPECIFICATION: 'Technical Specification',
  MATERIAL_DECLARATION: 'Material Declaration',
  SUPPLIER_DECLARATION: 'Supplier Declaration',
  RECYCLED_CONTENT_CERTIFICATE: 'Recycled Content Certificate',
  RECYCLABILITY_CERTIFICATE: 'Recyclability Certificate',
  LABORATORY_REPORT: 'Laboratory Report',
  OTHER: 'Other',
};

export const ASSESSMENT_STATUS_META: Record<
  ProductComplianceStatus,
  { label: string; badgeClass: string; colorVar: string }
> = {
  NOT_ASSESSED: {
    label: 'Not Assessed',
    badgeClass:
      'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800/70 dark:text-slate-300 dark:border-slate-700',
    colorVar: 'var(--chart-na)',
  },
  PASS: {
    label: 'PASS',
    badgeClass:
      'bg-[#DCFCE7] text-[#15803D] border-[#BBF7D0] dark:bg-[#14532D] dark:text-[#4ADE80] dark:border-[#166534]',
    colorVar: 'var(--chart-pass)',
  },
  FAIL: {
    label: 'FAIL',
    badgeClass:
      'bg-[#FEE2E2] text-[#DC2626] border-[#FECACA] dark:bg-[#450A0A] dark:text-[#F87171] dark:border-[#7F1D1D]',
    colorVar: 'var(--chart-fail)',
  },
  UNKNOWN: {
    label: 'UNKNOWN',
    badgeClass:
      'bg-[#FEF3C7] text-[#D97706] border-[#FDE68A] dark:bg-[#422006] dark:text-[#FBBF24] dark:border-[#78350F]',
    colorVar: 'var(--chart-unknown)',
  },
  CONFLICT: {
    label: 'CONFLICT',
    badgeClass:
      'bg-[#F3E8FF] text-[#7C3AED] border-[#E9D5FF] dark:bg-[#2E1065] dark:text-[#C4B5FD] dark:border-[#4C1D95]',
    colorVar: 'var(--chart-conflict)',
  },
  NOT_APPLICABLE: {
    label: 'NOT_APPLICABLE',
    badgeClass:
      'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800/70 dark:text-slate-300 dark:border-slate-700',
    colorVar: 'var(--chart-na)',
  },
};

export const EXTRACTION_STATUS_META: Record<
  ExtractionFieldStatus,
  { label: string; badgeClass: string }
> = {
  PENDING_REVIEW: {
    label: 'Pending Review',
    badgeClass:
      'bg-[#FEF3C7] text-[#D97706] border-[#FDE68A] dark:bg-[#422006] dark:text-[#FBBF24] dark:border-[#78350F]',
  },
  VERIFIED: {
    label: 'Verified',
    badgeClass:
      'bg-[#DCFCE7] text-[#15803D] border-[#BBF7D0] dark:bg-[#14532D] dark:text-[#4ADE80] dark:border-[#166534]',
  },
  EDITED: {
    label: 'Edited (Pending Verification)',
    badgeClass:
      'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800',
  },
  REJECTED: {
    label: 'Rejected',
    badgeClass:
      'bg-[#FEE2E2] text-[#DC2626] border-[#FECACA] dark:bg-[#450A0A] dark:text-[#F87171] dark:border-[#7F1D1D]',
  },
  FLAGGED: {
    label: 'Flagged for Review',
    badgeClass:
      'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800',
  },
};

export const VALIDATION_SEVERITY_META: Record<
  ValidationSeverity,
  { label: string; badgeClass: string }
> = {
  ERROR: {
    label: 'Error',
    badgeClass:
      'bg-[#FEE2E2] text-[#DC2626] border-[#FECACA] dark:bg-[#450A0A] dark:text-[#F87171] dark:border-[#7F1D1D]',
  },
  WARNING: {
    label: 'Warning',
    badgeClass:
      'bg-[#FEF3C7] text-[#D97706] border-[#FDE68A] dark:bg-[#422006] dark:text-[#FBBF24] dark:border-[#78350F]',
  },
  INFO: {
    label: 'Information',
    badgeClass:
      'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800',
  },
  PASSED: {
    label: 'Passed',
    badgeClass:
      'bg-[#DCFCE7] text-[#15803D] border-[#BBF7D0] dark:bg-[#14532D] dark:text-[#4ADE80] dark:border-[#166534]',
  },
};

export const FINDING_SEVERITY_META: Record<
  FindingSeverity,
  { label: string; badgeClass: string }
> = {
  CRITICAL: {
    label: 'Critical',
    badgeClass:
      'bg-[#FEE2E2] text-[#DC2626] border-[#FECACA] dark:bg-[#450A0A] dark:text-[#F87171] dark:border-[#7F1D1D]',
  },
  HIGH: {
    label: 'High',
    badgeClass:
      'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-800',
  },
  MEDIUM: {
    label: 'Medium',
    badgeClass:
      'bg-[#FEF3C7] text-[#D97706] border-[#FDE68A] dark:bg-[#422006] dark:text-[#FBBF24] dark:border-[#78350F]',
  },
  LOW: {
    label: 'Low',
    badgeClass:
      'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800/70 dark:text-slate-300 dark:border-slate-700',
  },
};

export const FINDING_TYPE_LABELS: Record<FindingType, string> = {
  COMPLIANCE_GAP: 'Compliance gap',
  MISSING_INFORMATION: 'Missing information',
  CONFLICTING_INFORMATION: 'Conflicting information',
  EXPIRED_DOCUMENT: 'Expired document',
  UNVERIFIED_CLAIM: 'Unverified claim',
  DATA_QUALITY_ISSUE: 'Data-quality issue',
};

export const RECOMMENDATION_STATUS_META: Record<
  RecommendationStatus,
  { label: string; badgeClass: string }
> = {
  OPEN: {
    label: 'Open',
    badgeClass:
      'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800/70 dark:text-slate-300 dark:border-slate-700',
  },
  ACCEPTED: {
    label: 'Accepted',
    badgeClass:
      'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800',
  },
  REJECTED: {
    label: 'Rejected',
    badgeClass:
      'bg-[#FEE2E2] text-[#DC2626] border-[#FECACA] dark:bg-[#450A0A] dark:text-[#F87171] dark:border-[#7F1D1D]',
  },
  COMPLETED: {
    label: 'Completed',
    badgeClass:
      'bg-[#DCFCE7] text-[#15803D] border-[#BBF7D0] dark:bg-[#14532D] dark:text-[#4ADE80] dark:border-[#166534]',
  },
};
