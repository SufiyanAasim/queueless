/**
 * GroundedProvider — the zero-config default.
 *
 * It does NOT call any LLM. Instead it answers deterministically from the
 * retrieved (verified) operational context, so it can never fabricate data and
 * needs no API key. This is the safe default that satisfies the hard
 * "never invent operational data" requirement; LLM providers are opt-in.
 */
const { AIProvider } = require('./base');

function fmtDuration(seconds) {
  const s = Math.round(seconds || 0);
  if (s <= 0) return 'no wait';
  const m = Math.round(s / 60);
  if (m < 1) return 'under 1 min';
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

function longestWait(queues) {
  return [...queues].sort((a, b) => (b.estimatedWaitSeconds || 0) - (a.estimatedWaitSeconds || 0))[0] || null;
}

function findQueueByMention(question, queues) {
  const q = question.toLowerCase();
  return queues.find(x => x.label && q.includes(x.label.toLowerCase()))
    || queues.find(x => x.key && q.includes(String(x.key).toLowerCase()));
}

class GroundedProvider extends AIProvider {
  get name() { return 'grounded'; }

  async answer({ question, context }) {
    const q = (question || '').toLowerCase();
    const queues = context.queues || [];
    const totals = context.totals || {};
    const predictions = context.predictions || {};
    const staff = context.staff || [];

    const noData = queues.length === 0 && (totals.totalIssued || 0) === 0;

    // longest / slowest / busiest queue
    if (/(longest|highest|most|biggest).*(wait|queue|line)|slow(est)?|busiest|which queue/.test(q)) {
      const lw = longestWait(queues);
      if (!lw?.waitingCount) return { text: "No counter has anyone waiting right now." };
      return {
        text: `**${lw.label}** has the longest wait: about **${fmtDuration(lw.estimatedWaitSeconds)}**, with **${lw.waitingCount}** waiting${lw.nowServing != null ? ` and number ${lw.nowServing} being served` : ''}.`,
      };
    }

    // predict / forecast / remaining traffic
    if (/predict|forecast|traffic|remaining|expect|congest/.test(q)) {
      const congestion = predictions.congestion || [];
      if (congestion.length) {
        return { text: congestion.map(c => `${c.message} ${c.recommendation}`).join('\n\n') };
      }
      return { text: 'No rush is expected in the next hour, going by your past visits.' };
    }

    // suggestions / optimisation
    if (/suggest|improve|reduce|optimi|recommend|action/.test(q)) {
      const recs = predictions.recommendations || [];
      if (recs.length) return { text: 'Suggestions from the current queue:\n\n' + recs.map(r => `- ${r.reason}`).join('\n') };
      return { text: 'The queues are balanced. Nothing needs changing right now.' };
    }

    // staff performance
    if (/staff|operator|agent|who.*served|performance/.test(q)) {
      if (!staff.length) return { text: 'No visits have been finished by staff yet.' };
      const top = staff.slice(0, 5).map(s => `- **${s.username}**: ${s.tokensServed} served, ${fmtDuration(s.avgServiceSeconds)} each on average`).join('\n');
      return { text: `Tokens served by each person:\n\n${top}` };
    }

    // "why is queue X slow"
    const mentioned = findQueueByMention(question, queues);
    if (mentioned && /why|slow|long|behind/.test(q)) {
      return {
        text: `**${mentioned.label}** has **${mentioned.waitingCount}** waiting, about ${fmtDuration(mentioned.estimatedWaitSeconds)} in all. ` +
          (mentioned.atCapacity ? 'It is **at capacity**. ' : '') +
          `Each visit takes about ${fmtDuration(mentioned.avgServiceSeconds)}.`,
      };
    }

    // summary / report / how are we doing
    if (/summary|report|overview|how.*(doing|today)|status|snapshot/.test(q) || noData === false) {
      if (noData) return { text: "No tokens have been issued yet, so there is nothing to sum up." };
      const totalWaiting = queues.reduce((s, x) => s + (x.waitingCount || 0), 0);
      const lw = longestWait(queues);
      const lines = [
        `**Since the last reset:** ${totals.totalIssued || 0} tokens issued, ${totals.totalExpired || 0} no-shows, ${totals.totalReferred || 0} referred.`,
        `**Now:** ${totalWaiting} waiting.${totals.avgWaitSeconds ? ` The average wait has been ${fmtDuration(totals.avgWaitSeconds)}.` : ''}`,
        lw?.waitingCount ? `**Busiest:** ${lw.label}, ${lw.waitingCount} waiting.` : null,
        (predictions.recommendations || []).length ? `**Suggested:** ${predictions.recommendations[0].reason}` : null,
      ].filter(Boolean);
      return { text: lines.join('\n\n') };
    }

    // default — say what I can help with (no fabrication)
    return {
      text: "I answer from your live queue data. Try: “Which queue has the longest wait?”, “Is a rush expected?”, “Give me a summary”, “How can we reduce waiting?” or “How is each staff member doing?”",
    };
  }
}

module.exports = { GroundedProvider };
