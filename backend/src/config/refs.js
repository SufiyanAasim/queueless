const { branchPath } = require('./branch');

/**
 * Every place in the database. `here` belongs to the current branch, `org` is
 * shared by all of them. `ref` turns a path into a database reference, so the
 * tests can use this same table on their own store.
 */
function buildRefs(ref) {
  const org = (path) => ref(path);
  const here = (path) => ref(branchPath(path));
  return {
    // One write that changes several parts of the queue together.
    queue: () => here('queue'),
    queueState: () => here('queue/state'),
    tokens: () => here('queue/tokens'),
    token: (id) => here(`queue/tokens/${id}`),
    // Public copy of the active tokens, without names, notes or ids.
    board: () => here('queue/board'),
    tokenField: (id, field) => here(`queue/tokens/${id}/${field}`),
    counter: () => here('queue/counter'),
    branchList: () => org('branchList'),
    branchEntry: (id) => org(`branchList/${id}`),
    admins: () => org('admins'),
    admin: (username) => org(`admins/${username}`),
    staff: () => org('staff'),
    staffMember: (username) => org(`staff/${username}`),
    presence: () => org('presence'),
    presenceMember: (username) => org(`presence/${username}`),
    appConfig: () => here('config'),
    summarySentOn: () => here('config/summarySentOn'),
    dayCount: () => here('dayCount'),
    queues: () => here('queues'),
    queueDef: (id) => here(`queues/${id}`),
    // Messaging — content lives here but is served only via the JWT API (never
    // client-readable). `signals/messages` is a content-free real-time trigger.
    conversations: () => org('conversations'),
    conversationMeta: (id) => org(`conversations/${id}/meta`),
    conversationMessages: (id) => org(`conversations/${id}/messages`),
    conversationMessage: (id, mid) => org(`conversations/${id}/messages/${mid}`),
    conversationReads: (id) => org(`conversations/${id}/reads`),
    conversationRead: (id, username) => org(`conversations/${id}/reads/${username}`),
    messageSignal: () => org('signals/messages'),
    // Notifications — content via JWT API only; `signals/notifications` is the
    // content-free real-time trigger (client-readable).
    notifications: (username) => org(`notifications/${username}`),
    notification: (username, id) => org(`notifications/${username}/${id}`),
    notificationSignal: () => org('signals/notifications'),
    // AI conversation workspace — per-user persistent chats (served via JWT API).
    aiConversations: (u) => org(`aiConversations/${u}`),
    aiConversation: (u, cid) => org(`aiConversations/${u}/${cid}`),
    aiConversationMeta: (u, cid) => org(`aiConversations/${u}/${cid}/meta`),
    aiConversationMessages: (u, cid) => org(`aiConversations/${u}/${cid}/messages`),
    aiConversationMessage: (u, cid, mid) => org(`aiConversations/${u}/${cid}/messages/${mid}`),
    // Secure shares (capability links) + audit log.
    shares: () => org('shares'),
    share: (id) => org(`shares/${id}`),
    auditLogs: () => org('auditLogs'),
    auditLog: (id) => org(`auditLogs/${id}`),
    // Shared files — stored in RTDB (free on the Spark plan; no Cloud Storage /
    // Blaze required). Metadata is indexed separately so listing never pulls blobs.
    uploads: () => org('uploads'),
    upload: (id) => org(`uploads/${id}`),
    uploadIndex: (owner) => org(`uploadIndex/${owner}`),
    uploadIndexEntry: (owner, id) => org(`uploadIndex/${owner}/${id}`),
    feedback: () => here('feedback'),
    feedbackEntry: (tokenId) => here(`feedback/${tokenId}`),
    announcement: () => here('queue/announcement'),
    appointments: () => here('appointments'),
    appointment: (id) => here(`appointments/${id}`),
  };
}

module.exports = { buildRefs };
