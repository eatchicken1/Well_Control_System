/** Preserve an incident's last parameter narrative across normal/recovery frames. */
export function retainIncidentPresentation<T extends { title?: string; description?: string; primaryParameter?: string; activeSignals?: string[] }>(
  previous: T,
  incoming: { advisoryLevel: number; title?: string; description?: string; primaryParameter?: string; activeSignals: string[] },
) {
  const hasEventFacts = incoming.advisoryLevel >= 2 && incoming.activeSignals.length > 0;
  return {
    title: hasEventFacts ? incoming.title || previous.title : previous.title,
    description: hasEventFacts ? incoming.description || previous.description : previous.description,
    primaryParameter: hasEventFacts ? incoming.primaryParameter || previous.primaryParameter : previous.primaryParameter,
    activeSignals: hasEventFacts ? incoming.activeSignals : previous.activeSignals || [],
  };
}
