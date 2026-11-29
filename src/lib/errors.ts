export interface ApiIssue {
  path: string;
  message: string;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly issues?: ApiIssue[];
  readonly details?: Record<string, string | number>;
  constructor(status: number, code: string, message: string, issues?: ApiIssue[], details?: Record<string, string | number>) {
    super(message);
    this.status = status;
    this.code = code;
    this.issues = issues;
    this.details = details;
  }
}
