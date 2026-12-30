import { app } from '@azure/functions';
import { handleLive } from '../core/live.js';
import { getStore, serve } from '../runtime.js';

// Suivi en direct : POST /api/live, PUT|DELETE|GET /api/live/{id}, GET /api/live?ids=a,b (sortie de groupe).
app.http('live', {
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  authLevel: 'anonymous',
  route: 'live/{id?}',
  handler: (request, context) => serve(request, context, (req) => handleLive(getStore(context), req)),
});
