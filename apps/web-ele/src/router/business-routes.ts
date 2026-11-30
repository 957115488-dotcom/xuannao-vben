import type { Component } from 'vue';
import type { RouteRecordRaw } from 'vue-router';

import navigation from './business-navigation.json';
import { localizeMenuTitles } from '#/locales/business';

interface NavigationRoute {
  name: string;
  path: string;
  component?: string;
  redirect?: string;
  meta: RouteRecordRaw['meta'];
  children?: NavigationRoute[];
}

const pages = import.meta.glob<Component>('../views/**/*.vue');

function resolveRoutes(routes: NavigationRoute[]): RouteRecordRaw[] {
  return routes.map(({ component, children, ...route }) => {
    const loader = component ? pages[`../views${component}.vue`] : undefined;
    if (component && !loader)
      throw new Error(`Missing business page: ${component}`);
    return {
      ...route,
      ...(loader ? { component: loader } : {}),
      ...(children ? { children: resolveRoutes(children) } : {}),
    } as RouteRecordRaw;
  });
}

export const businessRoutes = resolveRoutes(localizeMenuTitles(navigation));
