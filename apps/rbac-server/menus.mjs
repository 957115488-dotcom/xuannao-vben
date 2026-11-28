import navigation from '../web-ele/src/router/business-navigation.json' with { type: 'json' };

// Frontend and backend access modes share the same navigation and page mapping.
export function rbacMenus(admin) {
  function filter(routes) {
    return routes
      .filter((route) => admin || !route.meta?.authority?.includes('super'))
      .map((route) => ({
        ...structuredClone(route),
        ...(route.children ? { children: filter(route.children) } : {}),
      }));
  }
  return filter(navigation);
}
