const SPACE_SUFFIX_RE = /^(.+?)\s+(none|low|medium|high|xhigh)$/;
const PARENS_SUFFIX_RE = /^(.+?)\s*[(（](none|low|medium|high|xhigh)[)）]$/;
const DASH_SUFFIX_RE = /^(.+?)-(none|low|medium|high|xhigh)$/;

export function parseModelEffortSuffix(modelRaw) {
  const trimmed = String(modelRaw || "").trim();
  for (const re of [SPACE_SUFFIX_RE, PARENS_SUFFIX_RE]) {
    const match = re.exec(trimmed);
    if (match) return { cleanModel: match[1].trim(), suffixEffort: match[2], rawSuffix: match[2] };
  }
  const dashMatch = DASH_SUFFIX_RE.exec(trimmed);
  if (dashMatch && getModelBucket(dashMatch[1].trim()) !== "unknown") {
    return { cleanModel: dashMatch[1].trim(), suffixEffort: dashMatch[2], rawSuffix: dashMatch[2] };
  }
  return { cleanModel: trimmed, suffixEffort: null, rawSuffix: null };
}

export function getModelBucket(modelRaw) {
  const m = String(modelRaw || "").toLowerCase().trim().replace(/-(max)?thinking$/i, "");
  if (/^anthropic-claude-/.test(m) || /^claude-/.test(m)) return "D";
  if (/^xai-grok/.test(m) || /^grok[-./]?/.test(m)) return "E";
  if (/codex/.test(m)) return "C";
  if (/^(openai-)?o[134](?:-|$)/.test(m) || /^(openai-)?o1-preview$/.test(m)) return "C";
  if (/^(openai-)?gpt-5(-mini|-nano|-chat-latest)?$/.test(m)) return "C";
  if (/^(openai-)?gpt-5-4(-mini|-nano|-pro)?$/.test(m)) return "B";
  if (/^(openai-)?gpt-5-[12](-mini|-nano|-pro)?$/.test(m)) return "B";
  if (/^(openai-)?gpt-5[.-]5(?:-2026-04-23)?(?:-pro)?$/.test(m)) return "B";
  if (/^google-gemini-3/.test(m) || /^gemini-3[-.]/.test(m)) return "B";
  if (/^(openai-)?gpt-(3\.5|4|4o|4\.1|4-turbo)/.test(m)) return "A";
  if (/^google-gemini-[12]/.test(m) || /^gemini-[12][-.]/.test(m)) return "A";
  return "unknown";
}

export function budgetTokensToEffort(budget) {
  const n = Number(budget || 0);
  if (n <= 0) return "medium";
  if (n <= 2000) return "low";
  if (n < 8000) return "medium";
  if (n >= 16000) return "xhigh";
  return "high";
}

export function normalizeOpenAiEffortForModel(model, effort, mode = "chat") {
  const normalized = String(model || "").toLowerCase().trim().replace(/^openai-/, "").replace(/^(gpt-5)-(\d)(?=$|-)/, "$1.$2");
  if (/^gpt-5(\.0)?(-mini|-nano)?$/.test(normalized)) return effort === "xhigh" ? "high" : (effort === "none" ? null : effort);
  if (/^gpt-5\.1(-mini|-nano)?$/.test(normalized)) return effort === "xhigh" ? "high" : effort;
  if (/^gpt-5\.[245](-mini|-nano)?(?:-2026-04-23)?$/.test(normalized)) return effort;
  if (/^gpt-5\.[245]-pro$/.test(normalized)) return effort === "none" ? null : effort;
  if (/^o[134](?:-mini)?$/.test(normalized) || normalized === "o1-preview") return effort === "none" ? null : (effort === "xhigh" && mode === "responses" ? "high" : effort);
  return effort;
}

export function supportsAdaptiveThinking(model) {
  const m = String(model || "").toLowerCase();
  return /claude[-_]?opus[-_]?4[-.]?7|claude[-_]?4[-.]?7[-_]?opus|claude[-_]?opus[-_]?4[-.]?6|claude[-_]?4[-.]?6[-_]?opus|claude[-_]?sonnet[-_]?4[-.]?6|claude[-_]?4[-.]?6[-_]?sonnet|mythos/.test(m);
}

export function normalizeAnthropicThinkingForModel(model, thinking) {
  if (!thinking || typeof thinking !== "object") return thinking;
  if (thinking.type === "adaptive" && !supportsAdaptiveThinking(model)) {
    return { thinking: { type: "enabled", budget_tokens: Number(thinking.budget_tokens || 8192) }, dropped: ["thinking.type:adaptive_to_enabled"] };
  }
  return { thinking, dropped: [] };
}

export function buildAnthropicThinking(model, effort, budgetTokens) {
  if (!effort || effort === "none") return undefined;
  if (supportsAdaptiveThinking(model) && /opus[-_]?4[-.]?7|4[-.]?7[-_]?opus/.test(String(model || "").toLowerCase())) {
    return { type: "adaptive", display: "summarized" };
  }
  const budget = budgetTokens ?? (effort === "low" ? 2000 : effort === "medium" ? 4000 : effort === "high" ? 8192 : 16384);
  return { type: "enabled", budget_tokens: budget };
}

export function serializeReasoningEffort(mode, shape = "chat") {
  if (!mode) return {};
  if (shape === "responses") return { reasoning: { effort: mode } };
  return { reasoning_effort: mode };
}

