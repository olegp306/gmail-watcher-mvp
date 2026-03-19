export type ParsedEmail = {
  id: string;
  threadId: string;
  from: string;
  subject: string;
  snippet: string;
  body: string;
  internalDate: number;
};

export type Classification = {
  important: boolean;
  needsReply: boolean;
  summary: string;
  reason: string;
  draftReply?: string;
};
