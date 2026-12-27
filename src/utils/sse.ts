/** Minimal, dependency-free Server-Sent Events parser shared by the web and native apps. */
export interface SseEvent {
  event: string;
  data: string;
}

export function createSseParser(onEvent: (e: SseEvent) => void) {
  let buf = '';
  return {
    feed(chunk: string): void {
      buf += chunk.replace(/\r\n?/g, '\n');
      let idx: number;
      while ((idx = buf.indexOf('\n\n')) !== -1) {
        const raw = buf.slice(0, idx);
        buf = buf.slice(idx + 2);
        let event = 'message';
        const data: string[] = [];
        for (const line of raw.split('\n')) {
          if (!line || line.startsWith(':')) continue; // blank or comment (heartbeat)
          const colon = line.indexOf(':');
          const field = colon === -1 ? line : line.slice(0, colon);
          const value = colon === -1 ? '' : line.slice(colon + 1).replace(/^ /, '');
          if (field === 'event') event = value;
          else if (field === 'data') data.push(value);
        }
        if (data.length) onEvent({ event, data: data.join('\n') });
      }
      if (buf.length > 1_000_000) buf = ''; // a malformed stream must not grow memory without bound
    },
  };
}
