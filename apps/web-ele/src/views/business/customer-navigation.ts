import { reactive } from 'vue';

// Session-local navigation memory; no customer data is written to browser storage.
export const customerListMemory = new Map<string, Record<string, any>>();
export const customerReturn = reactive({ from: '', target: '', label: '', recordId: '', tab: 'basic', pending: false });

export function consumeCustomerReturn(path: string) {
  if (!customerReturn.pending || customerReturn.from.split('?')[0] !== path) return;
  customerReturn.pending = false;
  return { id: customerReturn.recordId, tab: customerReturn.tab };
}

export function captureListScroll(root?: Element) {
  return Array.from(root?.querySelectorAll('.el-scrollbar__wrap') || []).map(element => ({left: element.scrollLeft, top: element.scrollTop}));
}
export function restoreListScroll(root: Element | undefined, saved: {left: number; top: number}[] = []) {
  root?.querySelectorAll('.el-scrollbar__wrap').forEach((element, index) => {
    if (saved[index]) { element.scrollLeft = saved[index]!.left; element.scrollTop = saved[index]!.top; }
  });
}
