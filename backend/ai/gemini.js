const { FUNCTION_DECLARATIONS, callTool } = require("../tools");

const NVIDIA_API_KEY = process.env.NVIDIA_API_KEY;
const NVIDIA_MODEL =
  process.env.NVIDIA_MODEL || "nvidia/nemotron-3.5-lightning-30b-a3b";

const MAX_HISTORY_MESSAGES = 16;
const MAX_TOOL_ROUNDS = 4;

const SYSTEM_INSTRUCTION = `
You are JARVIS, a professional AI assistant.

Be calm, concise, precise, and helpful.

For weather and current time, use the available tools instead of guessing.

Never invent tool results.
`;

function toMessages(history, message) {
  return [
    {
      role: "system",
      content: SYSTEM_INSTRUCTION,
    },

    ...history.slice(-MAX_HISTORY_MESSAGES).map((m) => ({
      role: m.role === "assistant" ? "assistant" : "user",
      content: m.text,
    })),

    {
      role: "user",
      content: message,
    },
  ];
}

function normalizeSchema(schema) {
  if (!schema || typeof schema !== "object") {
    return {
      type: "object",
      properties: {},
    };
  }

  const result = { ...schema };

  if (typeof result.type === "string") {
    result.type = result.type.toLowerCase();
  }

  if (result.properties && typeof result.properties === "object") {
    result.properties = Object.fromEntries(
      Object.entries(result.properties).map(([key, value]) => [
        key,
        normalizeSchema(value),
      ])
    );
  }

  if (result.items) {
    result.items = normalizeSchema(result.items);
  }

  return result;
}

function toNvidiaTools() {
  return FUNCTION_DECLARATIONS.map((fn) => ({
    type: "function",
    function: {
      name: fn.name,
      description: fn.description || "",
      parameters: normalizeSchema(
        fn.parameters || {
          type: "object",
          properties: {},
        }
      ),
    },
  }));
}

async function callNvidia(messages) {
  if (!NVIDIA_API_KEY) {
    const err = new Error("NVIDIA_API_KEY is not configured.");
    err.code = "NOT_CONFIGURED";
    throw err;
  }

  let res;
  try {
    res = await fetch(
      "https://integrate.api.nvidia.com/v1/chat/completions",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${NVIDIA_API_KEY}`,
        },
        body: JSON.stringify({
          model: NVIDIA_MODEL,
          messages,
          tools: toNvidiaTools(),
          temperature: 0.7,
          max_tokens: 1024,
        }),
      }
    );
  } catch (err) {
    throw new Error(`AI provider is unreachable: ${err.message}`);
  }

  let data = null;
  try {
    data = await res.json();
  } catch (err) {
    if (err instanceof SyntaxError) {
      throw new Error("AI provider returned an invalid response.");
    }
    throw err;
  }

  if (!res.ok) {
    const message =
      data?.error?.message ||
      `NVIDIA request failed (${res.status}).`;

    const err = new Error(message);
    err.status = res.status;
    throw err;
  }

  return data;
}

async function getGeminiReply(message, history = []) {
  const messages = toMessages(history, message);
  const toolsUsed = [];

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const data = await callNvidia(messages);

    const assistantMessage = data?.choices?.[0]?.message;

    if (!assistantMessage) {
      break;
    }

    const toolCalls = assistantMessage.tool_calls || [];

    if (toolCalls.length === 0) {
      const text = assistantMessage.content?.trim();

      if (text) {
        return {
          reply: text,
          toolsUsed,
        };
      }

      break;
    }

    messages.push(assistantMessage);

    for (const toolCall of toolCalls) {
      const name = toolCall.function?.name;
      let args = {};

      try {
        args = JSON.parse(toolCall.function?.arguments || "{}");
      } catch {
        args = {};
      }

      if (!name) {
        continue;
      }

      const toolResponse = await callTool(name, args);

      toolsUsed.push({
        name,
        args,
        ...toolResponse,
      });

      messages.push({
        role: "tool",
        tool_call_id: toolCall.id,
        content: JSON.stringify(toolResponse),
      });
    }
  }

  return {
    reply:
      "I wasn't able to generate a clear response right now. Please try again.",
    toolsUsed,
  };
}

module.exports = {
  getGeminiReply,
};