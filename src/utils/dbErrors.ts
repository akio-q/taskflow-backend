export function getSqlState(err: unknown): string | undefined {
  if (typeof err !== "object" || err === null) {
    return undefined;
  }

  if ("sqlState" in err && typeof err.sqlState === "string") {
    return err.sqlState;
  }

  if (
    "cause" in err &&
    typeof err.cause === "object" &&
    err.cause !== null &&
    "sqlState" in err.cause &&
    typeof err.cause.sqlState === "string"
  ) {
    return err.cause.sqlState;
  }

  return undefined;
}
