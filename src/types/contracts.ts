export const reportTypes = ["lost", "found"] as const;
export const categories = [
  "electronics", "keys", "bags", "wallets", "clothing", "accessories", "documents", "other",
] as const;
export const matchStatuses = ["suggested", "connected", "dismissed", "resolved", "expired"] as const;

export type ReportType = (typeof reportTypes)[number];
export type Category = (typeof categories)[number];
export type ReportStatus = "active" | "recovered" | "archived";
export type ProcessingStatus = "pending" | "processing" | "ready" | "failed";
export type Decision = "pending" | "accepted" | "rejected";
export type MatchStatus = (typeof matchStatuses)[number];

export type ReportInput = {
  type: ReportType;
  category: Category;
  title: string;
  description: string;
  colors: string[];
  brand?: string;
  eventDate: string;
  zoneLabel: string;
  approximateLocation?: { lat: number; lng: number };
  privateVerification?: string;
  photoConsent: boolean;
};

export type ReportCard = {
  id: string;
  type: ReportType;
  category: Category;
  title: string;
  description: string;
  colors: string[];
  brand: string | null;
  eventDate: string;
  zoneLabel: string;
  status: ReportStatus;
  imageEndpoint: string | null;
  createdAt: string;
};

export type OwnReport = ReportCard & {
  privateVerification: string | null;
  approximateLocation: { lat: number; lng: number } | null;
  processingStatus: ProcessingStatus;
  processingErrorCode: string | null;
  degradedVision?: boolean;
  photoConsent: boolean;
  revision: number;
};

export type MatchCard = {
  id: string;
  ownReport: ReportCard;
  otherReport: ReportCard;
  score: number;
  reasons: string[];
  status: MatchStatus;
  myDecision: Decision;
  otherDecision: Decision;
  myConfirmed: boolean;
  otherConfirmed: boolean;
  conversationId: string | null;
  createdAt: string;
};

export type Notification = {
  id: string;
  type: "match_suggested" | "match_connected" | "message" | "recovery_requested" | "recovered";
  entityId: string;
  createdAt: string;
  readAt: string | null;
};

export type Message = {
  id: string;
  conversationId: string;
  senderId: string;
  clientMessageId: string;
  body: string;
  createdAt: string;
};

export type Conversation = {
  id: string;
  matchId: string;
  otherDisplayName: string;
  createdAt: string;
  closedAt: string | null;
  myConfirmed: boolean;
  otherConfirmed: boolean;
};

export type Profile = { id: string; displayName: string; createdAt: string };
export type ProcessingResult = {
  reportId: string;
  status: ProcessingStatus;
  newMatches?: number;
  degradedVision?: boolean;
};
export type Result<T> = { data: T } | { error: { code: string; message: string } };
export type Page<T> = { items: T[]; nextCursor: string | null };
