import { expect, test, vi } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import DenseTable from './DenseTable.vue';
import DenseColumn from './DenseColumn.vue';
test('headers provide filters and sorting, custom values sort before pagination, rerenders stay stable and cancel restores order', async () => {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', component: { render: () => null } }],
  });
  await router.push('/');
  const revision = ref(0),
    total = ref(0),
    errors: unknown[] = [];
  const rows = Array.from({ length: 21 }, (_, id) => ({ id }));
  const root = document.createElement('div');
  document.body.append(root);
  const app = createApp({
    render: () =>
      h(
        DenseTable,
        {
          data: rows,
          page: 1,
          pageSize: 10,
          'data-revision': revision.value,
          onFilteredTotal: (v: number) => {
            total.value = v;
          },
        },
        {
          default: () => [
            h(
              DenseColumn,
              { label: '编号', sortValue: (row) => row.id },
              { default: ({ row }: any) => h('span', '记录' + row.id) },
            ),
          ],
        },
      ),
  });
  app.config.errorHandler = (e) => errors.push(e);
  app.use(router);
  try {
    app.mount(root);
    await nextTick();
    await vi.waitFor(() => expect(root.querySelectorAll('.list-column-filter').length).toBe(1));
    await vi.waitFor(() => expect(root.querySelector('th')).not.toBeNull());
    const header = root.querySelector('th.is-sortable')!;
    expect(root.querySelector('th')?.textContent).toContain('序号');
    expect(root.querySelector('tbody tr td')?.textContent?.trim()).toBe('1');
    expect(header.className).toContain('is-sortable');
    header.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await nextTick();
    header.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await nextTick();
    revision.value++;
    await nextTick();
    expect(total.value).toBe(21);
    expect(root.querySelector('tbody tr')?.textContent).toContain('记录20');
    expect(root.textContent).not.toContain('记录0');
    header.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await nextTick();
    expect(root.querySelector('tbody tr')?.textContent).toContain('记录0');
    expect(errors).toEqual([]);
  } finally {
    app.unmount();
    root.remove();
  }
});
