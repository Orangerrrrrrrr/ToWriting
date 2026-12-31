import type http from 'node:http';

export interface SseEvent {
  type: 'article_created' | 'article_updated' | 'article_deleted' | 'materials_updated' | 'themes_updated' | 'config_updated';
  articleId?: string;
  themeId?: string;
  source?: string;
  ts: number;
}

class EventHub {
  private clients = new Set<http.ServerResponse>();

  constructor() {
    setInterval(() => {
      for (const res of this.clients) {
        try {
          res.write(': ping\n\n');
        } catch {
          this.clients.delete(res);
        }
      }
    }, 25000).unref();
  }

  subscribe(req: http.IncomingMessage, res: http.ServerResponse): void {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });
    res.write(': connected\n\n');
    this.clients.add(res);
    req.on('close', () => this.clients.delete(res));
  }

  broadcast(event: Omit<SseEvent, 'ts'>): void {
    const payload: SseEvent = { ...event, ts: Date.now() };
    const raw = `event: message\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const res of this.clients) {
      try {
        res.write(raw);
      } catch {
        this.clients.delete(res);
      }
    }
  }
}

export const eventHub = new EventHub();
