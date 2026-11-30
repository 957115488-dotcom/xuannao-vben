import { expect, test, vi } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import ListTable from './ListTable';
import DenseColumn from './DenseColumn.vue';

test('a saved narrow width cannot squeeze the last sortable header and its settings', async () => {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/', component: { render: () => null } }] });
  await router.push('/');
  localStorage.setItem('dense-table-widths:v1:/:header-width', JSON.stringify({ status: 48 }));
  const root = document.createElement('div');
  document.body.append(root);
  const app = createApp({ render: () => h(ListTable, { tableKey: 'header-width', data: [{ status: '已完成' }] }, () => [
    h(DenseColumn, { prop: 'status', label: '考核结果与状态', width: 60 }),
  ]) });
  app.use(router);
  try {
    app.mount(root);
    await nextTick();
    await vi.waitFor(() => {
      const header = root.querySelector('th.is-sortable')!;
      expect(header.querySelector('[aria-label="列设置"]')).not.toBeNull();
      expect(header.querySelector('.caret-wrapper')).not.toBeNull();
      const col = root.querySelector('.el-table__header colgroup col:last-child')!;
      expect(Number(col.getAttribute('width'))).toBeGreaterThanOrEqual(160);
    });
  } finally {
    app.unmount();
    root.remove();
    localStorage.removeItem('dense-table-widths:v1:/:header-width');
  }
});

test('saved column widths respect the minimum space reserved for action buttons', async () => {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/', component: { render: () => null } }] });
  await router.push('/');
  const key = 'dense-table-widths:v1:/:action-width';
  localStorage.setItem(key, JSON.stringify({ 操作: 100 }));
  const root = document.createElement('div'); document.body.append(root);
  const app = createApp({ render: () => h(ListTable, { tableKey: 'action-width', data: [{ name: '单据' }] }, () => [
    h(DenseColumn, { prop: 'name', label: '名称' }),
    h(DenseColumn, { label: '操作', width: 320, minWidth: 320 }, { default: () => '查看详情 编辑 提交审核 更多' }),
  ]) });
  app.use(router);
  try {
    app.mount(root); await nextTick();
    await vi.waitFor(() => expect(Number(root.querySelector('.el-table__header colgroup col:last-child')?.getAttribute('width'))).toBeGreaterThanOrEqual(320));
  } finally { app.unmount(); root.remove(); localStorage.removeItem(key); }
});

test.each(['/oa/performance', '/business/office/supplies', '/business/customer/customers', '/finance/expenses', '/rbac/users'])(
  'main list height stays stable with empty and short results on %s',
  async (path) => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path, component: { render: () => null } }],
    });
    await router.push(path);
    const root = document.createElement('div');
    document.body.append(root);
    const data = ref<{ name: string }[]>([]);
    const rect = new DOMRect(0, 200, 800, 500);
    const rects = vi.spyOn(HTMLElement.prototype, 'getClientRects')
      .mockReturnValue([rect] as unknown as DOMRectList);
    const bounds = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockReturnValue(rect);
    vi.stubGlobal('innerHeight', 900);
    const app = createApp({
      render: () => h(ListTable, { data: data.value }, () => [
        h(DenseColumn, { prop: 'name', label: '姓名' }),
      ]),
    });
    app.use(router);
    const fillsPage = true;
    const tableHeight = () => (root.querySelector('.el-table') as HTMLElement).style.height;
    try {
      app.mount(root);
      for (const count of [0, 1, 30, 0]) {
        data.value = Array.from({ length: count }, (_, i) => ({ name: `员工${i}` }));
        await nextTick();
        await vi.waitFor(() => expect(tableHeight()).toBe(fillsPage ? '624px' : ''));
        expect(root.querySelectorAll('tbody tr')).toHaveLength(Math.min(count, 20));
      }
      vi.stubGlobal('innerHeight', 600);
      window.dispatchEvent(new Event('resize'));
      await vi.waitFor(() => expect(tableHeight()).toBe(fillsPage ? '324px' : ''));
      vi.stubGlobal('innerHeight', 350);
      window.dispatchEvent(new Event('resize'));
      await vi.waitFor(() => expect(tableHeight()).toBe(fillsPage ? '240px' : ''));
    } finally {
      app.unmount();
      root.remove();
      rects.mockRestore();
      bounds.mockRestore();
      vi.unstubAllGlobals();
    }
  },
);

test('server-paginated tables number the current page without slicing the response again', async () => {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/', component: { render: () => null } }] });
  await router.push('/');
  const root = document.createElement('div'); document.body.append(root);
  const page = ref(3);
  const app = createApp({ render: () => h(ListTable, { data: [{ name: '当前页第一条' }, { name: '当前页第二条' }], remoteTotal: 100, page: page.value, pageSize: 20, tableKey: 'remote-sequence' }, () => [h(DenseColumn, { prop: 'name', label: '名称' })]) });
  app.use(router);
  try {
    app.mount(root); await nextTick();
    await vi.waitFor(() => expect(root.querySelector('tbody tr td')?.textContent?.trim()).toBe('41'));
    expect(root.querySelectorAll('tbody tr')).toHaveLength(2);
    page.value = 4; await nextTick();
    expect(root.querySelector('tbody tr td')?.textContent?.trim()).toBe('61');
  } finally { app.unmount(); root.remove(); }
});

