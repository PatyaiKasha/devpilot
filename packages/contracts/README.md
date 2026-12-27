# @devpilot/contracts

The machine-readable DevPilot API contract: shared [Zod](https://zod.dev) schemas used by both `apps/api` (request validation, response serialization, OpenAPI) and `apps/web` (API client). Semantics live in [`docs/04-API_CONTRACTS.md`](../../docs/04-API_CONTRACTS.md); this package must match it.

```js
import { idSchema, paginationQuerySchema, listResponseSchema, ERROR_CODES, TASK_STATUSES } from '@devpilot/contracts';
```

## What is here (S0, issue #8)

| Module | Contents |
|---|---|
| `common/id.schema.js` | `idSchema`: opaque non-empty string (ADR-001; no format check); `referenceIdArraySchema`: unique IDs, at most 50 (G-05), `REFERENCE_ARRAY_LIMITS` |
| `common/timestamp.schema.js` | `dateTimeSchema` (ISO 8601 UTC, `Z`), `dateOnlySchema` (`YYYY-MM-DD`, real calendar date) |
| `common/query.schema.js` | Strict query parsing: `queryIntSchema`, `queryBooleanSchema` (G-11), `queryNullableIdSchema` (G-09), `sortQueryShape()` (G-03) |
| `common/pagination.schema.js` | `paginationQueryShape`/`paginationQuerySchema` (defaults 1/20, max 100), `paginationMetaSchema`, `buildPaginationMeta()` |
| `common/api-response.schema.js` | `successResponseSchema(data)`, `listResponseSchema(item)` |
| `common/error.schema.js` | `ERROR_CODES`, `ERROR_HTTP_STATUS`, `errorCodeSchema`, `errorResponseSchema` |
| `common/enums.schema.js` | Domain enums as frozen constants + Zod enums; `deriveKnowledgeScope()` |
| `common/text.schema.js` | Request text primitives: `requiredTextInputSchema(max)`, `nullableTextInputSchema(max)` (empty → `null`, G-16), `nullableHttpUrlInputSchema` / `httpUrlSchema` (≤ 2,048, G-17), `stringArrayInputSchema` / `stringArraySchema` (G-04), `querySearchTextSchema` (list `q`, G-17) |

## Resources

| Module | Contents |
|---|---|
| `projects/project.schema.js` (S1, #18) | `projectSchema` (DTO), `createProjectInputSchema`, `updateProjectInputSchema`, `listProjectsQuerySchema`, `projectIdParamsSchema`, `projectResponseSchema`, `projectListResponseSchema`, `PROJECT_LIMITS`, `PROJECT_SORT_FIELDS`, `PROJECT_STATUS_FILTERS` |
| `tasks/task.schema.js` (S2, #23) | `taskSchema` (DTO), `createTaskInputSchema`, `updateTaskInputSchema`, `updateTaskStatusInputSchema`, `listTasksQuerySchema`, `taskIdParamsSchema`, `taskResponseSchema`, `taskListResponseSchema`, `TASK_LIMITS`, `TASK_SORT_FIELDS` |
| `overview/overview.schema.js` (S3, #28) | `overviewQuerySchema` (`recentProjectsLimit`/`recentTasksLimit`, 1–10, default 5), `overviewSchema` (full Project/Task DTOs, G-01), `overviewMetricsSchema`, `tasksByStatusSchema` (all five statuses in enum order, G-13), `buildTasksByStatus()`, `overviewResponseSchema`, `OVERVIEW_LIMITS` |
| `ai-tools/ai-tool.schema.js` (S4, #32) | `aiToolSchema` (DTO), `createAiToolInputSchema`, `updateAiToolInputSchema`, `listAiToolsQuerySchema` (`category`, `isEnabled`, G-11), `aiToolIdParamsSchema`, `aiToolResponseSchema`, `aiToolListResponseSchema`, `AI_TOOL_LIMITS`, `AI_TOOL_SORT_FIELDS` |
| `ai-providers/ai-provider.schema.js` (S4, #32) | `aiProviderSchema` (DTO), `createAiProviderInputSchema`, `updateAiProviderInputSchema`, `listAiProvidersQuerySchema`, `aiProviderIdParamsSchema`, `aiProviderResponseSchema`, `aiProviderListResponseSchema`, `AI_PROVIDER_LIMITS`, `AI_PROVIDER_SORT_FIELDS` |
| `ai-models/ai-model.schema.js` (S4, #32) | `aiModelSchema` (DTO; null price = unknown, never 0), `createAiModelInputSchema`, `updateAiModelInputSchema`, `listAiModelsQuerySchema` (`providerId`, `isPreferred`, G-11), `aiModelIdParamsSchema`, `aiModelResponseSchema`, `aiModelListResponseSchema`, `currencySchema` (G-15), `DEFAULT_CURRENCY`, `AI_MODEL_LIMITS` (price and `contextWindow` bounds, G-18), `AI_MODEL_SORT_FIELDS` |
| `knowledge/knowledge.schema.js` (S5, #39) | `knowledgeDocumentSchema` (DTO; `scope` must match `projectId`), `createKnowledgeDocumentInputSchema`, `updateKnowledgeDocumentInputSchema` (no `scope` from the client), `listKnowledgeDocumentsQuerySchema` (`projectId` omitted / `null` / ID, G-09; `category`; no archived filter, G-06), `knowledgeDocumentIdParamsSchema`, `knowledgeDocumentResponseSchema`, `knowledgeDocumentListResponseSchema`, `KNOWLEDGE_LIMITS`, `KNOWLEDGE_SORT_FIELDS` |
| `agent-profiles/agent-profile.schema.js` (S6, #44) | `agentProfileSchema` (DTO; a configuration, not a running agent), `createAgentProfileInputSchema`, `updateAgentProfileInputSchema` (arrays replaced whole), `duplicateAgentProfileInputSchema` (optional body and `name`), `listAgentProfilesQuerySchema` (`isEnabled`, G-11; `role`), `agentProfileIdParamsSchema`, `agentProfileResponseSchema`, `agentProfileListResponseSchema`, `AGENT_PROFILE_LIMITS`, `AGENT_PROFILE_SORT_FIELDS` |
| `search/search.schema.js` (S7, #49) | `searchQuerySchema` (`q` 2–200; `types` comma-separated, unique, default all six, G-21; no sort fields, G-14), `searchResultSchema` (`excerpt` null or ≤ 200; `url` must equal `searchResultUrl(type, id)`), `searchResponseSchema`, `searchResultUrl`, `SEARCH_TYPES`, `searchTypeSchema`, `SEARCH_LIMITS` |
| `projects/project-folder.schema.js` (#192) | `listProjectFoldersQuerySchema`, `projectFolderListingSchema`, `projectFolderListingResponseSchema`, `PROJECT_FOLDERS_MAX` |
| `projects/project-github.schema.js` (#207) | `projectGitHubSchema`, `projectGitHubResponseSchema`, `parseGitHubRepositoryUrl()` (owner and name, or null; used by the API and the web app), `PROJECT_GITHUB_LIMITS`, `GITHUB_WEB_ORIGIN` |
| `tasks/jira-import.schema.js` (#205) | `jiraImportQuerySchema`, `jiraImportSchema`, `jiraImportNoteSchema`, `jiraImportResponseSchema`, `JIRA_IMPORT_LIMITS`, `JIRA_IMPORT_NOTE_CODES`; `jiraUrlSchema` is in `tasks/task.schema.js` |
| `executions/execution.schema.js` (#162) | `executionSchema` / `executionSummarySchema` (DTO and list item; status, `failure` and timestamps must agree), `createExecutionInputSchema`, `listExecutionsQuerySchema`, `executionEventSchema`, `listExecutionEventsQuerySchema`, `executionEventsPageSchema`, `executionDiffSchema`, `executionCommitSchema`, `commitExecutionInputSchema` (#187), `executionWorkerSchema` (#196), response schemas, `nullableLocalPathInputSchema`, `projectRelativePathSchema`, `isFinalExecutionStatus()`, `EXECUTION_LIMITS`, `EXECUTION_STATUSES`, `EXECUTION_FAILURE_CODES`, `EXECUTION_EVENT_TYPES` |
| `executions/orchestration.schema.js` (accepted, not used by an endpoint yet, ADR-008) | `createOrchestratedExecutionInputSchema`, `executionAgentsInputSchema`, `executionAgentsSchema`, `orchestratedExecutionEventSchema`, `ORCHESTRATION_LIMITS`, `ORCHESTRATION_FAILURE_CODES` |

Request schemas trim and normalize (the parsed value is what the service stores); response schemas only check the stored shape, so they convert cleanly to OpenAPI. Other resources are added by their slices (S7).

## Rules

- JavaScript ESM, no TypeScript. Export Zod schemas and constants only: no Prisma models, no secrets.
- Objects are **strict** (`z.strictObject`): unknown request fields and leaked response fields (e.g. `ownerId`) are rejected.
- Query values are parsed strictly; invalid values fail validation instead of being coerced (contract §4).
- Any change here is a contract change: follow contract §15 (document, schemas, backend, frontend, OpenAPI, tests together).

## Tests

```bash
pnpm --filter @devpilot/contracts test
```
