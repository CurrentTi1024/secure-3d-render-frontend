import type { RequestFn, Task, TaskPage } from "../../shared/types";
import { assetPath } from "../../shared/workshop-flow";
export const TASK_POLL_MS = 60_000;
const PAGE_SIZE = 9;
const CONCURRENCY = 3;
function isActive(job: Task) {
  return ["pending", "queued", "running"].includes(job.status);
}
export function hasActiveTasks(tasks: TaskPage) {
  if (typeof tasks.activeTotal === "number") return tasks.activeTotal > 0;
  return tasks.counts
    ? (tasks.counts.pending ?? 0) +
        (tasks.counts.queued ?? 0) +
        (tasks.counts.running ?? 0) >
        0
    : tasks.items.some(isActive);
}
export async function syncActiveTasks(
  request: RequestFn,
  current: () => boolean,
) {
  // Snapshot pending IDs before syncing so completed jobs do not shift pagination.
  let pages = 1;
  const ids = new Set<string>();
  for (let page = 1; page <= pages && current(); page++) {
    const slice = await request<TaskPage>(
      "tasks?page=" + page + "&status=pending",
    );
    if (page === 1) pages = Math.ceil(slice.total / PAGE_SIZE);
    if (!slice.items.length) break;
    for (const item of slice.items) if (isActive(item)) ids.add(item.id);
  }
  const todo = [...ids];
  for (let i = 0; i < todo.length && current(); i += CONCURRENCY) {
    await Promise.allSettled(
      todo.slice(i, i + CONCURRENCY).map(async (id) => {
        await request("jobs/" + assetPath(id) + "/sync", {});
      }),
    );
  }
}
