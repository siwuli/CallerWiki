export class CallerWikiError extends Error {
  code: string;
  httpStatus: number;
  details?: Record<string, unknown>;

  constructor(code: string, message: string, httpStatus: number, details?: Record<string, unknown>) {
    super(message);
    this.name = new.target.name;
    this.code = code;
    this.httpStatus = httpStatus;
    this.details = details;
  }
}

export class NotFoundError extends CallerWikiError {
  constructor(message = "资源不存在或当前身份无权访问") {
    super("NOT_FOUND", message, 404);
  }
}

export class ForbiddenError extends CallerWikiError {
  constructor(message = "当前身份无权执行此操作") {
    super("FORBIDDEN", message, 403);
  }
}

export class ConflictError extends CallerWikiError {
  constructor(code: string, message: string, details?: Record<string, unknown>) {
    super(code, message, 409, details);
  }
}

export class ValidationError extends CallerWikiError {
  constructor(message: string, details?: Record<string, unknown>) {
    super("VALIDATION_ERROR", message, 422, details);
  }
}

export class RateLimitError extends CallerWikiError {
  retryAfterSeconds: number;

  constructor(code: string, message: string, retryAfterSeconds: number) {
    super(code, message, 429);
    this.retryAfterSeconds = Math.max(1, Math.ceil(retryAfterSeconds));
  }
}

export class OptimisticLockError extends ConflictError {
  expectedRevision: number | null;
  actualRevision: number;

  constructor(key: string, expectedRevision: number | null, actualRevision: number, current?: unknown) {
    super("OPTIMISTIC_LOCK_CONFLICT", `版本冲突：${key} 期望 revision=${String(expectedRevision)}，实际 revision=${actualRevision}`, {
      key,
      expectedRevision,
      actualRevision,
      current: current ?? null
    });
    this.expectedRevision = expectedRevision;
    this.actualRevision = actualRevision;
  }
}

export function toErrorPayload(error: unknown): { code: string; message: string; details?: Record<string, unknown> } {
  if (error instanceof CallerWikiError) {
    return { code: error.code, message: error.message, details: error.details };
  }
  // Unexpected exceptions can include credentials, file paths, upstream
  // payloads, or source content. Callers may log a low-cardinality error name
  // server-side, but the public response must stay fixed and non-reflective.
  return { code: "INTERNAL_ERROR", message: "服务内部错误" };
}
