const { FUNCTION_DECLARATIONS, callTool } = require("../tools");

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";

const MAX_HISTORY_MESSAGES = 16;
const MAX_TOOL_ROUNDS = 4;

const SYSTEM_INSTRUCTION = `
You are JARVIS, a professional AI assistant.

Be calm, concise, precise, and helpful.

For weather and current time, use the available tools instead of guessing.

Never invent tool results.
`;

function toContents(history) {
  return history
    .slice(-MAX_HISTORY_MESSAGES)
    .map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.text }],
    }));
}

function toGeminiTools() {
  return [
    {
      functionDeclarations: FUNCTION_DECLARATIONS.map((fn) => ({
        name: fn.name,
        description: fn.description || "",
        parameters: fn.parameters || {
          type: "OBJECT",
          properties: {},
        },
      })),
    },
  ];
}

async function callGemini(contents) {
  if (!GEMINI_API_KEY) {
    const err = new Error("GEMINI_API_KEY is not configured.");
    err.code = "NOT_CONFIGURED";
    throw err;
  }

  const url =
    `https://generativelanguage.googleapis.com/v1beta/models/` +
    `${GEMINI_MODEL}:generateContent?key=${GEMINI_API_KEY}`;

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: SYSTEM_INSTRUCTION }],
      },
      contents,
      tools: toGeminiTools(),
      generationConfig: {
        temperature: 0.7,
        maxOutputTokens: 1024,
      },
    }),
  });

  const data = await res.json().catch(() => null);

  if (!res.ok) {
    const message =
      data?.error?.message ||
      `Gemini request failed (${res.status}).`;

    const err = new Error(message);
    err.status = res.status;
    throw err;
  }

  return data;
}

async function getGeminiReply(message, history = []) {
  const contents = [
    ...toContents(history),
    {
      role: "user",
      parts: [{ text: message }],
    },
  ];

  const toolsUsed = [];

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const data = await callGemini(contents);

    const candidate = data?.candidates?.[0];
    const modelContent = candidate?.content;

    if (!modelContent) {
      break;
    }

    const parts = modelContent.parts || [];

    // Check whether Gemini requested a tool
    const functionCalls = parts.filter(
      (part) => part.functionCall
    );

    // Normal AI response
    if (functionCalls.length === 0) {
      const text = parts
        .filter((part) => part.text)
        .map((part) => part.text)
        .join("")
        .trim();

      if (text) {
        return {
          reply: text,
          toolsUsed,
        };
      }

      break;
    }

    // Add Gemini's tool-call response to conversation
    contents.push(modelContent);

    const functionResponses = [];

    for (const part of functionCalls) {
      const functionCall = part.functionCall;

      const name = functionCall.name;
      const args = functionCall.args || {};

      const toolResponse = await callTool(name, args);

      toolsUsed.push({
        name,
        args,
        ...toolResponse,
      });

      functionResponses.push({
        functionResponse: {
          name,
          response: toolResponse,
        },
      });
    }

    // Send tool results back to Gemini
    contents.push({
      role: "user",
      parts: functionResponses,
    });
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