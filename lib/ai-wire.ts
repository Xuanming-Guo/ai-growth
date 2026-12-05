export type AiContent = { type: "input_text"; text: string } | { type: "input_image"; image_url: string; detail: "low" };

export type AiEffort = "low" | "medium" | "high";

/** Reserve extra reasoning for recommendations that shape a creator's next action. */
export function effortForAction(action: string): AiEffort {
  return action.startsWith("creator_strategy") || [
    "prepared_video_script", "next_post_draft", "creator_video_review", "public_tiktok_visual",
    "reel_edit_recipe", "reel_outcome_analysis", "reel_storyboard",
  ].includes(action) ? "medium" : "low";
}

export function jpegImageContent(bytes: Uint8Array): Extract<AiContent, { type: "input_image" }> | null {
  if (bytes.length < 3 || bytes.length > 250_000 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return null;
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 8192) binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  return { type: "input_image", image_url: `data:image/jpeg;base64,${btoa(binary)}`, detail: "low" };
}

// Claude's constrained JSON format does not accept minItems > 1 or maxItems.
// Route handlers still validate exact array lengths before using the result.
function claudeSchema(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(claudeSchema);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).filter(([key]) => key !== "minItems" && key !== "maxItems").map(([key, item]) => [key, claudeSchema(item)]));
}

export function structuredRequest(model: string, schema: Record<string, unknown>, content: AiContent[], instructions: string, maxTokens = 2048, effort: AiEffort = "low") {
  return {
    model,
    max_tokens: maxTokens,
    system: instructions,
    messages: [{ role: "user" as const, content: content.map((item) => {
      if (item.type === "input_text") return { type: "text" as const, text: item.text };
      const match = /^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/.exec(item.image_url);
      if (!match) throw new Error("AI image must be a JPEG data URL.");
      return { type: "image" as const, source: { type: "base64" as const, media_type: "image/jpeg" as const, data: match[1] } };
    }) }],
    output_config: { effort, format: { type: "json_schema" as const, schema: claudeSchema(schema) } },
  };
}

export function parseStructuredResponse(value: unknown): unknown {
  if (!value || typeof value !== "object") throw new Error("AI returned an invalid response.");
  const response = value as { stop_reason?: unknown; content?: Array<{ type?: string; text?: string }> };
  if (response.stop_reason === "refusal") throw new Error("AI refused the request.");
  if (response.stop_reason !== "end_turn") throw new Error("AI did not finish its response.");
  if (!Array.isArray(response.content)) throw new Error("AI returned an empty response.");
  const output = response.content.filter((item) => item.type === "text").map((item) => item.text || "").join("");
  if (!output) throw new Error("AI returned an empty response.");
  try { return JSON.parse(output) as unknown; }
  catch { throw new Error("AI returned invalid JSON."); }
}
