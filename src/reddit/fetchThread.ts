import type { RawComment } from '../types.js';
import type { RedditClient } from './client.js';

export interface FetchedThread {
  comments: RawComment[];
  unexpandedMore: number;
  deletedCount: number;
}

const stripPrefix = (id: string) => id.replace(/^t\d_/, '');

export async function fetchThread(client: RedditClient, threadId: string): Promise<FetchedThread> {
  const res = await client.get(`/comments/${threadId}`, { limit: 500, sort: 'top', depth: 10 });

  const comments: RawComment[] = [];
  const moreIds: string[] = [];
  let deletedCount = 0;

  const visit = (node: any, depth: number): void => {
    const d = node?.data;
    if (node?.kind === 'more') {
      moreIds.push(...(d?.children ?? []));
      return;
    }
    if (node?.kind !== 't1' || !d) return;
    if (d.author === '[deleted]' || d.body === '[deleted]' || d.body === '[removed]') {
      deletedCount++;
    } else {
      const parent = stripPrefix(d.parent_id ?? '');
      comments.push({
        id: d.id, threadId, author: d.author, body: d.body,
        score: d.score ?? 0, createdUtc: d.created_utc ?? 0,
        parentId: parent === threadId ? null : parent, depth,
      });
    }
    for (const child of d.replies?.data?.children ?? []) visit(child, depth + 1);
  };

  for (const child of res?.[1]?.data?.children ?? []) visit(child, 0);

  let unexpandedMore = 0;
  if (moreIds.length > 0) {
    const batch = moreIds.slice(0, 100);
    try {
      const more = await client.get('/api/morechildren',
        { link_id: `t3_${threadId}`, children: batch.join(','), api_type: 'json', sort: 'top' });
      for (const thing of more?.json?.data?.things ?? []) visit(thing, 0);
      unexpandedMore = Math.max(0, moreIds.length - batch.length);
    } catch {
      unexpandedMore = moreIds.length;
    }
  }

  comments.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return { comments, unexpandedMore, deletedCount };
}
