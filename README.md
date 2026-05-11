# tavern-compat

SillyTavern / TavernAI OpenAI-compatible request normalizer.

Strips SillyTavern-specific sampling params, resolves thinking aliases, handles
assistant prefill, cache break markers, and reasoning effort buckets for
Anthropic / OpenAI / Gemini / xAI upstreams.

## Install

Source available at https://github.com/rokyplay/tavern-compat

```bash
npm install rokyplay/tavern-compat
```

## Quick Start

```js
import { normalizeTavernChatRequest } from "tavern-compat";

const out = normalizeTavernChatRequest(
  { model: "claude-opus-4-7", messages: [...], presence_penalty: 1, min_p: 0.1, temperature: 2, top_k: 40, stream_options: {...} },
  { provider: "anthropic", applyAnthropicCache: true }
);

// out.body       → cleaned request body
// out.alias      → parsed model alias info
// out.removedFields → which fields were stripped
// out.warnings   → human-readable reason per strip
// out.cacheApplied → whether CACHE_BREAK markers were converted to cache_control
```

## What It Does

| Concern | Module | What's handled |
|---|---|---|
| ST Sampling Bomb | `params.js` | Strips `min_p`, `repetition_penalty`, `dynatemp`, `mirostat`, `top_k`, `sampler_order`, etc. for non-OpenAI providers |
| OpenAI-Only Params | `params.js` | Removes `presence_penalty`, `frequency_penalty`, `logit_bias`, `seed`, `n`, `logprobs` for Anthropic/Gemini |
| Reasoning/Temperature Conflict | `param-buckets.js` | Drops `temperature`/`top_p`/`top_k` when reasoning effort is active; normalizes effort across model families |
| Thinking Aliases | `model-alias.js` | Parses `:thinking` / `:maxthinking` / `（high）` / dash suffixes from model names; maps to OpenAI/Anthropic/Gemini effort values |
| Anthropic Thinking | `param-buckets.js` | Builds `thinking` blocks (adaptive/enabled + budget_tokens), handles Opus 4.7 adaptive thinking |
| Cache Break | `cache-break.js` | Strips or converts `[[CACHE_BREAK]]` markers into Anthropic `cache_control` ephemeral blocks |
| Assistant Prefill | `params.js` | Converts trailing assistant message prefill into user continuation for models that reject it |
| xAI Grok | `param-buckets.js` | Strips all reasoning shapes for Grok models (bucket E) |
| Gemini budget | `model-alias.js` | Maps effort modes to Gemini `thinkingConfig.thinkingBudget` token values |

## API

### normalizeTavernChatRequest(body, options)

Main entry point. Orchestrates all five sub-modules.

- `body` — OpenAI chat completion request
- `options.provider` — `"openai"` | `"anthropic"` | `"gemini"`
- `options.isReasoning` — whether the model is a reasoning model (default false)
- `options.applyAnthropicCache` — apply Anthropic cache_control (default false)

### Per-Module Exports

See the source files under `src/` for the full list. Each file exports independently usable functions:

| File | Description |
|---|---|
| `src/tavern.js` | `normalizeTavernChatRequest`, `TAVERN_COMPAT_FIELDS` |
| `src/params.js` | `sanitizeChatBody`, `isStrictSamplingModel`, `rejectsAssistantPrefill`, `hasAssistantPrefill`, `convertAssistantPrefillToUserContinuation` |
| `src/cache-break.js` | `CACHE_BREAK_MARKER`, `MAX_ANTHROPIC_BREAKPOINTS`, `stripCacheBreakFromString`, `stripCacheBreakFromMessages`, `applyCacheBreaksAnthropic` |
| `src/model-alias.js` | `normalizeThinkingMode`, `parseModelAlias`, `thinkingToOpenAIEffort`, `thinkingToAnthropicEffort`, `thinkingToGeminiBudget` |
| `src/param-buckets.js` | `parseModelEffortSuffix`, `getModelBucket`, `budgetTokensToEffort`, `normalizeOpenAiEffortForModel`, `supportsAdaptiveThinking`, `buildAnthropicThinking`, `serializeReasoningEffort`, `normalizeReasoningParams` |

## License

MIT
