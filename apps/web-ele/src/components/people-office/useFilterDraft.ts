import { reactive, unref, watch, type Ref } from 'vue';

/** Editing a filter never changes the active result set until it is applied. */
export function useFilterDraft<T extends Record<string, Ref<any>>>(sources: T, enabled?: Ref<boolean> | boolean) {
  type Values = { [K in keyof T]: T[K]['value'] };
  const copy = <V>(value: V): V => value === undefined ? value : JSON.parse(JSON.stringify(value));
  const values: Record<string, any> = {};
  const proxy: Record<string, any> = {};
  for (const [key, source] of Object.entries(sources)) {
    values[key] = copy(source.value);
    Object.defineProperty(proxy, key, {
      enumerable: true,
      get: () => unref(enabled) === false ? source.value : values[key],
      set: value => { if (unref(enabled) === false) source.value = value; else values[key] = value; },
    });
  }
  const draft = reactive(proxy) as Values;
  const reset = () => {
    if (unref(enabled) === false) return;
    for (const [key, source] of Object.entries(sources)) draft[key as keyof Values] = copy(source.value);
  };
  for (const [key, source] of Object.entries(sources)) {
    watch(source, value => { if (unref(enabled) !== false) draft[key as keyof Values] = copy(value); }, { deep: true });
  }
  return {
    draft,
    apply: () => {
      if (unref(enabled) === false) return;
      for (const [key, source] of Object.entries(sources)) source.value = copy(draft[key as keyof Values]);
    },
    reset,
  };
}
