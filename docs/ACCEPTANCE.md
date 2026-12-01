# CPMS — acceptance and release checklist

## Workspace appearance
- [ ] Customer: pure black, narrow sidebar; no fixed accent color. Portrait 9:16 uses a tall featured canvas with right-hand scrollable clip list. Landscape 16:9 uses wide preview and bottom carousel. Switch without changing the original video ratio. Cover tint samples automatically when CORS allows it; manager fallback otherwise.
- [ ] Home preview starts muted after 2 seconds, supports play/pause, mute and cover mode. Honors reduced-motion preference. Discover is masonry, cover-only, never auto-plays.
- [ ] Customer: request a style from selected editor, or direct chat. Conversation list and central messages. Attach authorized HTTPS links.
- [ ] Editor: gray accent; sidebar and project list; Kanban/table tabs, project details, members, tasks and revision history. Separate source/edited links. Right-hand conversation context with Finish Work.
- [ ] Manager: orange accent, production dashboard and publication queue. View as Customer / View as Modifier. Create/edit/publish/unpublish/delete only authorized posts.
- [ ] Admin: red accent, **top navigation only**. Counts/chart values from actual records, not hardcoded samples. View Manager, Editor, Client workspaces without impersonating accounts. Manage accounts and confirm final completion.
- [ ] Check desktop and mobile layouts, keyboard focus, contrast, modal dismissal, loading/error states and no browser console errors.

## End-to-end scenario
1. Log in as client, choose a reference clip, send message, create formal request with source footage URL.
2. Open second browser profile as editor; accept/start, add task, invite second editor, verify project access but no private chat access.
3. Submit distinct edited video link via Finish Work; verify notifications in three roles. Editor cannot self-approve.
4. Client requests revision; editor submits version 2; verify version 1 remains. Client approves, optionally permits public publication.
5. Admin confirms; Manager sees publication queue only if permission granted. Prepare cover, title, category, ratio and post. Check client Home/Discover in a new session.
6. Revoke public consent as client. Post disappears immediately while private project and submission remain. Check Manager delete does not delete project.
7. Restart API. Confirm database data and active sessions persist; deactivated accounts and revoked sessions cannot perform actions.

## Security / deployment gate
- [ ] Install pinned dependencies successfully; save real lockfile; run npm audit and address issues.
- [ ] Execute schema and integration suite against a disposable PostgreSQL database; validate TLS, connection limits, migrations and backup/restore.
- [ ] Verify API errors on forged role, foreign project ID, unauthorized approval, oversized body, unsafe URLs, CSRF header/origin, stale sessions and duplicate posts.
- [ ] Production demo mode disabled, clean database, unique admin credential, real authorized portfolio media. Remove demo assets before release.
- [ ] Test on HTTPS, verify Secure/HttpOnly/SameSite cookie flags; Swagger disabled publicly; no `.env`, credentials, password hashes or private conversations exposed.
- [ ] Real client acceptance and complete permissions review. Validate all UI references against the supplied screenshots; no production deployment was performed when packaging.
