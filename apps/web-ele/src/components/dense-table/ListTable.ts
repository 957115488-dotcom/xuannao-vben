import { bt, sourceLabel } from '#/locales/business';
import {
  cloneVNode,
  computed,
  createVNode,
  defineComponent,
  Fragment,
  h,
  nextTick,
  onActivated,
  onBeforeUnmount,
  onMounted,
  onUpdated,
  ref,
  watch,
  type PropType,
  type VNode,
} from 'vue';
import { useRoute } from 'vue-router';
import { ElButton, ElCheckbox, ElPagination, ElPopover } from 'element-plus';
import DenseTable from './DenseTable.vue';
import type { ColumnSort, TableRow } from './context';
import './list-table.css';
import ColumnFilters from './ColumnFilters.vue';
import { filterLocalRows, inferFilterKind, type ColumnFilter, type FilterColumn } from './filters';

function flatten(nodes: VNode[]): VNode[] {
  return nodes.flatMap((node) =>
    node.type === Fragment && Array.isArray(node.children)
      ? flatten(node.children as VNode[])
      : [node],
  );
}
const columnId = (node: VNode) =>
  String(
    node.props?.prop || (node.props?.label && sourceLabel(node.props.label)) || node.props?.type || node.key || '',
  );

// Only explicitly adopted list tables use this wrapper. Dialogs and excluded pages keep DenseTable.
export default defineComponent({
  name: 'ListTable',
  inheritAttrs: false,
  props: {
    data: { type: Array as PropType<TableRow[]>, default: () => [] },
    tableKey: { type: String, default: 'list' },
    remoteSort: Boolean,
    remoteTotal: { type: Number, default: undefined },
    page: { type: Number, default: undefined },
    pageSize: { type: Number, default: undefined },
    externalPagination: Boolean,
    // Dashboard panels and embedded history tables opt out of page-filling height.
    fillViewport: { type: Boolean, default: true },
    columnFilters: { type: Array as PropType<ColumnFilter[]>, default: undefined },
    filterable: { type: Boolean, default: true },
  },
  emits: [
    'columnSort',
    'filteredTotal',
    'update:page',
    'update:pageSize',
    'pageChange',
    'sizeChange',
    'columnFilter',
    'filtersApply',
    'filtersReset',
  ],
  setup(props, { attrs, slots, emit, expose }) {
    const route = useRoute();
    const path = route.path;
    const embedded = ref(false);
    const root = ref<HTMLElement>();
    const table = ref<InstanceType<typeof DenseTable>>();
    const filterBar = ref<InstanceType<typeof ColumnFilters>>();
    const localPage = ref(1),
      localSize = ref(20),
      height = ref(520),
      revision = ref(0);
    const hidden = ref<string[]>([]),
      order = ref<string[]>([]);
    const localFilters = ref<ColumnFilter[]>([]);
    const filters = computed(() => props.columnFilters ?? localFilters.value);
    let filteredTotal = props.data.length;
    const key = () => `list-preferences:v1:${path}:${props.tableKey}`;
    function read() {
      hidden.value = [];
      order.value = [];
      localSize.value = 20;
      localPage.value = 1;
      try {
        const saved = JSON.parse(localStorage.getItem(key()) || '{}');
        if (Array.isArray(saved.hidden))
          hidden.value = saved.hidden.filter(
            (v: unknown) => typeof v === 'string',
          );
        if (Array.isArray(saved.order))
          order.value = saved.order.filter(
            (v: unknown) => typeof v === 'string',
          );
        if ([20, 50, 100].includes(saved.size)) localSize.value = saved.size;
      } catch {
        /* Preferences never prevent loading data. */
      }
    }
    function save() {
      try {
        localStorage.setItem(
          key(),
          JSON.stringify({
            hidden: hidden.value,
            order: order.value,
            size: localSize.value,
          }),
        );
      } catch {
        /* optional storage */
      }
    }
    watch(() => props.tableKey, read, { immediate: true });
    const page = () => props.page ?? localPage.value;
    const size = () => props.pageSize ?? localSize.value;
    const total = () => props.remoteTotal ?? (filters.value.length ? filteredTotal : props.data.length);
    function setPage(value: number) {
      localPage.value = value;
      emit('update:page', value);
      emit('pageChange', value);
    }
    function setSize(value: number) {
      localSize.value = value;
      localPage.value = 1;
      save();
      emit('update:pageSize', value);
      emit('update:page', 1);
      emit('sizeChange', value);
    }
    watch(
      () => props.data,
      () => {
        if (props.remoteTotal === undefined && props.page === undefined)
          localPage.value = 1;
      },
    );
    watch(
      () => [total(), size()],
      () => {
        const last = Math.max(1, Math.ceil(total() / size()));
        if (page() > last) setPage(last);
      },
    );
    let frame = 0;
    function measure() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (!root.value?.getClientRects().length) return;
        height.value = Math.max(
          240,
          Math.floor(
            window.innerHeight - (root.value.querySelector('.el-table') || root.value).getBoundingClientRect().top - 76,
          ),
        );
      });
    }
    onMounted(() => {
      embedded.value = !!root.value?.closest('.el-dialog, .el-drawer');
      measure();
      window.addEventListener('resize', measure);
    });
    onActivated(measure);
    onUpdated(measure);
    onBeforeUnmount(() => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', measure);
    });
    expose({
      doLayout: () => table.value?.doLayout(),
      clearSelection: () => table.value?.clearSelection(),
    });

    return () => {
      const nodes = flatten(slots.default?.() || []);
      const columns = nodes.filter((n) => !!n.props?.label);
      const filterColumns: FilterColumn[] = columns.flatMap(node => {
        const p = node.props || {};
        const label = String(p.label);
        const value = p.sortValue || p['sort-value'];
        const keys: string[] = p.filterKeys || p['filter-keys'] || p.sortKeys || p['sort-keys'] || (p.prop ? [p.prop] : value && props.remoteTotal === undefined ? [`computedColumn${columns.indexOf(node)}`] : []);
        if (p.filterable === false || p.filterable === 'false' || sourceLabel(label) === '操作' || !keys.length) return [];
        let labels = p.filterLabels || p['filter-labels'] || p.sortLabels || p['sort-labels'];
        const options = p.filterOptions || p['filter-options'];
        if (Array.isArray(options)) labels = Object.fromEntries(options.map(option => typeof option === 'string' ? [option, option] : [option.value, option.label]));
        return [{ id: columnId(node), keys, label, labels, departments: p.filterDepartments || p['filter-departments'], scale: p.filterScale || p['filter-scale'], kind: inferFilterKind(keys, sourceLabel(label), labels, p.filterDepartments || p['filter-departments'] ? 'department' : p.filterKind || p['filter-kind']), value }];
      });
      const data = props.remoteTotal === undefined ? filterLocalRows(props.data, filters.value, filterColumns) : props.data;
      filteredTotal = data.length;
      const pinned = (n: VNode) =>
        !!n.props?.fixed || n === columns[0] || sourceLabel(n.props?.label || '') === '操作';
      const position = (n: VNode) => {
        const i = order.value.indexOf(columnId(n));
        return i < 0 ? 10000 + columns.indexOf(n) : i;
      };
      const middle = columns
        .filter((n) => !pinned(n))
        .sort((a, b) => position(a) - position(b));
      const arranged = [
        ...columns.filter(
          (n) =>
            pinned(n) &&
            sourceLabel(n.props?.label || '') !== '操作' &&
            n.props?.fixed !== 'right',
        ),
        ...middle,
        ...columns.filter(
          (n) =>
            pinned(n) &&
            (sourceLabel(n.props?.label || '') === '操作' || n.props?.fixed === 'right'),
        ),
      ];
      const settings = () =>
        h(
          ElPopover,
          { trigger: 'click', width: 290, placement: 'bottom-end' },
          {
            reference: () =>
              h(
                'button',
                {
                  type: 'button',
                  class: 'list-column-settings',
                  'aria-label': bt('列设置'),
                  title: bt('列设置'),
                  onClick: (e: Event) => e.stopPropagation(),
                },
                '⚙',
              ),
            default: () =>
              h('div', { class: 'list-column-menu' }, [
                h('div', { class: 'list-column-menu-title' }, [
                  h('strong', bt('显示列与顺序')),
                  h(
                    ElButton,
                    {
                      link: true,
                      type: 'primary',
                      onClick: () => {
                        hidden.value = [];
                        order.value = [];
                        save();
                        try {
                          localStorage.removeItem(
                            `dense-table-widths:v1:${path}:${props.tableKey}`,
                          );
                        } catch {
                          /* optional storage */
                        }
                        revision.value++;
                        nextTick(measure);
                      },
                    },
                    () => bt('恢复默认'),
                  ),
                ]),
                ...arranged.map((n) =>
                  h('div', { class: 'list-column-option', key: columnId(n) }, [
                    h(
                      ElCheckbox,
                      {
                        modelValue:
                          pinned(n) || !hidden.value.includes(columnId(n)),
                        disabled: pinned(n),
                        'onUpdate:modelValue': (checked: unknown) => {
                          hidden.value = checked
                            ? hidden.value.filter((id) => id !== columnId(n))
                            : [...hidden.value, columnId(n)];
                          save();
                        },
                      },
                      () => String(n.props?.label),
                    ),
                    ...(!pinned(n)
                      ? [-1, 1].map((direction) =>
                          h(
                            'button',
                            {
                              type: 'button',
                              'aria-label': `${direction < 0 ? bt('上移') : bt('下移')} ${n.props?.label}`,
                              disabled:
                                middle.indexOf(n) + direction < 0 ||
                                middle.indexOf(n) + direction >= middle.length,
                              onClick: () => {
                                const ids = middle.map(columnId),
                                  i = ids.indexOf(columnId(n));
                                [ids[i], ids[i + direction]] = [
                                  ids[i + direction]!,
                                  ids[i]!,
                                ];
                                order.value = ids;
                                save();
                              },
                            },
                            direction < 0 ? '↑' : '↓',
                          ),
                        )
                      : []),
                  ]),
                ),
              ]),
          },
        );
      const visible = arranged.filter(
        (n) => pinned(n) || !hidden.value.includes(columnId(n)),
      );
      const rendered = visible.map((n) => {
        const filterColumn = props.filterable && filterColumns.find(column => column.id === columnId(n));
        const vnode = cloneVNode(n, {
          key: columnId(n),
          headerExtraWidth: (n === visible.at(-1) ? 28 : 0) + (filterColumn ? 24 : 0),
          fixed:
            n.props?.fixed ||
            (n === columns[0]
              ? 'left'
              : sourceLabel(n.props?.label || '') === '操作'
                ? 'right'
                : undefined),
        });
        if (n === visible.at(-1) || filterColumn)
          return createVNode(vnode.type, vnode.props, {
            ...(n.children as object),
            header: () => [
              h('div', { class: 'list-column-heading' }, [
                String(n.props?.label),
                filterColumn && h('button', {
                  type: 'button',
                  class: ['list-column-filter', { active: filters.value.some(filter => filter.keys.join('|') === filterColumn.keys.join('|')) }],
                  'aria-label': bt('筛选{field}', {field:filterColumn.label}),
                  onClick: (event: Event) => { event.stopPropagation(); void filterBar.value?.focus(filterColumn.id); },
                }, [h('svg', {width:14,height:14,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':1.7,'aria-hidden':true}, [h('path',{d:'M4 4h16l-6 7v7l-4 2v-9z'})])]),
                n === visible.at(-1) && settings(),
              ]),
            ],
          });
        return vnode;
      });
      const special = nodes.filter((n) => !n.props?.label);
      return h('div', { class: 'list-table', ref: root }, [
        props.filterable && h(ColumnFilters, {
          ref: filterBar,
          columns: filterColumns,
          modelValue: filters.value,
          loading: Boolean(attrs.loading),
          'onUpdate:modelValue': (value: ColumnFilter[]) => { localFilters.value = value; emit('columnFilter', value); },
          onApply: () => { localPage.value = 1; emit('update:page', 1); emit('filtersApply'); nextTick(measure); },
          onReset: () => { localPage.value = 1; emit('update:page', 1); emit('filtersReset'); nextTick(measure); },
        }, { prefix: slots['filter-prefix'] || slots.filterPrefix }),
        h(
          DenseTable,
          {
            ...attrs,
            ref: table,
            key: `${props.tableKey}:${revision.value}:${order.value.join('|')}`,
            data,
            filterable: false,
            tableKey: props.tableKey,
            remoteSort: props.remoteSort,
            indexOffset: (page() - 1) * size(),
            page: props.remoteTotal === undefined ? page() : undefined,
            pageSize: props.remoteTotal === undefined ? size() : undefined,
            // Keep the main list and its pager stable when filtering down to a
            // few rows (or none). Detail tables continue to size to their data.
            height: attrs.height ?? (props.fillViewport && !embedded.value ? height.value : undefined),
            maxHeight: height.value,
            onColumnSort: (sort: ColumnSort | null) => {
              if (props.page === undefined) localPage.value = 1;
              emit('columnSort', sort);
            },
            onFilteredTotal: (n: number) => emit('filteredTotal', n),
          },
          { ...slots, default: () => [...special, ...rendered] },
        ),
        !props.externalPagination &&
          h('div', { class: 'list-table-footer' }, [
            slots.footer?.(),
            h(ElPagination, {
              currentPage: page(),
              pageSize: size(),
              total: total(),
              pageSizes: [20, 50, 100],
              layout: 'total, sizes, prev, pager, next',
              'onUpdate:currentPage': setPage,
              'onUpdate:pageSize': setSize,
            }),
          ]),
      ]);
    };
  },
});
