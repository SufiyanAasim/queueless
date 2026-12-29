/**
 * Ticket and share links are private: whoever has the id can open them. Request
 * logs must not collect those ids, nor anything typed into a query string.
 */
const ID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:_[a-z0-9-]+)?|[0-9a-f]{32}/gi;

const redactUrl = (url) => String(url || '').split('?')[0].replace(ID_RE, ':id');

module.exports = { redactUrl };
