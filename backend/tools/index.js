/**
 * tools/index.js
 * Central registry of tools JARVIS can call. Each tool has a Gemini
 * "function declaration" (schema the model sees) and a real
 * implementation. server/ai never fakes a tool result: if a tool
 * isn't configured or its call fails, the error message is passed
 * back to the model (and ultimately the user) verbatim-ish, instead of
 * inventing an answer.
 */

const { getWeather } = require("./weather");
const { getCurrentTime } = require("./time");
const { runN8nWorkflow } = require("./n8n");

// Schema exposed to Gemini so it can decide when to call a tool.
// https://ai.google.dev/gemini-api/docs/function-calling
const FUNCTION_DECLARATIONS = [
  {
    name: "get_weather",
    description:
      "Get the real, current weather for a named city or place. Always use this for any weather question instead of guessing.",
    parameters: {
      type: "OBJECT",
      properties: {
        location: {
          type: "STRING",
          description: "City and, if known, country/region, e.g. 'Austin, Texas' or 'Lisbon, Portugal'.",
        },
      },
      required: ["location"],
    },
  },
  {
    name: "get_current_time",
    description: "Get the real current date and time, optionally for a specific IANA time zone.",
    parameters: {
      type: "OBJECT",
      properties: {
        timezone: {
          type: "STRING",
          description: "IANA time zone name, e.g. 'America/New_York'. Omit for server local time.",
        },
      },
    },
  },
  {
    name: "run_workflow",
    description:
      "Trigger a configured n8n automation workflow (email, calendar, spreadsheets, GitHub, or other connected tools) via webhook. Only use this if the user is explicitly asking to perform an automation/action, not for general conversation.",
    parameters: {
      type: "OBJECT",
      properties: {
        action: {
          type: "STRING",
          description: "Short identifier for the workflow/action to run, e.g. 'send_email' or 'create_calendar_event'.",
        },
        payload: {
          type: "OBJECT",
          description: "Arbitrary structured data the workflow needs.",
        },
      },
      required: ["action"],
    },
  },
];

const IMPLEMENTATIONS = {
  get_weather: getWeather,
  get_current_time: getCurrentTime,
  run_workflow: ({ action, payload }) => runN8nWorkflow({ action, payload }),
};

/**
 * Executes a tool by name. Never fabricates a result: on failure it
 * returns a structured error object which the model is expected to
 * relay honestly ("that tool isn't configured / failed") rather than
 * a made-up answer.
 */
async function callTool(name, args) {
  const impl = IMPLEMENTATIONS[name];
  if (!impl) {
    return { error: `Unknown tool "${name}".` };
  }
  try {
    const result = await impl(args || {});
    return { result };
  } catch (err) {
    return { error: err.message || String(err) };
  }
}

module.exports = { FUNCTION_DECLARATIONS, callTool };
