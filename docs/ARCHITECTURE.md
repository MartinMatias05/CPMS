# CPMS implementation decisions

## Permission model

| Action | Customer | Editor | Manager | Admin |
|---|---|---|---|---|
| Browse public clips | yes | yes | preview | preview |
| Open style inquiry and formal request | own | no | no | no |
| Private conversation | participant | participant | no | no |
| Accept/decline/start/submit | no | assigned lead | no | no |
| Update subtasks | no | assigned or collaborator | no | no |
| Add raw source | own project | no | no | no |
| Invite collaborator | no | assigned lead | active projects | active projects |
| Request revision/approve | own project | no | no | no |
| Confirm after client approval | no | no | no | yes |
| Grant/revoke showcase consent | own completed/approved | no | no | no |
| Manage authorized public post | no | no | yes | oversight only |
| Manage account status and roles | no | no | no | yes |

The same backend serves the four workspaces. Role previews use a read-only UI and do not impersonate another identity. The Admin/Manager still has their actual authorized supervisory account on the server; all requests independently validate the authenticated actor and workflow state. Publication never overrides customer consent. Audit logs cover domain actions and account management; they are not recording screens or private conversations for supervisors.

## State transitions

`requested → pending → in_progress → for_review → client_approved → completed`

`requested → declined`; `for_review → revision → in_progress → for_review`. Each editor submission creates a version with its own ID. Approval and revision requests must name the current submission. The project records the approved ID for Admin confirmation and publication. Existing project-level approvals retain their previously selected final submission. Public post status (draft/published/archived) is separate from production status.

## Persistence

PostgreSQL stores users, projects, clips, threads, messages, notifications, logs, saved clips, engagement events and sessions in separate tables. A project JSONB document holds its nested source links, submissions, revision history and tasks. Generated indexed key columns enforce top-level relationships. Parameterized SQL and a transaction-level advisory lock coordinate loading and persisting a domain snapshot atomically. This simple approach is designed for a small academic MVP; larger installations should normalize child records, query only scoped data, replace the global lock with row-level versioning, and paginate bootstrap data.

## Out of scope

Native video editing and rendering, payments, remote screen monitoring, and live multi-editor timeline editing are outside CPMS. Shared project access refers to task coordination and externally stored project links. Independent editor portfolios support direct video and cover uploads on MongoDB and require publication rights. HTTPS portfolio links rely on the external host's access controls. Preview color grading affects the UI background only and never changes video pixels.
