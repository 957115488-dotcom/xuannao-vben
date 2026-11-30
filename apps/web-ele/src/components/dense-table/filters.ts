import type { Department } from '#/components/department-filter/model';
import type { TableRow } from './context';

export interface ColumnFilter {
  keys: string[];
  keyword: string;
  values: string[];
  min?: string;
  max?: string;
  selection?: string[];
  includeChildren?: boolean;
  rangeType?: 'number' | 'date';
}
export interface FilterColumn {
  id: string;
  label: string;
  keys: string[];
  kind: 'text' | 'select' | 'department' | 'number' | 'date';
  departments?: Department[];
  labels?: Record<string, string>;
  scale?: number;
  value?: (row: TableRow) => unknown;
}
export const normalizeFilter = (value: unknown) => String(value ?? '').normalize('NFKC').trim().toLowerCase();
export function filterValues(value: unknown): string[] {
  if (value == null || value === '***') return [];
  if (Array.isArray(value)) return value.flatMap(filterValues);
  if (typeof value === 'object') return Object.entries(value).filter(([key]) => !key.startsWith('_')).flatMap(([, value]) => filterValues(value));
  return [String(value)];
}
export function matchesColumnFilter(values: unknown[], filter: ColumnFilter) {
  const keyword = normalizeFilter(filter.keyword);
  const selected = filter.values.map(normalizeFilter);
  const hasRange = filter.min !== undefined || filter.max !== undefined;
  return values.flatMap(filterValues).some(raw => {
    const value = normalizeFilter(raw);
    const textMatches = keyword ? value.includes(keyword) || selected.includes(value) : !selected.length || selected.includes(value);
    if (!textMatches) return false;
    if (!hasRange) return true;
    const candidate = filter.rangeType === 'number' ? Number(raw) : raw.slice(0, 10);
    if (filter.rangeType === 'number' && (!raw.trim() || !Number.isFinite(candidate))) return false;
    if (filter.rangeType === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(String(candidate))) return false;
    return (filter.min === undefined || candidate >= (filter.rangeType === 'number' ? Number(filter.min) : filter.min)) &&
      (filter.max === undefined || candidate <= (filter.rangeType === 'number' ? Number(filter.max) : filter.max));
  });
}
export function filterLocalRows(rows: TableRow[], filters: ColumnFilter[], columns: FilterColumn[]) {
  return rows.filter(row => filters.every(filter => {
    const column = columns.find(column => column.keys.join('|') === filter.keys.join('|'));
    const values = filter.keys.filter(key => !key.startsWith('_')).map(key => row[key]);
    if (column?.value && (!filter.values.length || !filter.keys.some(key => Object.hasOwn(row, key)))) values.push(column.value(row));
    if (column?.labels && filter.keyword) values.push(...values.flatMap(filterValues).map(value => column.labels?.[value]));
    return matchesColumnFilter(values, filter);
  }));
}

export function inferFilterKind(keys: string[], label: string, labels?: Record<string, string>, explicit?: string): FilterColumn['kind'] {
  if (explicit === 'department') return 'department';
  if (['select', 'member', 'members', 'relation', 'relations', 'employee', 'position', 'grade', 'partner', 'account', 'subject', 'bill', 'budget'].includes(explicit || '') || labels && Object.keys(labels).length) return 'select';
  if (explicit === 'text' || explicit === 'textarea' || explicit === 'files') return 'text';
  if (explicit === 'date' || explicit === 'datetime') return 'date';
  if (explicit && ['money', 'signedmoney', 'number', 'quantity', 'hours', 'rate', 'percent'].includes(explicit)) return 'number';
  if (labels && Object.keys(labels).length) return 'select';
  if (/日期|时间|生日/.test(label) || keys.some(key => /(?:Date|At)$/.test(key))) return 'date';
  if (/金额|工时|数量|分数|得分|百分比|进度|天数|预算|余额|单价|库存|年龄|净额|借方|贷方|现金流入|现金流出|现金净流量|已生成应付/.test(label) || keys.some(key => /^(amount|score|age|stock|quantity|budget|progress)$/.test(key))) return 'number';
  return 'text';
}
