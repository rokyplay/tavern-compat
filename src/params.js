const SAMPLING_FIELDS = ["temperature", "top_p", "top_k"];

const OPENAI_ONLY_FIELDS = [
  "presence_penalty",
  "frequency_penalty",
  "logit_bias",
  "seed",
  "n",
  "logprobs",
  "top_logprobs",
];

const REASONING_BANNED_FIELDS = [
  "temperature",
  "top_p",
  "top_k",
  "presence_penalty",
  "frequency_penalty",
];

const NON_OPENAI_SAMPLING_FIELDS = [
  "min_p",
  "tfs",
  "tfs_z",
  "typical_p",
  "epsilon_cutoff",
  "eta_cutoff",
  "repetition_penalty",
  "encoder_repetition_penalty",
  "no_repeat_ngram_size",
  "mirostat",
  "mirostat_mode",
  "mirostat_tau",
  "mirostat_eta",
  "smoothing_factor",
  "smoothing_curve",
  "dynatemp",
  "dynatemp_range",
  "dynatemp_exponent",
  "guidance_scale",
  "negative_prompt",
  "penalty_alpha",
  "skew",
  "rep_pen",
  "rep_pen_range",
  "rep_pen_slope",
  "min_length",
  "max_context_length",
  "sampler_order",
];

export function isStrictSamplingModel(modelId) {
  return /^claude-(opus|sonnet)-4-7(-|$)/.test(String(modelId || ""));
}

export function rejectsAssistantPrefill(modelId) {
  return /^claude-(opus|sonnet)-4-[67](-|$)/.test(String(modelId || ""));
}

export function sanitizeChatBody(body, provider, options = {}) {
  const out = { ...(body || {}) };
  const removedFields = [];
  const warnings = [];
  const remove = (field, reason) => {
    if (field in out) {
      delete out[field];
      removedFields.push(field);
      if (reason) warnings.push(reason);
    }
  };

  if (options.isReasoning) {
    for (const field of REASONING_BANNED_FIELDS) remove(field, "reasoning-model-sampling-stripped");
  }

  if (provider !== "openai") {
    for (const field of OPENAI_ONLY_FIELDS) remove(field, "openai-only-field-stripped");
    for (const field of NON_OPENAI_SAMPLING_FIELDS) remove(field, "non-openai-sampling-stripped");
    remove("top_k", "top-k-stripped");
  }

  if (provider === "gemini" && "tool_choice" in out && (out.tool_choice === "auto" || out.tool_choice === "none")) {
    remove("tool_choice", "gemini-tool-choice-stripped");
  }

  if (typeof out.temperature === "number") {
    const v = Math.max(0, Math.min(1, out.temperature));
    if (v !== out.temperature) warnings.push("temperature-clamped");
    out.temperature = v;
  }
  if (typeof out.top_p === "number") {
    const v = Math.max(0, Math.min(1, out.top_p));
    if (v !== out.top_p) warnings.push("top-p-clamped");
    out.top_p = v;
  }

  if (provider === "anthropic" && "top_p" in out) {
    remove("top_p", "anthropic-top-p-conflict-stripped");
  } else if ("temperature" in out && "top_p" in out) {
    remove("top_p", "temperature-top-p-conflict-stripped");
  }

  if (provider === "anthropic" && out.thinking && typeof out.thinking === "object") {
    remove("temperature", "anthropic-thinking-temperature-stripped");
    remove("top_p", "anthropic-thinking-top-p-stripped");
  }

  if (options.model && isStrictSamplingModel(options.model)) {
    for (const field of SAMPLING_FIELDS) remove(field, "strict-sampling-model-stripped");
  }

  if (provider === "anthropic" && Array.isArray(out.stop) && out.stop.length > 4) {
    out.stop = out.stop.slice(0, 4);
    warnings.push("anthropic-stop-truncated");
  }

  return { body: out, removedFields: [...new Set(removedFields)], warnings: [...new Set(warnings)] };
}

export function hasAssistantPrefill(messages) {
  if (!Array.isArray(messages) || messages.length === 0) return false;
  const last = messages[messages.length - 1];
  return last?.role === "assistant" && typeof last.content === "string" && last.content.length > 0;
}

export function convertAssistantPrefillToUserContinuation(messages) {
  if (!hasAssistantPrefill(messages)) return messages;
  const last = messages[messages.length - 1];
  const cleaned = messages.slice(0, -1);
  for (let i = cleaned.length - 1; i >= 0; i--) {
    if (cleaned[i]?.role === "user" && typeof cleaned[i].content === "string") {
      cleaned[i] = {
        ...cleaned[i],
        content: `${cleaned[i].content}\n\n[Continue this assistant response exactly, without any preamble:] ${last.content}`,
      };
      return cleaned;
    }
  }
  cleaned.push({ role: "user", content: `[Continue exactly without preamble:] ${last.content}` });
  return cleaned;
}
