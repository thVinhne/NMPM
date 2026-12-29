import { impactService } from './impact.service.js';
import { incidentService } from './incident.service.js';
import { reconcileService } from './reconcile.service.js';
import { incidentRoutes } from './routes.js';

export const name = 'incidents';
export const dependsOn = ['accounts', 'notifications'];

export function build(ctx) {
  const impact = impactService(ctx);
  const incidents = incidentService(ctx, impact);
  return { router: incidentRoutes(ctx, incidents), services: { impact: { ...impact, reconcileRoom: reconcileService(ctx) } } };
}
