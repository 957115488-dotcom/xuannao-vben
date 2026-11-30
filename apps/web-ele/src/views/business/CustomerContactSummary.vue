<script setup lang="ts">
import { computed, ref } from 'vue';
import { ElButton } from 'element-plus';
import PeopleOfficeDialog from '#/components/people-office/PeopleOfficeDialog';

const props = defineProps<{ contacts: Record<string, string>[]; customerName?: string }>();
const open = ref(false);
const summary = computed(() => {
  const name = props.contacts[0]?.name || '未填写姓名';
  return props.contacts.length > 1 ? `${name} 等${props.contacts.length}人` : name;
});
const fields = { position: '职务', role: '业务角色', phone: '电话', email: '邮箱' };
</script>

<template>
  <ElButton
    v-if="contacts.length"
    class="contact-summary"
    link
    type="primary"
    :aria-label="`查看${customerName || '客户'}的联系人：${summary}`"
    aria-haspopup="dialog"
    @click.stop="open = true"
  >{{ summary }}</ElButton>
  <span v-else class="contact-empty">未添加</span>
  <PeopleOfficeDialog
    v-if="open"
    v-model="open"
    read-only
    append-to-body
    title="客户联系人"
    width="min(560px, 94vw)"
  >
    <div class="contact-context">{{ customerName }}<span>共 {{ contacts.length }} 人</span></div>
    <div class="contact-list">
      <section v-for="(contact, index) in contacts" :key="index" class="contact-card">
        <h3>{{ contact.name || '未填写姓名' }}</h3>
        <dl>
          <template v-for="(label, field) in fields" :key="field">
            <dt>{{ label }}</dt><dd>{{ contact[field] || '—' }}</dd>
          </template>
        </dl>
      </section>
    </div>
  </PeopleOfficeDialog>
</template>

<style scoped>
.contact-summary { max-width: 100%; vertical-align: middle; }
.contact-summary :deep(span) { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.contact-empty { color: var(--el-text-color-secondary); }
.contact-context { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px; margin-bottom: 14px; color: var(--el-text-color-regular); }
.contact-context span { color: var(--el-text-color-secondary); white-space: nowrap; }
.contact-list { display: grid; gap: 12px; max-height: 60vh; overflow-y: auto; }
.contact-card { padding: 16px; border: 1px solid var(--el-border-color-lighter); border-radius: 8px; }
.contact-card h3 { margin: 0 0 12px; font-size: 15px; font-weight: 600; color: var(--el-text-color-primary); }
.contact-card dl { display: grid; grid-template-columns: 64px minmax(0, 1fr); gap: 8px 12px; margin: 0; }
.contact-card dt { color: var(--el-text-color-secondary); }
.contact-card dd { margin: 0; color: var(--el-text-color-regular); overflow-wrap: anywhere; }
</style>
