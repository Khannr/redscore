export type Stance = 'recommend' | 'anti' | 'neutral';
export type FitClass = 'location' | 'topical' | 'other';
export type Confidence = 'high' | 'medium' | 'low';

export interface Weights {
  version: string;
  halfLifeDays: number;
  stanceWeights: Record<Stance, number>;
  specificityBoost: number;
  subredditFit: Record<FitClass, number>;
  relevanceFloor: number;
  maxThreads: number;
  minRelevantThreads: number;
  minAuthorsForRanking: number;
  confidence: { highAuthors: number; highCoverage: number; mediumAuthors: number };
  contested: { minEach: number; minNegShare: number };
  durableSpanDays: number;
}

export interface ThreadMeta {
  id: string;
  title: string;
  subreddit: string;
  url: string;
  score: number;
  numComments: number;
  createdUtc: number;
  relevance: number;
  fitClass: FitClass;
  unexpandedMore: number;
  deletedCount: number;
}

export interface Manifest {
  query: string;
  slug: string;
  fetchedAt: string; // ISO timestamp; the scoring stage's "now"
  locationSub: string | null;
  threads: ThreadMeta[];
  skipped: { id: string; reason: string }[];
}

export interface RawComment {
  id: string;
  threadId: string;
  author: string;
  body: string;
  score: number;
  createdUtc: number;
  parentId: string | null; // null = top-level
  depth: number;
}

export interface ExtractedEntity {
  name: string;
  canonical: string;
  stance: Stance;
  quote: string;
  detailed: boolean;
  closedFlag: boolean;
}

export interface ExtractionRow {
  commentId: string;
  entities: ExtractedEntity[];
}

export interface ExtractionsFile {
  model: string;
  promptVersion: string;
  rows: ExtractionRow[];
  unextracted: string[]; // comment ids that failed extraction after retry
  totalComments: number;
}

export interface Mention {
  canonical: string;
  stance: Stance;
  quote: string;
  detailed: boolean;
  closedFlag: boolean;
  commentId: string;
  threadId: string;
  author: string;
  upvotes: number;
  createdUtc: number;
}

export interface Evidence {
  quote: string;
  permalink: string;
  upvotes: number;
  stance: Stance;
}

export interface EntityScore {
  canonical: string;
  score: number; // 0–100 normalized
  rawScore: number;
  authors: number;
  threadsPresent: number;
  threadCoverage: number;
  positives: number;
  negatives: number;
  confidence: Confidence;
  contested: boolean;
  durable: boolean;
  evidence: Evidence[];
}

export interface ScoreReport {
  query: string;
  corpusDate: string;
  weightsVersion: string;
  promptVersion: string;
  model: string;
  totalThreads: number;
  insufficientData: boolean;
  extractionCoverage: number; // 0–1
  ranked: EntityScore[];
  lowSignal: { canonical: string; authors: number; rawScore: number }[];
  excludedClosed: { canonical: string; quote: string; permalink: string }[];
  notes: string[];
}
