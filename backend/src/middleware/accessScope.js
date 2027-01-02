import { sendError } from '../utils/httpErrors.js';

// Scope belongs to one membership. It can only narrow company modules and roles.
export const ACCESS_SCOPES = Object.freeze(['all', 'finance', 'real_estate']);

export const requireArea = area => (req, res, next) => {
  if (req.accessScope === 'all' || req.accessScope === area) return next();
  return sendError(res, 403, 'ACCESS_SCOPE_DENIED', 'This area is not available for your current membership.');
};
