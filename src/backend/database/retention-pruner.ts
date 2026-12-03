import type { DatabaseCore } from "./database-core";
import { databaseRow, databaseRows, requiredNumberColumn, requiredStringColumn } from "./database-rows";
import { withTransaction } from "./sqlite-transaction";

export interface RetentionPruneResult {
  threadActivitiesRemoved: number;
  syncTombstonesRemoved: number;
}

const RETENTION_MS = 30 * 24 * 60 * 60_000;
const MAX_ACTIVITIES_PER_THREAD = 500;

export function pruneDatabaseRetention(core: DatabaseCore): RetentionPruneResult {
  const cutoffIso = new Date(Date.now() - RETENTION_MS).toISOString();
  const db = core.connection;

  const threadIds = databaseRows(db.prepare("SELECT thread_id FROM projection_threads").all()).map((row) =>
    requiredStringColumn(row, "thread_id"),
  );
  const activityBoundary = db.prepare(
    `SELECT last_event_sequence FROM projection_thread_activities
     WHERE thread_id = ?
     ORDER BY last_event_sequence DESC
     LIMIT 1 OFFSET ?`,
  );
  const deleteOldActivities = db.prepare(
    `DELETE FROM projection_thread_activities
     WHERE thread_id = ? AND last_event_sequence < ? AND created_at < ?`,
  );
  let threadActivitiesRemoved = 0;
  for (const threadId of threadIds) {
    threadActivitiesRemoved += withTransaction(db, () => {
      const boundary = databaseRow(activityBoundary.get(threadId, MAX_ACTIVITIES_PER_THREAD - 1));
      if (!boundary) return 0;
      const cutoffSequence = requiredNumberColumn(boundary, "last_event_sequence");
      return Number(deleteOldActivities.run(threadId, cutoffSequence, cutoffIso).changes);
    });
  }

  // This fork does not keep the sync change table of upstream, so it has no tombstones to prune.
  const syncTombstonesRemoved = 0;

  return {
    threadActivitiesRemoved,
    syncTombstonesRemoved,
  };
}
