<script setup lang="ts">
import { computed } from 'vue';
import { useUserStore } from '@vben/stores';
import { businessAreas, peopleGroups } from './catalog';
import './business.css';

const userStore = useUserStore();
const name = computed(() => userStore.userInfo?.realName || '同事');
const isAdmin = computed(() => userStore.userInfo?.roles?.includes('super'));
const shortcuts = [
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
        <p class="business-eyebrow">玄脑科技 · 协同办公</p>
        <h1>{{ name }}，欢迎回到工作台</h1>
        <p>从日常事务开始，连接人事、客户、项目与各项业务。</p>
      </div>
      <RouterLink class="business-hero-link" to="/oa/employees"
        >进入员工档案 →</RouterLink
      >
    </header>

    <section aria-labelledby="daily-heading">
      <div class="business-section-heading">
        <h2 id="daily-heading">日常工作</h2>
        <span>操作与数据以账号权限为准</span>
      </div>
      <div class="business-shortcuts">
        <RouterLink
          v-for="(item, index) in shortcuts"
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

    <section aria-labelledby="people-heading">
      <div class="business-section-heading">
        <h2 id="people-heading">人事管理</h2>
        <span>现有 OA 功能集中办理</span>
      </div>
      <div class="business-grid business-people-grid">
        <RouterLink
          v-for="group in peopleGroups"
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
          v-for="area in businessAreas"
          :key="area.key"
          :to="`/business/${area.key}/overview`"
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
      <RouterLink to="/rbac/resources">全部数据资源 →</RouterLink>
      <RouterLink v-if="isAdmin" to="/system">系统管理 →</RouterLink>
    </footer>
  </main>
</template>
