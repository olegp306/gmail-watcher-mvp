/**
 * Parameters for a future Gmail draft (users.drafts.create).
 * Not used by the runtime yet; kept for a clear extension point.
 */
export type GmailDraftParams = {
  threadId: string;
  to: string;
  subject: string;
  bodyText: string;
};
