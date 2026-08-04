export interface RedditClientOpts {
  clientId: string;
  clientSecret: string;
  userAgent: string;
  fetchImpl?: typeof fetch;
  sleepImpl?: (ms: number) => Promise<void>;
}

const realSleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

export class RedditClient {
  private token: string | null = null;
  private readonly fetchImpl: typeof fetch;
  private readonly sleepImpl: (ms: number) => Promise<void>;

  constructor(private readonly opts: RedditClientOpts) {
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.sleepImpl = opts.sleepImpl ?? realSleep;
  }

  private async ensureToken(): Promise<string> {
    if (this.token) return this.token;
    const res = await this.fetchImpl('https://www.reddit.com/api/v1/access_token', {
      method: 'POST',
      headers: {
        authorization: 'Basic ' + Buffer.from(`${this.opts.clientId}:${this.opts.clientSecret}`).toString('base64'),
        'content-type': 'application/x-www-form-urlencoded',
        'user-agent': this.opts.userAgent,
      },
      body: 'grant_type=client_credentials',
    });
    if (!res.ok) throw new Error(`reddit auth failed: ${res.status}`);
    const body = (await res.json()) as { access_token?: string };
    if (!body.access_token) throw new Error('reddit auth: no access_token');
    this.token = body.access_token;
    return this.token;
  }

  async get(path: string, params: Record<string, string | number> = {}): Promise<any> {
    const url = new URL(`https://oauth.reddit.com${path}`);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
    url.searchParams.set('raw_json', '1');

    let retries = 0;
    let refreshed = false;
    for (;;) {
      const token = await this.ensureToken();
      const res = await this.fetchImpl(url, {
        headers: { authorization: `Bearer ${token}`, 'user-agent': this.opts.userAgent },
      });
      if (res.status === 401 && !refreshed) {
        this.token = null;
        refreshed = true;
        continue;
      }
      if ((res.status === 429 || res.status >= 500) && retries < 3) {
        await this.sleepImpl(1000 * 2 ** retries);
        retries++;
        continue;
      }
      if (!res.ok) throw new Error(`reddit GET ${path} failed: ${res.status}`);
      const remaining = Number(res.headers.get('x-ratelimit-remaining') ?? '100');
      const reset = Number(res.headers.get('x-ratelimit-reset') ?? '0');
      if (remaining < 2 && reset > 0) await this.sleepImpl(reset * 1000);
      return res.json();
    }
  }
}
