import { businessRoutes } from '../../business-routes';

export default businessRoutes.filter(
  (route) =>
    !['Oa', 'Workspace', 'Dashboard', 'Analytics', 'LegacyWorkspace'].includes(
      String(route.name),
    ),
);
