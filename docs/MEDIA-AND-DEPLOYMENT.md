# Media and deployment readiness

## MongoDB portfolio uploads

- Editors can upload their own portfolio videos and covers or supply HTTPS links. MP4 and WebM videos are limited to 200 MiB. JPEG, PNG and WebP covers are limited to 20 MiB.
- Netlify forwards upload requests to Render in 2 MiB chunks. Each progress bar reflects bytes recorded by MongoDB. Retries with identical chunk bytes are safe. The video and cover must finish uploading before the editor can submit for approval.
- MongoDB stores file metadata and bytes in `cpms_media` and `cpms_media_chunks`. Files survive service restarts. Uploads are limited to 384 MiB of reserved file bytes per database, 256 MiB per editor and 100 files. Other database records and indexes also count against the Atlas quota.
- The editor can access completed files. Manager and Admin access begins when the editor submits the portfolio item. Approval makes the media public and unpublishing removes public access. The media route sends uncached responses and supports bounded byte ranges for playback.
- Starting a new upload clears unreferenced files left idle for one hour. This includes abandoned uploads and files detached from deleted portfolio posts. Basic file signatures are checked at upload time.

## Local development (current)
- Video: 200 MiB, MP4/WebM. Cover: 20 MiB, JPEG/PNG/WebP. HTTPS links remain supported.
- Browser sends the file directly as a binary request with Content-Length. Upload progress is per file. No video transcoding or cover optimization is implemented.
- Files stream to a private OS temporary directory, not a public asset directory. Database records and media references remain in memory. A normal process exit attempts to remove its temporary directory; a crash/forced termination may leave an orphan directory named cpms-media-* in the OS temporary folder. Remove only stopped CPMS instances' folders if needed.
- Capacity: 1 GiB per running instance, 420 MiB per editor, 100 files including active reservations, two concurrent uploads globally and one per editor, 16 concurrent media responses. Unreferenced uploads older than one hour are pruned on subsequent authorized uploads. Full quota returns 507; busy uploads/playback return 429. Local upload has a five-minute deadline. Regular API admission is limited to 64 simultaneous open requests per instance (not a database queue guarantee).
- Private until authorized publication; ownership, role and consent checks remain. A file signature check is not a full decode, content moderation, malware scan or metadata validation. Uploaded bytes are not resized or recompressed.
- Use temporary mode for development fixtures. Deploy with MongoDB for persistent portfolio uploads. PostgreSQL deployments support HTTPS media links.

## Production capacity and media processing
1. For larger catalogues, move media bytes to object storage with scoped uploads and delivery, keep ownership and approval metadata in the database, and add malware and decoder verification.
2. Replace whole-workspace snapshot reads with paginated, indexed, role-scoped queries; bound database connections and lock/statement durations. Preserve transactional approval transitions and idempotency. Never duplicate notifications/approvals on retries.
3. Add bounded background jobs for thumbnails, optimized display covers, media verification and notifications. Do not transcode in an HTTP handler. Preserve original media separately. Use a CDN for authorized public playback. Lazy-load covers and stop offscreen previews.
4. Set a measured capacity budget for memory, CPU, disk, bandwidth and concurrent sessions. Apply distributed account/IP rate limits if scaling beyond one process. Use per-route admission, timeouts and retry/backoff; avoid unbounded queues or polling. Add health/readiness checks, structured logs without private content, and alerts for errors, latency, resource saturation and queue depth.
5. Test all roles concurrently: customers browse/chat/save, editors upload and submit, managers review/publish, admins monitor/confirm. Include burst, steady-state and soak tests, slow/aborted uploads, concurrent approval, revoked consent, restart and recovery. Measure p95 API latency, error rate, process memory, CPU, database pool and queue depth. Increase load gradually and verify busy responses instead of crashes. Do not advertise a supported user count until measured on the deployment tier.
6. Run the Express integration suite, Vite build, dependency audit, database integration for the deployed storage, and real-browser tests. Verify upload, review, playback and restart persistence on the deployment.
