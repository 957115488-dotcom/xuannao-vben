import { ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import type { Context } from '#/api/rbac';
import { api } from '#/api/rbac';

export const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));

/** Each page has independent state; mutations refresh its own reference data. */
export function useRbacContext(adminOnly = false) {
  const context = ref<Context>();
  const loading = ref(false);
  const saving = ref(false);
  const failure = ref('');
  async function refresh() {
    loading.value = true;
    failure.value = '';
    try {
      const next = await api.context();
      if (adminOnly && !next.isAdmin) {
        context.value = undefined;
        failure.value = '此页面仅对权限管理员开放。';
        return false;
      }
      context.value = next;
      return true;
    } catch {
      context.value = undefined;
      failure.value = '加载失败，请重试或重新登录。';
      return false;
    } finally {
      loading.value = false;
    }
  }
  async function saveRecord(table: string, record: { id: string }) {
    saving.value = true;
    try {
      await api.save(table, record.id, record);
      ElMessage.success('已保存');
      await refresh();
      return true;
    } catch {
      return false;
    } finally {
      saving.value = false;
    }
  }
  async function remove(table: string, id: string, name: string) {
    try {
      await ElMessageBox.confirm(`确认删除“${name}”？`, '删除确认', {
        type: 'warning',
        confirmButtonText: '删除',
        cancelButtonText: '取消',
      });
      await api.remove(table, id);
      ElMessage.success('已删除');
      await refresh();
      return true;
    } catch {
      return false;
    }
  }
  const roleName = (id: string) =>
    context.value?.roles.find((r) => r.id === id)?.name || id;
  const deptName = (id: string) =>
    context.value?.depts.find((d) => d.id === id)?.name || id;
  const userName = (id: string) =>
    context.value?.users.find((u) => u.id === id)?.realName || id;
  const resourceName = (id: string) =>
    context.value?.resourceOptions.find((r) => r.id === id)?.name || id;
  return {
    context,
    loading,
    saving,
    failure,
    refresh,
    saveRecord,
    remove,
    roleName,
    deptName,
    userName,
    resourceName,
  };
}
