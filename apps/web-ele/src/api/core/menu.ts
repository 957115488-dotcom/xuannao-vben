import type { RouteRecordStringComponent } from '@vben/types';

import { requestClient } from '#/api/request';
import { localizeMenuTitles } from '#/locales/business';

/**
 * 获取用户所有菜单
 */
export async function getAllMenusApi() {
  return localizeMenuTitles(await requestClient.get<RouteRecordStringComponent[]>('/menu/all'));
}
