export const CACHE_BREAK_MARKER = "[[CACHE_BREAK]]";
export const MAX_ANTHROPIC_BREAKPOINTS = 4;

export function stripCacheBreakFromString(value) {
  const s = String(value || "");
  return s.includes(CACHE_BREAK_MARKER) ? s.split(CACHE_BREAK_MARKER).join("") : s;
}

export function stripCacheBreakFromMessages(messages) {
  if (!Array.isArray(messages)) return messages;
  return messages.map((message) => {
    if (!message || typeof message !== "object") return message;
    if (typeof message.content === "string") return { ...message, content: stripCacheBreakFromString(message.content) };
    if (Array.isArray(message.content)) {
      return {
        ...message,
        content: message.content.map((block) => {
          if (block && typeof block === "object" && typeof block.text === "string") {
            return { ...block, text: stripCacheBreakFromString(block.text) };
          }
          return block;
        }),
      };
    }
    return message;
  });
}

export function applyCacheBreaksAnthropic(body) {
  const out = structuredCloneLike(body || {});
  const used = { count: 0 };
  if (typeof out.system === "string" && out.system.includes(CACHE_BREAK_MARKER)) {
    out.system = splitTextWithBreaks(out.system, undefined, used);
  }
  if (Array.isArray(out.messages)) {
    out.messages = out.messages.map((message) => {
      if (typeof message.content === "string" && message.content.includes(CACHE_BREAK_MARKER)) {
        return { ...message, content: splitTextWithBreaks(message.content, undefined, used) };
      }
      if (Array.isArray(message.content)) {
        const expanded = [];
        for (const block of message.content) {
          if (block?.type === "text" && typeof block.text === "string" && block.text.includes(CACHE_BREAK_MARKER)) {
            const { type, text, ...rest } = block;
            void type;
            expanded.push(...splitTextWithBreaks(text, rest, used));
          } else {
            expanded.push(block);
          }
        }
        return { ...message, content: expanded };
      }
      return message;
    });
  }
  return out;
}

function splitTextWithBreaks(text, baseFields, used) {
  const parts = String(text).split(CACHE_BREAK_MARKER);
  const out = [];
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (!part) continue;
    const block = { ...(baseFields || {}), type: "text", text: part };
    if (i < parts.length - 1 && used.count < MAX_ANTHROPIC_BREAKPOINTS) {
      block.cache_control = { type: "ephemeral" };
      used.count += 1;
    }
    out.push(block);
  }
  return out;
}

function structuredCloneLike(value) {
  return JSON.parse(JSON.stringify(value));
}
