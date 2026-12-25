import type { SqlQueryResult, SqlTransaction } from '../src/lib/database.ts';

export function mockSqlExecute(
  query: (sql: string, parameters: readonly unknown[]) => SqlQueryResult
): SqlTransaction['execute'] {
  return async <Row extends Record<string, unknown>>(
    sql: string,
    parameters: readonly unknown[] = []
  ) => {
    // As in the database driver, the caller supplies the row type for its SQL.
    return query(sql, parameters) as SqlQueryResult<Row>;
  };
}
