import type { InjectionKey } from 'vue';
export type TableRow = Record<string, any>;
export interface ColumnDefinition {
  id: string;
  keys: string[];
  labels?: Record<string, string>;
  value?: (row: TableRow) => unknown;
  label?: string;
  filterable?: boolean;
  filterKeys?: string[];
  filterKind?: string;
  filterDepartments?: import('#/components/department-filter/model').Department[];
  filterScale?: number;
  filterLabels?: Record<string, string>;
  filterOptions?: (string | {value:string;label:string})[];
}
export interface ColumnSort {
  keys: string[];
  labels?: Record<string, string>;
  order: 'asc' | 'desc';
}
export interface DenseTableContext {
  widths: Record<string, number>;
  register: (column: () => ColumnDefinition) => number;
  unregister: (id: string) => void;
  filtersEnabled?: () => boolean;
  openFilter?: (id: string) => void;
}
export const denseTableKey: InjectionKey<DenseTableContext> =
  Symbol('dense-table');
const collator = new Intl.Collator('zh-CN', {
  numeric: true,
  sensitivity: 'base',
});
export function compareSortValues(
  a: unknown,
  b: unknown,
  direction: number,
): number {
  const empty = (v: unknown) =>
    v === null || v === undefined || v === '' || v === '—';
  if (empty(a) || empty(b))
    return empty(a) === empty(b) ? 0 : empty(a) ? 1 : -1;
  const number = (v: unknown) =>
    typeof v === 'number' ||
    typeof v === 'boolean' ||
    /^-?\d+(\.\d+)?$/.test(String(v))
      ? Number(v)
      : NaN;
  const na = number(a),
    nb = number(b);
  if (Number.isFinite(na) && Number.isFinite(nb)) return (na - nb) * direction;
  const date = (v: unknown) =>
    typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v)
      ? Date.parse(v)
      : NaN;
  const da = date(a),
    db = date(b);
  if (Number.isFinite(da) && Number.isFinite(db)) return (da - db) * direction;
  return collator.compare(String(a), String(b)) * direction;
}
export function sortTableRows(
  rows: TableRow[],
  column: ColumnDefinition | undefined,
  order: ColumnSort['order'] | null,
): TableRow[] {
  if (!column || !order) return rows;
  const value = (row: TableRow) =>
    (column.value
      ? [column.value(row)]
      : column.keys.filter((k) => k !== '_access').map((k) => row[k])
    ).map((v) =>
      column.labels && Object.hasOwn(column.labels, String(v))
        ? column.labels[String(v)]
        : v,
    );
  return [...rows].sort((a, b) => {
    const av = value(a),
      bv = value(b);
    for (let i = 0; i < av.length; i++) {
      const result = compareSortValues(av[i], bv[i], order === 'asc' ? 1 : -1);
      if (result) return result;
    }
    return 0;
  });
}
