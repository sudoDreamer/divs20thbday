import type { IncomingMessage, ServerResponse } from 'node:http';

export function createAdminApi(options: {
  projectRoot: string;
  preparationRunner?: unknown;
}): {
  handle(request: IncomingMessage, response: ServerResponse): Promise<boolean>;
  close(): Promise<void>;
};
