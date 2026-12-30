import { app } from '@azure/functions';
import { handleSync } from '../core/sync.js';
import { getStore, serve } from '../runtime.js';

// Synchronisation chiffrée : PUT|GET|DELETE /api/sync/{id}.
app.http('sync', {
  methods: ['GET', 'PUT', 'DELETE', 'OPTIONS'],
  authLevel: 'anonymous',
  route: 'sync/{id}',
  handler: (request, context) => serve(request, context, (req) => handleSync(getStore(context), req)),
});
