/** What a page sends to the service worker, and what it gets back. */
export interface ApiCall {
  method: string;
  path: string;
  mode: string;
  body?: string;
}
export interface ApiReply {
  status: number;
  data: unknown;
}
