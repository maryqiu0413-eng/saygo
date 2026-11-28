# SayGo! privacy

## Phase 1

The database stores a parent email, a child nickname, the relationship between them, and a record of grants and withdrawals of voice consent. Use nicknames and test addresses during development. A parent verifies access to their email address by redeeming a sign-in link. The family-only flow records consent from the signed-in guardian account. It does not independently establish legal guardianship.

Sign-in and child practice links expire in 15 and 10 minutes respectively and can be redeemed once. The server stores token hashes. The sign-in implementation keeps parent and child sessions in separate HTTP-only cookies. Links carry tokens in URL fragments and API responses use `Cache-Control: no-store`. Local console delivery is restricted to localhost development. With SMTP delivery the email provider receives the parent’s email and sign-in link.

Recording, AI calls, and recording retention are future phases. A child must have a signed-in child session and current guardian voice consent to pass the backend voice check. The check reads the latest consent event on each request. Withdrawal blocks subsequent checks immediately.

## Before the live pilot

Integrate this check into the live recording path and handle withdrawal during an active session. Verify the providers’ processing regions, retention settings and deletion behavior. Record the final settings here. Implement default audio deletion, separate opt-in for persistent recordings, transcript redaction and the safeguarding workflow. Define how families can request access, correction and deletion, and how long application data and backups are retained.
