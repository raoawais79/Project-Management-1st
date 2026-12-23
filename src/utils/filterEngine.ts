import type {
  CellValue,
  DynamicFilterField,
  FieldDef,
  FilterFieldKind,
  FilterGroup,
  FilterOperator,
  FilterRule,
} from '../types/workspace.ts';

export const FILTER_OPERATOR_LABELS: Record<FilterOperator, string> = {
  equals: 'equals',
  not_equals: 'does not equal',
  contains: 'contains',
  not_contains: 'does not contain',
  gt: 'greater than',
  lt: 'less than',
  between: 'between',
  is_empty: 'is empty',
  is_not_empty: 'is not empty',
};

export function createFilterGroup(conjunction: 'and' | 'or' = 'and'): FilterGroup {
  return {
    id: `grp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    conjunction,
    rules: [],
    groups: [],
  };
}

export function createFilterRule(fieldId: string, operator: FilterOperator = 'contains'): FilterRule {
  return {
    id: `flt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    fieldId,
    operator,
    value: '',
    valueTo: '',
  };
}

export function countFilterConditions(group?: FilterGroup | null): number {
  if (!group) return 0;
  const rules = Array.isArray(group.rules) ? group.rules : [];
  const groups = Array.isArray(group.groups) ? group.groups : [];
  return (
    rules.length +
    groups.reduce((acc, sub) => acc + countFilterConditions(sub), 0)
  );
}

export function isGroupEmpty(group?: FilterGroup | null): boolean {
  return countFilterConditions(group) === 0;
}

export function fieldDefToKind(field: FieldDef): FilterFieldKind {
  switch (field.type) {
    case 'number':
    case 'rating':
      return 'number';
    case 'currency':
      return 'currency';
    case 'date':
      return 'date';
    case 'checkbox':
      return 'boolean';
    case 'singleSelect':
      return 'select';
    case 'multiSelect':
      return 'multiSelect';
    default:
      return 'text';
  }
}

export function fieldDefsToDynamicFields(fields: FieldDef[]): DynamicFilterField[] {
  return fields.map((f) => ({
    id: f.id,
    label: f.name,
    kind: fieldDefToKind(f),
    options: f.options?.map((o) => o.label),
  }));
}

/**
 * Automatically infer filterable fields and kinds from any array of plain row objects.
 */
export function inferDynamicFilterFields(
  rows: Array<Record<string, unknown>>,
  explicitLabels?: Record<string, string>
): DynamicFilterField[] {
  if (rows.length === 0) {
    return Object.entries(explicitLabels || {}).map(([id, label]) => ({
      id,
      label,
      kind: 'text',
    }));
  }

  const keys = explicitLabels
    ? Object.keys(explicitLabels)
    : Array.from(new Set(rows.flatMap((r) => Object.keys(r)).filter((k) => k !== 'id')));

  return keys.map((key) => {
    const samples = rows
      .map((r) => r[key])
      .filter((v) => v !== null && v !== undefined && v !== '');
    let kind: FilterFieldKind = 'text';
    const distinct = new Set<string>();

    if (samples.length > 0) {
      const allBool = samples.every((v) => typeof v === 'boolean');
      const allNum = samples.every((v) => typeof v === 'number' && Number.isFinite(v));
      const allDate = samples.every(
        (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v.trim())
      );

      if (allBool) {
        kind = 'boolean';
      } else if (allNum) {
        kind = /budget|cost|amount|price|revenue|expense|actual|planned/i.test(key)
          ? 'currency'
          : 'number';
      } else if (allDate) {
        kind = 'date';
      } else {
        for (const s of samples) {
          if (typeof s === 'string' && s.trim()) distinct.add(s.trim());
        }
        if (distinct.size >= 2 && distinct.size <= 10 && distinct.size <= samples.length) {
          kind = 'select';
        }
      }
    }

    return {
      id: key,
      label: explicitLabels?.[key] || key.replace(/([A-Z])/g, ' $1').replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()),
      kind,
      ...(kind === 'select' ? { options: Array.from(distinct).sort() } : {}),
    };
  });
}

