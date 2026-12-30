import { app } from '@azure/functions';
import { handleFeedback } from '../core/feedback.js';
import { getStore, serve } from '../runtime.js';

// Suggestions et rapports de plantage : POST /api/feedback.
app.http('feedback', {
  methods: ['POST', 'OPTIONS'],
  authLevel: 'anonymous',
  route: 'feedback',
  handler: (request, context) => serve(request, context, (req) => handleFeedback(getStore(context), req, Date.now(), process.env['GROAD_RATE_SALT'] ?? '')),
});
