<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { ElAlert, ElButton, ElEmpty } from 'element-plus';
import { useAccessStore, useUserStore } from '@vben/stores';
import { businessApi } from '#/api/business';
import { businessAreas, peopleGroups } from './catalog';
import './business.css';

const userStore = useUserStore();
const accessStore=useAccessStore();
type RouteLink={path:string;children?:RouteLink[]};
const flattenRoutes=(routes:RouteLink[]):RouteLink[]=>routes.flatMap(route=>[route,...flattenRoutes(route.children||[])]);
const allowedPaths=computed(()=>new Set(flattenRoutes(accessStore.accessRoutes).map(route=>route.path)));
const canNavigate=(path:string)=>allowedPaths.value.has(path);
const visiblePeople=computed(()=>peopleGroups.filter(group=>canNavigate(group.path)));
const visibleAreas=computed(()=>businessAreas.filter(area=>canNavigate('/business/'+area.key)).map(area=>({...area,features:area.features.filter(feature=>canNavigate(feature.path))})));
const name = computed(() => userStore.userInfo?.realName || '同事');
const isAdmin = computed(() => userStore.userInfo?.roles?.includes('super'));
const work = ref<Awaited<ReturnType<typeof businessApi.workbench>>>();
const workLoading = ref(false);
const workError = ref('');
const workGroups = [
  { key: 'pending' as const, title: '待我处理' },
  { key: 'mine' as const, title: '我负责的进行中事项' },
  { key: 'soon' as const, title: '未来七天到期' },
  { key: 'receivableReady' as const, title: '付款条件已满足，待生成应收' },
  { key: 'overdue' as const, title: '已逾期事项' },
];
async function refreshWork() {
  workLoading.value = true;
  workError.value = '';
  try {
    work.value = await businessApi.workbench();
  } catch {
    work.value = undefined;
    workError.value = '业务待办加载失败，请重试。';
  } finally {
    workLoading.value = false;
  }
}
onMounted(refreshWork);
const shortcuts = [
  {title:'员工服务',description:'个人资料、日常申请与办公服务',path:'/employee-services'},
  {
    title: '考勤打卡',
    description: '签到、签退与考勤记录',
    path: '/oa/attendance',
  },
  {
    title: '申请请假',
    description: '提交申请，查看处理进度',
    path: '/oa/leaves',
  },
  {
    title: '请假审批',
    description: '处理权限范围内的申请',
    path: '/oa/approvals',
  },
  {
    title: '员工自助',
    description: '证明、信息变更与咨询',
    path: '/oa/self-service',
  },
  {
    title: '通知公告',
    description: '查看制度、活动与公告',
    path: '/oa/notice',
  },
];
</script>

<template>
  <main class="business-page">
    <header class="business-hero">
      <div>
        <p class="business-eyebrow">玄脑企业管理系统</p>
        <h1>{{ name }}，欢迎回到工作台</h1>
        <p>从日常事务开始，连接人事、客户、项目与各项业务。</p>
      </div>
      <a class="business-hero-link" href="#work-heading">查看我的待办</a>
    </header>

    <section v-if="work?.shortcuts?.length" aria-labelledby="business-shortcuts-heading">
      <div class="business-section-heading"><h2 id="business-shortcuts-heading">常用业务入口</h2><span>按当前账号权限显示</span></div>
      <div class="business-grid">
        <article v-for="area in visibleAreas.filter(a => work?.shortcuts.some(s => s.area === a.key))" :key="area.key" class="business-card">
          <h3>{{ area.title }}</h3><p>{{ area.flow.join(' · ') }}</p>
          <div class="role-shortcuts"><RouterLink v-for="entry in work.shortcuts.filter(s => s.area === area.key)" :key="entry.path" :to="entry.path">{{ entry.label }}</RouterLink></div>
        </article>
      </div>
    </section>

    <section aria-labelledby="work-heading">
      <div class="business-section-heading">
        <h2 id="work-heading">业务待办</h2>
        <ElButton :loading="workLoading" @click="refreshWork"
          >刷新待办</ElButton
        >
      </div>
      <ElAlert
        v-if="workError"
        :title="workError"
        type="error"
        :closable="false"
      />
      <div class="business-grid">
        <article
          v-for="group in workGroups"
          :key="group.key"
          class="business-card"
        >
          <h3>
            {{ group.title }}
            <span>{{ work ? work.counts[group.key] : '—' }}</span>
          </h3>
          <RouterLink
            v-for="item in work?.[group.key]"
            :key="item.id"
            :to="{ path: item.path, query: { recordId: item.id } }"
            class="work-row"
            ><strong>{{ item.name }}</strong
            ><small>{{ item.module }} · {{ item.status }}</small></RouterLink
          >
          <ElEmpty
            v-if="work && !work[group.key].length"
            :image-size="42"
            description="暂无事项"
          />
          <p v-if="!work && !workError">正在加载…</p>
        </article>
      </div>
    </section>
    <section aria-labelledby="daily-heading">
      <div class="business-section-heading">
        <h2 id="daily-heading">日常工作</h2>
        <span>操作与数据以账号权限为准</span>
      </div>
      <div class="business-shortcuts">
        <RouterLink
          v-for="(item, index) in shortcuts.filter(item=>canNavigate(item.path))"
          :key="item.path"
          :to="item.path"
          class="business-card business-link"
        >
          <span class="business-number">0{{ index + 1 }}</span>
          <h3>{{ item.title }} <span aria-hidden="true">↗</span></h3>
          <p>{{ item.description }}</p>
        </RouterLink>
      </div>
    </section>

    <section v-if="visiblePeople.length" aria-labelledby="people-heading">
      <div class="business-section-heading">
        <h2 id="people-heading">人事管理</h2>
        <span>现有 OA 功能集中办理</span>
      </div>
      <div class="business-grid business-people-grid">
        <RouterLink
          v-for="group in visiblePeople"
          :key="group.path"
          :to="group.path"
          class="business-card business-link"
        >
          <h3>{{ group.title }} <span aria-hidden="true">→</span></h3>
          <p>{{ group.description }}</p>
        </RouterLink>
      </div>
    </section>

    <section aria-labelledby="areas-heading">
      <div class="business-section-heading">
        <h2 id="areas-heading">业务协作</h2>
        <span>按工作内容组织入口</span>
      </div>
      <div class="business-grid">
        <RouterLink
          v-for="area in visibleAreas"
          :key="area.key"
          :to="`/business/${area.key}`"
          class="business-card business-link"
        >
          <span
            class="business-status"
            :class="{
              'is-planned': !area.features.some((feature) => feature.path),
            }"
            >{{
              area.features.some((feature) => feature.path)
                ? '业务办理'
                : '业务办理'
            }}</span
          >
          <h3>{{ area.title }} <span aria-hidden="true">→</span></h3>
          <p>{{ area.subtitle }}</p>
          <div class="business-tags">
            <span v-for="feature in area.features" :key="feature.title">{{
              feature.title
            }}</span>
          </div>
        </RouterLink>
      </div>
    </section>
    <footer class="business-footer">
      <RouterLink v-if="canNavigate('/rbac/resources')" to="/rbac/resources">全部数据资源 →</RouterLink>
      <RouterLink v-if="isAdmin" to="/system">系统管理 →</RouterLink>
    </footer>
  </main>
</template>
<style scoped>.role-shortcuts{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px}.role-shortcuts a{padding:7px 10px;background:var(--el-color-primary-light-9);color:var(--el-color-primary);border-radius:5px;font-size:14px}</style>