export function getOperatorsForKind(kind: FilterFieldKind): FilterOperator[] {
  if (kind === 'number' || kind === 'currency' || kind === 'date') {
    return ['equals', 'not_equals', 'gt', 'lt', 'between', 'is_empty', 'is_not_empty'];
  }
  if (kind === 'boolean') {
    return ['equals', 'not_equals', 'is_empty', 'is_not_empty'];
  }
  if (kind === 'select') {
    return ['equals', 'not_equals', 'contains', 'not_contains', 'is_empty', 'is_not_empty'];
  }
  return ['contains', 'not_contains', 'equals', 'not_equals', 'gt', 'lt', 'between', 'is_empty', 'is_not_empty'];
}

function normalizeValueToString(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (Array.isArray(val)) return val.join(', ');
  return String(val);
}

function parseComparableDate(val: unknown): number | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (!/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return null;
  const ts = Date.parse(trimmed.slice(0, 10));
  return Number.isNaN(ts) ? null : ts;
}

export function matchesFilterRule(
  raw: unknown,
  rule: FilterRule,
  fieldKind?: FilterFieldKind
): boolean {
  const str = normalizeValueToString(raw).trim();
  const normVal = str.toLowerCase();
  const target = (rule.value || '').trim();
  const normTarget = target.toLowerCase();
  const targetTo = (rule.valueTo || '').trim();

  if (rule.operator === 'is_empty') {
    return normVal.length === 0;
  }
  if (rule.operator === 'is_not_empty') {
    return normVal.length > 0;
  }

  // If no value is entered yet on value-based rules, treat as pass-through for smooth typing
  if (!target && rule.operator !== 'between') return true;
  if (rule.operator === 'between' && !target && !targetTo) return true;

  const isDateMode =
    fieldKind === 'date' ||
    (parseComparableDate(raw) !== null &&
      (parseComparableDate(target) !== null || parseComparableDate(targetTo) !== null));

  if (isDateMode) {
    const valTs = parseComparableDate(raw);
    const t1 = parseComparableDate(target);
    const t2 = parseComparableDate(targetTo);

    if (valTs === null) return rule.operator === 'not_equals';
    switch (rule.operator) {
      case 'equals':
        return t1 !== null ? valTs === t1 : normVal === normTarget;
      case 'not_equals':
        return t1 !== null ? valTs !== t1 : normVal !== normTarget;
      case 'gt':
        return t1 !== null ? valTs > t1 : false;
      case 'lt':
        return t1 !== null ? valTs < t1 : false;
      case 'between': {
        const afterStart = t1 === null || valTs >= t1;
        const beforeEnd = t2 === null || valTs <= t2;
        return afterStart && beforeEnd;
      }
      case 'contains':
        return normVal.includes(normTarget);
      case 'not_contains':
        return !normVal.includes(normTarget);
      default:
        return true;
    }
  }

  switch (rule.operator) {
    case 'equals':
      return normVal === normTarget;
    case 'not_equals':
      return normVal !== normTarget;
    case 'contains':
      return normVal.includes(normTarget);
    case 'not_contains':
      return !normVal.includes(normTarget);
    case 'gt': {
      const nVal = Number(raw);
      const nTarget = Number(target);
      if (!Number.isFinite(nVal) || !Number.isFinite(nTarget)) return false;
      return nVal > nTarget;
    }
    case 'lt': {
      const nVal = Number(raw);
      const nTarget = Number(target);
      if (!Number.isFinite(nVal) || !Number.isFinite(nTarget)) return false;
      return nVal < nTarget;
    }
    case 'between': {
      const nVal = Number(raw);
      if (!Number.isFinite(nVal)) return false;
      const min = target === '' ? -Infinity : Number(target);
      const max = targetTo === '' ? Infinity : Number(targetTo);
      if (!Number.isFinite(min) && min !== -Infinity) return false;
      if (!Number.isFinite(max) && max !== Infinity) return false;
      return nVal >= min && nVal <= max;
    }
    default:
      return true;
  }
}