test.each(['el-dialog', 'el-drawer', 'dashboard-panel'])(
  'embedded %s tables retain content height', async (containerClass) => {
    const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/', component: { render: () => null } }] });
    await router.push('/');
    const root = document.createElement('div');
    document.body.append(root);
    const app = createApp({ render: () => h('div', { class: containerClass }, [
      h(ListTable, { data: [{ name: '历史记录' }], fillViewport: containerClass !== 'dashboard-panel' }, () => [
        h(DenseColumn, { prop: 'name', label: '名称' }),
      ]),
    ]) });
    app.use(router);
    try {
      app.mount(root);
      await nextTick();
      expect((root.querySelector('.el-table') as HTMLElement).style.height).toBe('');
      expect(root.querySelectorAll('tbody tr')).toHaveLength(1);
    } finally { app.unmount(); root.remove(); }
  },
);

test('column settings remain accessible after hiding the last column', async () => {
  localStorage.clear();
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', component: { render: () => null } }],
  });
  await router.push('/');
  const root = document.createElement('div');
  document.body.append(root);
  const app = createApp({
    render: () =>
      h(
        ListTable,
        { data: [{ name: '员工', score: 90 }], tableKey: 'no-actions' },
        () => [
          h(DenseColumn, { prop: 'name', label: '姓名' }),
          h(DenseColumn, { prop: 'score', label: '分数' }),
        ],
      ),
  });
  app.use(router);
  try {
    app.mount(root);
    await nextTick();
    await vi.waitFor(() =>
      expect(root.querySelector('[aria-label="列设置"]')).not.toBeNull(),
    );
    (root.querySelector('[aria-label="列设置"]') as HTMLButtonElement).click();
    await vi.waitFor(() =>
      expect(document.querySelectorAll('.list-column-option').length).toBe(2),
    );
    const option = [...document.querySelectorAll('.list-column-option')].find(
      (e) => e.textContent?.includes('分数'),
    )!;
    (option.querySelector('input') as HTMLInputElement).click();
    await nextTick();
    await vi.waitFor(() => expect(root.querySelectorAll('th').length).toBe(2));
    expect(root.querySelector('[aria-label="列设置"]')).not.toBeNull();
  } finally {
    app.unmount();
    root.remove();
  }
});

test('list headers, preferences and sorting retain columns and pagination', async () => {
  localStorage.clear();
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', component: { render: () => null } }],
  });
  await router.push('/');
  const data = ref<{ id: number; name: string; score: number }[]>([]);
  const errors: unknown[] = [];
  const root = document.createElement('div');
  document.body.append(root);
  const app = createApp({
    render: () =>
      h(ListTable, { data: data.value, tableKey: 'test' }, () => [
        h(DenseColumn, { prop: 'name', label: '姓名' }),
        h(DenseColumn, { prop: 'score', label: '分数' }),
        h(
          DenseColumn,
          { label: '操作' },
          { default: () => [h('span', '查看')], _: 1 },
        ),
      ]),
  });
  app.use(router);
  app.config.errorHandler = (e) => errors.push(e);
  try {
    app.mount(root);
    await nextTick();
    data.value = Array.from({ length: 55 }, (_, i) => ({
      id: i,
      name: `记录${i}`,
      score: i,
    }));
    await nextTick();
    await vi.waitFor(() => expect(root.querySelectorAll('th').length).toBe(4));
    expect(root.querySelector('[aria-label="列设置"]')).not.toBeNull();
    expect(root.querySelectorAll('tbody tr').length).toBe(20);
    (root.querySelector('.btn-next') as HTMLButtonElement).click();
    await nextTick();
    expect(root.querySelector('tbody tr')?.textContent).toContain('记录20');
    expect(root.querySelector('tbody tr td')?.textContent?.trim()).toBe('21');
    expect(root.querySelectorAll('th')[2]?.className).toContain('is-sortable');
    root
      .querySelectorAll('th')[2]!
      .dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await nextTick();
    root
      .querySelectorAll('th')[2]!
      .dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await nextTick();
    expect(root.querySelector('tbody tr')?.textContent).toContain('记录54');
    (root.querySelector('[aria-label="列设置"]') as HTMLButtonElement).click();
    await nextTick();
    await vi.waitFor(() =>
      expect(document.querySelectorAll('.list-column-option').length).toBe(3),
    );
    const option = [...document.querySelectorAll('.list-column-option')].find(
      (e) => e.textContent?.includes('分数'),
    )!;
    (option.querySelector('input') as HTMLInputElement).click();
    await nextTick();
    await vi.waitFor(() => expect(root.querySelectorAll('th').length).toBe(3));
    expect(
      JSON.parse(localStorage.getItem('list-preferences:v1:/:test')!).hidden,
    ).toEqual(['score']);
    data.value = data.value.filter((r) => r.score < 3);
    await nextTick();
    expect(root.querySelectorAll('tbody tr').length).toBe(3);
    expect(errors).toEqual([]);
  } finally {
    app.unmount();
    root.remove();
  }
});
