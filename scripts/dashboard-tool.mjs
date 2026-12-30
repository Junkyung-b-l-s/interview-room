// The dashboard uses a flat parameter array. The API accepts an object schema.
import { readFileSync } from "node:fs"
const tool = JSON.parse(readFileSync(new URL("../agent/record_answer.json", import.meta.url), "utf8"))
const { properties, required } = tool.parameters
const dashboard = {
  ...tool,
  parameters: Object.entries(properties).map(([id, property]) => ({
    id,
    ...property,
    required: required.includes(id),
    value_type: "llm_prompt",
    dynamic_variable: "",
    constant_value: "",
  })),
  dynamic_variables: { dynamic_variable_placeholders: {} },
  assignments: [],
  interruption_mode: "allow",
  execution_mode: "immediate",
  tool_call_sound: null,
  tool_call_sound_behavior: "auto",
  response_mocks: [],
}
console.log(JSON.stringify(dashboard, null, 2))