export function evaluateFilterGroup(
  group: FilterGroup | undefined | null,
  getValue: (fieldId: string) => CellValue | unknown,
  getFieldKind?: (fieldId: string) => FilterFieldKind | undefined
): boolean {
  if (!group) return true;
  const parts: boolean[] = [];

  const rules = Array.isArray(group.rules) ? group.rules : [];
  const groups = Array.isArray(group.groups) ? group.groups : [];
  for (const rule of rules) {
    parts.push(
      matchesFilterRule(
        getValue(rule.fieldId),
        rule,
        getFieldKind ? getFieldKind(rule.fieldId) : undefined
      )
    );
  }
  for (const subGroup of groups) {
    if (!isGroupEmpty(subGroup)) {
      parts.push(evaluateFilterGroup(subGroup, getValue, getFieldKind));
    }
  }

  if (parts.length === 0) return true;
  return group.conjunction === 'or' ? parts.some(Boolean) : parts.every(Boolean);
}

/**
 * Convert legacy flat rules + conjunction into a FilterGroup seamlessly.
 */
export function normalizeToFilterGroup(
  filterGroup?: FilterGroup,
  legacyRules?: FilterRule[],
  legacyConjunction: 'and' | 'or' = 'and'
): FilterGroup {
  if (filterGroup && !isGroupEmpty(filterGroup)) {
    return filterGroup;
  }
  if (legacyRules && legacyRules.length > 0) {
    return {
      id: 'root_legacy',
      conjunction: legacyConjunction,
      rules: legacyRules,
      groups: [],
    };
  }
  return filterGroup || { id: 'root', conjunction: legacyConjunction, rules: [], groups: [] };
}

export function filterObjectsWithGroup<T extends Record<string, unknown>>(
  rows: T[],
  group: FilterGroup | undefined | null,
  fields: DynamicFilterField[],
  searchQuery?: string
): T[] {
  const fieldKindMap = new Map<string, FilterFieldKind>(fields.map((f) => [f.id, f.kind]));
  const query = (searchQuery || '').trim().toLowerCase();

  return rows.filter((row) => {
    if (query) {
      const hit = fields.some((f) =>
        normalizeValueToString(row[f.id]).toLowerCase().includes(query)
      );
      if (!hit) return false;
    }
    return evaluateFilterGroup(
      group,
      (fieldId) => row[fieldId],
      (fieldId) => fieldKindMap.get(fieldId)
    );
  });
}

export function summarizeFilterGroup(
  group: FilterGroup | undefined | null,
  fieldLabels: Record<string, string>
): string {
  if (!group || isGroupEmpty(group)) return 'No filters applied';
  const parts: string[] = [];
  const rules = Array.isArray(group.rules) ? group.rules : [];
  const groups = Array.isArray(group.groups) ? group.groups : [];
  for (const r of rules) {
    const label = fieldLabels[r.fieldId] || r.fieldId;
    const op = FILTER_OPERATOR_LABELS[r.operator] || r.operator;
    if (r.operator === 'is_empty' || r.operator === 'is_not_empty') {
      parts.push(`${label} ${op}`);
    } else if (r.operator === 'between') {
      parts.push(`${label} between ${r.value || '…'} and ${r.valueTo || '…'}`);
    } else {
      parts.push(`${label} ${op} "${r.value}"`);
    }
  }
  for (const g of groups) {
    if (!isGroupEmpty(g)) {
      parts.push(`(${summarizeFilterGroup(g, fieldLabels)})`);
    }
  }
  return parts.join(` ${group.conjunction.toUpperCase()} `);
}
