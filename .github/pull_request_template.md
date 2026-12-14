Closes #

## Summary

<!-- What changes and why, in a few lines. -->

## Definition of Done

<!-- ROADMAP.md §5. Tick what applies; strike through (~~item~~) what does not apply to this change. -->

- [ ] Shared Zod schemas cover every request and response touched, with tests
- [ ] Migrations committed; seed data repeatable
- [ ] Endpoints match the contract: paths, status codes, envelopes, error codes
- [ ] Persistence records mapped to DTOs; response mapping checked against the shared schemas in tests
- [ ] Every query is scoped by the actor
- [ ] API integration tests: happy path, validation, 404 (unknown and malformed IDs), business-rule errors
- [ ] Screens have loading, empty, error and confirmation states and survive a reload/deep link
- [ ] The slice's E2E journey passes in CI
- [ ] Any contract change followed contract §15 (document, schemas, backend, frontend, OpenAPI, tests)
- [ ] Decision log updated if anything was decided

## Verification

- CI: <!-- result and commit, e.g. "green on abc1234: Lint ✓, tests ✓" -->
- Tests actually ran: <!-- counts from the CI log -->
- New tests can fail: <!-- mutation check: what was broken, which test failed -->

**Not verified:** <!-- what was not checked and why; "nothing" if so. The Auto-merge policy reads everything up to the next heading, bold label or `---` line, so put any footer after a `---` line. -->
