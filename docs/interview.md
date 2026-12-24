# Interview walkthrough

Use these examples only after running the project and understanding the code. Describe your own contribution accurately.

## Suggested project description

CollabSpace is a full-stack TypeScript collaboration app that brings project boards, team discussions and shared documents into one workspace. It uses React, Express, MongoDB, Socket.IO and Yjs.

## Questions to practice

**How do two people avoid overwriting the same task?**

Each task carries a version. The update query matches both ID and version, then increments the version. A stale edit receives HTTP 409. See the concurrent update test in tests/app.spec.ts.

**Why use Yjs for documents?**

Conflicts between simultaneous keystrokes require finer merging than rejecting an entire document save. Yjs merges updates from different clients. MongoDB stores snapshots for later restore.

**How are private projects protected?**

The server resolves the session, membership and visible projects for the workspace. It applies this scope to reads and checks project access for mutations. The browser hiding a button is only a convenience.

**What would you improve for larger teams?**

Replace full workspace refreshes with paginated queries and targeted event updates. Measure independent user sessions, background job failures and document memory growth. Add backup and restore exercises.

**What has been measured?**

Run the test commands in the README and use your own results. The local smoke test shares one login across clients. Avoid describing that as 100 independent users.
