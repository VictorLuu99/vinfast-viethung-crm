export interface ParsedCallback {
  action: string;
  args: string[];
}

const SEP = ':';

export function encodeCallback(action: string, args: string[] = []): string {
  return [action, ...args].join(SEP);
}

export function parseCallback(data: string): ParsedCallback | null {
  if (!data) return null;
  const [action, ...args] = data.split(SEP);
  if (!action) return null;
  return { action, args };
}
