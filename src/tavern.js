import { parseModelAlias } from "./model-alias.js";
import { sanitizeChatBody, convertAssistantPrefillToUserContinuation, hasAssistantPrefill, rejectsAssistantPrefill } from "./params.js";
import { applyCacheBreaksAnthropic, stripCacheBreakFromMessages } from "./cache-break.js";

export function normalizeTavernChatRequest(body, { provider = "openai", isReasoning = false, applyAnthropicCache = false } = {}) {
  const alias = parseModelAlias(body?.model || "");
  const model = alias.baseModel || body?.model;
  const initial = { ...(body || {}), model };
  const sanitized = sanitizeChatBody(initial, provider, { model, isReasoning });
  let messages = Array.isArray(sanitized.body.messages) ? sanitized.body.messages : [];
  const prefillConverted = hasAssistantPrefill(messages) && (provider === "gemini" || provider === "anthropic" || rejectsAssistantPrefill(model));
  if (prefillConverted) messages = convertAssistantPrefillToUserContinuation(messages);
  const out = { ...sanitized.body, messages };
  if (provider === "anthropic" && typeof out.system === "string" && out.system.includes("[[CACHE_BREAK]]")) {
    out.system = [{ type: "text", text: out.system }];
  }
  const cacheApplied = provider === "anthropic" && applyAnthropicCache;
  if (cacheApplied) {
    return { body: applyCacheBreaksAnthropic(out), alias, removedFields: sanitized.removedFields, warnings: [...sanitized.warnings, ...(prefillConverted ? ["assistant-prefill-converted"] : [])], cacheApplied: true };
  }
  return { body: { ...out, messages: stripCacheBreakFromMessages(messages) }, alias, removedFields: sanitized.removedFields, warnings: [...sanitized.warnings, ...(prefillConverted ? ["assistant-prefill-converted"] : [])], cacheApplied: false };
}

export const TAVERN_COMPAT_FIELDS = Object.freeze({
  commonSampling: ["temperature", "top_p", "top_k", "min_p", "typical_p", "repetition_penalty", "frequency_penalty", "presence_penalty"],
  dynamicTemperature: ["dynatemp", "dynatemp_range", "dynatemp_exponent"],
  mirostat: ["mirostat", "mirostat_mode", "mirostat_tau", "mirostat_eta"],
  unsupportedForAnthropicGemini: ["logit_bias", "seed", "n", "logprobs", "top_logprobs"],
});
