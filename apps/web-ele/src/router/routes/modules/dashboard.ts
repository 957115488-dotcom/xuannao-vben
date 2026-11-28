import { businessRoutes } from '../../business-routes';

export default businessRoutes.filter((route) =>
  ['Workspace', 'Dashboard', 'Analytics', 'LegacyWorkspace'].includes(
    String(route.name),
  ),
);
