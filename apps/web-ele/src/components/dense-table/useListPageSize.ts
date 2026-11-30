import { ref, watch } from 'vue';
import { useRoute } from 'vue-router';
export function useListPageSize() {
  const key = `list-page-size:v1:${useRoute().path}`;
  let saved = 20;
  try {
    const n = Number(localStorage.getItem(key));
    if ([20, 50, 100].includes(n)) saved = n;
  } catch {
    /* optional */
  }
  const size = ref(saved);
  watch(size, (value) => {
    try {
      localStorage.setItem(key, String(value));
    } catch {
      /* optional */
    }
  });
  return size;
}
