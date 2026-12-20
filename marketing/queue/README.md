# @threadplane-internal/marketing-queue

Neon-backed queue for the weekly marketing content pipeline. All SQL for the `marketing_*` tables lives in `src/repository.ts`; every function takes a growth `SqlExecutor` first.

`--media` accepts PNG cards with alt text. For video, use the [native video workflow](../cowork/week/SKILL.md#native-video-posts) for X Media Studio and LinkedIn. Use `lint` to review the copy locally. Native posts are absent from `list`, `approve` and `report`.

- `approveWeek` moves clean future drafts to `scheduled` in one transaction and returns blocked and past rows untouched.
- `leaseDuePosts` leases due rows with `for update skip locked`.
- A `posting` row whose lease expired is never returned to `scheduled` automatically (the outcome is ambiguous); `listPosts` surfaces it.

Rollout and operations (migration, credentials, dry run, rollback): [marketing queue runbook](../../docs/growth/marketing-queue-rollout.md).
