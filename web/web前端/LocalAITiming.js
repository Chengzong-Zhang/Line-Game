export const LOCAL_AI_TOTAL_MS = 10000;
export const LOCAL_AI_DECISION_MS = 3300;
export const localAiNow = () => globalThis.performance?.now?.() ?? Date.now();
export const createLocalAiBudget = (startedAt = localAiNow()) => ({ startedAt, deadline: startedAt + LOCAL_AI_TOTAL_MS });
export const localAiRemaining = (budget, now = localAiNow()) => Math.max(0, budget.deadline - now);
export const localAiExpired = (budget, now = localAiNow()) => now >= budget.deadline;
export const localAiWatchdogDelay = (budget, decision, now = localAiNow()) => Math.ceil(Math.min(localAiRemaining(budget, now), decision ? LOCAL_AI_DECISION_MS : LOCAL_AI_TOTAL_MS));
