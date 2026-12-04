// Firestore streaming REST methods can wrap an error in a response array.
// Return only allowlisted classifications, never raw messages, URLs or tokens.
function responseError(body, httpStatus) {
  const error = Array.isArray(body) ? body.find(item => item?.error)?.error : body?.error;
  if (httpStatus < 400 && !error) return null;
  const providerCode = String(error?.status || error?.message || httpStatus).split(' : ')[0];
  const reason = error?.details?.find(detail => detail.reason)?.reason;
  const message = String(error?.message || '');
  const category = /missing or insufficient permissions/i.test(message) ? 'insufficient-permissions' : /app.?check/i.test(message) ? 'app-check' : /database.*(not exist|not found)/i.test(message) ? 'database-not-found' : /disabled|not been used/i.test(message) ? 'service-disabled' : 'unclassified-provider-error';
  return { code: /^[A-Z0-9_/-]{1,80}$/.test(providerCode) ? providerCode : String(httpStatus), reason: /^[A-Z0-9_]{1,80}$/.test(reason || '') ? reason : undefined, category };
}
module.exports = { responseError };
