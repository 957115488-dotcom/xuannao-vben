<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { businessAreas } from './catalog';
import './business.css';

const route = useRoute();
const area = computed(() =>
  businessAreas.find((item) => route.path === `/business/${item.key}/overview`),
);
</script>

<template>
  <main v-if="area" class="business-page">
    <header class="business-hero">
      <div>
        <p class="business-eyebrow">玄脑科技 · 业务协作</p>
        <h1>{{ area.title }}</h1>
        <p>{{ area.subtitle }}</p>
      </div>
      <RouterLink class="business-hero-link" to="/workbench"
        >返回工作台 →</RouterLink
      >
    </header>
    <section class="business-card">
      <h2>业务范围</h2>
      <p>{{ area.responsibility }}</p>
      <ol class="business-flow">
        <li v-for="(step, index) in area.flow" :key="step">
          <span>{{ index + 1 }}</span
          >{{ step }}
        </li>
      </ol>
      <p class="business-note">
        从下方进入具体事项，创建单据、分配人员并按权限办理。每次保存和状态流转都会留下记录。
      </p>
    </section>
    <section aria-labelledby="features-heading">
      <div class="business-section-heading">
        <h2 id="features-heading">业务事项</h2>
        <span>登记、办理与追踪</span>
      </div>
      <div class="business-grid">
        <article
          v-for="feature in area.features"
          :key="feature.title"
          class="business-card"
        >
          <span
            class="business-status"
            :class="{ 'is-planned': !feature.path }"
            >{{ feature.path ? '已开放' : '未开放' }}</span
          >
          <h3>{{ feature.title }}</h3>
          <p>{{ feature.description }}</p>
          <RouterLink
            v-if="feature.path"
            :to="feature.path"
            class="business-action"
            >进入{{ feature.title }} →</RouterLink
          >
          <span v-else class="business-pending">尚未开放</span>
        </article>
      </div>
    </section>
  </main>
</template>
