const EFFORT_TOKENS = new Set(["none", "low", "medium", "high", "xhigh", "thinking", "maxthinking", "max", "default"]);

export function normalizeThinkingMode(token) {
  const t = String(token || "").toLowerCase().trim();
  if (t === "thinking") return "default";
  if (t === "maxthinking") return "max";
  if (EFFORT_TOKENS.has(t)) return t;
  return null;
}

export function parseModelAlias(rawId) {
  const raw = String(rawId || "").trim();
  let s = raw;

  const colon = s.match(/^(.*?):([a-zA-Z]+)$/);
  if (colon) {
    const mode = normalizeThinkingMode(colon[2]);
    if (mode) return { baseModel: colon[1].trim(), thinkingMode: mode, rawAlias: raw };
  }

  const paren = s.match(/^(.*?)\s*[（(]([a-zA-Z]+)[)）]\s*$/);
  if (paren) {
    const mode = normalizeThinkingMode(paren[2]);
    if (mode) return { baseModel: paren[1].trim(), thinkingMode: mode, rawAlias: raw };
  }

  const space = s.match(/^(.*?)[\s\u3000]+([a-zA-Z]+)$/);
  if (space) {
    const mode = normalizeThinkingMode(space[2]);
    if (mode) return { baseModel: space[1].trim(), thinkingMode: mode, rawAlias: raw };
  }

  const dash = s.match(/^(.+)-([a-zA-Z]+)$/);
  if (dash && EFFORT_TOKENS.has(dash[2].toLowerCase())) {
    const mode = normalizeThinkingMode(dash[2]);
    if (mode) return { baseModel: dash[1].trim(), thinkingMode: mode, rawAlias: raw };
  }

  return { baseModel: raw, thinkingMode: "auto", rawAlias: raw };
}

export function thinkingToOpenAIEffort(mode) {
  switch (mode) {
    case "none": return "none";
    case "low": return "low";
    case "medium":
    case "default": return "medium";
    case "high": return "high";
    case "xhigh":
    case "max": return "xhigh";
    default: return null;
  }
}

export function thinkingToAnthropicEffort(mode) {
  switch (mode) {
    case "low": return "low";
    case "medium":
    case "default": return "low";
    case "high":
    case "xhigh":
    case "max": return "high";
    default: return null;
  }
}

export function thinkingToGeminiBudget(mode, modelId) {
  const model = String(modelId || "");
  const hi = model.startsWith("gemini-3") || model.startsWith("gemini-2.5-pro") || model.includes("flash-image");
  const maxBudget = hi ? 32768 : 24576;
  switch (mode) {
    case "none": return 0;
    case "low": return 1024;
    case "medium":
    case "default": return 4096;
    case "high": return 16384;
    case "xhigh":
    case "max": return maxBudget;
    default: return null;
  }
}
