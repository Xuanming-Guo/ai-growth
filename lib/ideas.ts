export type Brief = { title: string; hook: string; shots: string[]; sendReason: string; caption: string };

export function makeBriefs(nicheInput: string, audienceInput: string): Brief[] {
  const topic = nicheInput.trim().slice(0, 60) || "your topic";
  const audience = audienceInput.trim().slice(0, 60);
  return [
    {
      title: "The thing I wish I knew",
      hook: `One thing I wish I knew before getting into ${topic}.`,
      shots: ["Show what you wish you knew in the first 2 seconds", "Show what you do differently now", "End with one clear takeaway"],
      sendReason: `Someone could send this to a friend interested in ${topic}${audience ? `, especially ${audience}` : ""}.`,
      caption: `One thing I would change about ${topic}. What would you add?`,
    },
    {
      title: "A or B: the real choice",
      hook: `Quick debate for anyone into ${topic}: A or B?`,
      shots: ["Show option A, with a short label", "Show option B in the same framing", "Give your pick and one concrete reason"],
      sendReason: "A real choice gives viewers a reason to ask a friend what they think.",
      caption: `Settle this with a friend: which would you choose for ${topic}?`,
    },
    {
      title: "One small useful tip",
      hook: `One small tip for anyone into ${topic}.`,
      shots: ["Show the frustrating before moment", "Demonstrate the one repeatable step", "Show the after, and say who it helps"],
      sendReason: `A specific tip is easy to pass to someone interested in ${topic}.`,
      caption: `A small change worth trying. Send this to someone who cares about ${topic}.`,
    },
  ];
}
