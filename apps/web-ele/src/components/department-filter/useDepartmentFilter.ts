import { computed, onMounted, ref, watch, type Ref } from 'vue';
import { oaApi } from '#/api/oa';
import { matchesDepartment, type Department } from './model';
export function useDepartmentFilter(source?: Ref<Department[]>) {
  const loaded = ref<Department[]>([]),
    department = ref(''),
    includeChildren = ref(true);
  const departments = computed(() => source?.value ?? loaded.value);
  onMounted(async () => {
    if (!source) {
      try {
        loaded.value = (await oaApi.context()).depts;
      } catch {
        /* API displays failure; never fabricate a flat tree. */
      }
    }
  });
  watch(departments, (data) => {
    if (department.value && !data.some((d) => d.id === department.value))
      department.value = '';
  });
  return {
    department,
    departments,
    includeChildren,
    matches: (value: unknown) =>
      matchesDepartment(
        departments.value,
        department.value,
        includeChildren.value,
        value,
      ),
  };
}
