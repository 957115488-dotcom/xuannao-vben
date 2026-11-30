import { afterEach, expect, test, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import PeopleOfficeDialog from './PeopleOfficeDialog';
import PeopleOfficeDrawer from './PeopleOfficeDrawer';

const cleanup: Array<() => void> = [];
afterEach(() => { cleanup.splice(0).forEach((fn) => fn()); });

test.each([
  { component: PeopleOfficeDialog, selector: '.el-overlay-dialog', readOnly: false },
  { component: PeopleOfficeDialog, selector: '.el-overlay-dialog', readOnly: true },
  { component: PeopleOfficeDrawer, selector: '.el-overlay', readOnly: false },
  { component: PeopleOfficeDrawer, selector: '.el-overlay', readOnly: true },
])('overlay $selector dismissal follows readOnly=$readOnly', async ({ component, selector, readOnly }) => {
  const root = document.createElement('div');
  document.body.append(root);
  const update = vi.fn();
  const app = createApp({ render: () => h(component, {
    modelValue: true, readOnly, title: '查看记录',
    'onUpdate:modelValue': update,
  }, () => '内容') });
  cleanup.push(() => { app.unmount(); root.remove(); });
  app.mount(root);
  await nextTick();
  await nextTick();
  const mask = document.querySelector(selector);
  expect(mask).not.toBeNull();
  for (const type of ['mousedown', 'mouseup', 'click']) {
    mask!.dispatchEvent(new MouseEvent(type, { bubbles: true }));
  }
  if (readOnly) await vi.waitFor(() => expect(update).toHaveBeenCalledWith(false));
  else { await nextTick(); expect(update).not.toHaveBeenCalled(); }
});