export function normalizeReasoningParams(body, { bucket = "unknown", mode = "chat" } = {}) {
  const out = { ...(body || {}) };
  const droppedParams = [];
  const parsed = parseModelEffortSuffix(out.model);
  out.model = parsed.cleanModel;
  const client = readClientReasoning(out);
  let appliedEffort = null;
  let effortSource = null;
  let reasoningShape = null;
  if (client?.source === "reasoning_effort") {
    appliedEffort = client.effort;
    effortSource = client.source;
  } else if (parsed.suffixEffort) {
    appliedEffort = parsed.suffixEffort;
    effortSource = "suffix";
  } else if (client) {
    appliedEffort = client.effort;
    effortSource = client.source;
  }
  if ((bucket === "B" || bucket === "C") && appliedEffort) {
    appliedEffort = normalizeOpenAiEffortForModel(out.model, appliedEffort, mode);
    if (!appliedEffort) effortSource = null;
  }
  const writeEffort = (effort) => {
    if (mode === "responses") {
      out.reasoning = { ...(typeof out.reasoning === "object" ? out.reasoning : {}), effort };
      delete out.reasoning_effort;
      reasoningShape = "nested";
    } else {
      out.reasoning_effort = effort;
      delete out.reasoning;
      reasoningShape = "flat";
    }
  };
  const clearEffort = () => {
    delete out.reasoning_effort;
    delete out.reasoning;
  };

  switch (bucket) {
    case "A":
      if (appliedEffort !== null) {
        appliedEffort = null;
        effortSource = null;
        droppedParams.push("reasoning_effort");
      }
      clearEffort();
      delete out.thinking;
      break;
    case "B":
      if (appliedEffort) {
        writeEffort(appliedEffort);
        dropSampling(out, droppedParams);
      } else {
        clearEffort();
      }
      delete out.thinking;
      break;
    case "C":
      if (appliedEffort) writeEffort(appliedEffort);
      else clearEffort();
      dropSampling(out, droppedParams);
      delete out.thinking;
      break;
    case "D": {
      const hadThinkingInput = out.thinking !== undefined;
      const hadReasoningInput = out.reasoning !== undefined;
      const topLevelBudget = readTopLevelThinkingBudget(out);
      const scalarEffort = isEffort(out.reasoning_effort) ? out.reasoning_effort : null;
      if (out.reasoning_effort !== undefined) {
        delete out.reasoning_effort;
        droppedParams.push("reasoning_effort");
      }
      if (out.reasoning !== undefined && !out.thinking) {
        if (isEffort(out.reasoning?.effort)) {
          const thinking = buildAnthropicThinking(out.model, out.reasoning.effort);
          if (thinking) out.thinking = thinking;
        }
        delete out.reasoning;
      }
      if (!hadThinkingInput && !hadReasoningInput && !out.thinking && scalarEffort) {
        const thinking = buildAnthropicThinking(out.model, scalarEffort);
        if (thinking) out.thinking = thinking;
      }
      if (!out.thinking && topLevelBudget) {
        const thinking = buildAnthropicThinking(out.model, budgetTokensToEffort(topLevelBudget.budget), topLevelBudget.budget);
        if (thinking) out.thinking = thinking;
      }
      if (parsed.suffixEffort && !out.thinking) {
        const thinking = buildAnthropicThinking(out.model, parsed.suffixEffort);
        if (thinking) out.thinking = thinking;
      }
      const normalized = normalizeAnthropicThinkingForModel(out.model, out.thinking);
      out.thinking = normalized.thinking;
      droppedParams.push(...normalized.dropped);
      dropTopLevelThinkingBudgetFields(out, droppedParams);
      reasoningShape = out.thinking ? "thinking" : null;
      break;
    }
    case "E":
      if (appliedEffort !== null) {
        appliedEffort = null;
        effortSource = null;
      }
      if (out.reasoning_effort !== undefined) {
        delete out.reasoning_effort;
        droppedParams.push("reasoning_effort");
      }
      delete out.reasoning;
      delete out.thinking;
      break;
    default:
      break;
  }
  if (bucket !== "D") dropTopLevelThinkingBudgetFields(out, droppedParams);
  return { body: out, bucket, appliedEffort, effortSource, droppedParams, reasoningShape };
}

function isEffort(value) {
  return typeof value === "string" && /^(none|low|medium|high|xhigh)$/.test(value);
}

const TOP_LEVEL_THINKING_BUDGET_FIELDS = ["max_thinking", "thinking_budget", "budget_tokens"];

function readTopLevelThinkingBudget(body) {
  for (const field of TOP_LEVEL_THINKING_BUDGET_FIELDS) {
    const raw = body[field];
    if (typeof raw === "number" && Number.isFinite(raw)) return { field, budget: raw };
  }
  return null;
}

function dropTopLevelThinkingBudgetFields(body, dropped) {
  for (const field of TOP_LEVEL_THINKING_BUDGET_FIELDS) {
    if (field in body) {
      delete body[field];
      dropped.push(field);
    }
  }
}

function readClientReasoning(body) {
  if (body.thinking && typeof body.thinking === "object" && (body.thinking.type === "enabled" || body.thinking.type === "adaptive")) {
    return { effort: budgetTokensToEffort(typeof body.thinking.budget_tokens === "number" ? body.thinking.budget_tokens : 0), source: "thinking" };
  }
  if (body.reasoning && typeof body.reasoning === "object" && isEffort(body.reasoning.effort)) {
    return { effort: body.reasoning.effort, source: "reasoning.effort" };
  }
  if (isEffort(body.reasoning_effort)) return { effort: body.reasoning_effort, source: "reasoning_effort" };
  const topLevelBudget = readTopLevelThinkingBudget(body);
  if (topLevelBudget) return { effort: budgetTokensToEffort(topLevelBudget.budget), source: topLevelBudget.field, budgetTokens: topLevelBudget.budget };
  return null;
}

function dropSampling(body, dropped) {
  for (const key of ["temperature", "top_p"]) {
    if (key in body) {
      delete body[key];
      dropped.push(key);
    }
  }
}
