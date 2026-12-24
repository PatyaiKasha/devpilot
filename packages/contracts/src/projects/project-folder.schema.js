import { z } from 'zod';

import { successResponseSchema } from '../common/api-response.schema.js';
import { isAbsoluteLocalPath, localPathSchema } from '../executions/execution.schema.js';

/** The most subfolders one answer lists; `truncated` tells when there are more (contract §7.9). */
export const PROJECT_FOLDERS_MAX = 500;

/** `GET /project-folders` query: without `path`, the allowed folders themselves (contract §8.1). */
export const listProjectFoldersQuerySchema = z.strictObject({
  path: localPathSchema
    .refine(isAbsoluteLocalPath, { message: 'Must be an absolute path without ".." segments' })
    .optional(),
});

export const projectFolderSchema = z.strictObject({
  name: z.string().min(1),
  path: localPathSchema,
  isGitWorkingTree: z.boolean(),
});

/**
 * One level of the folders a project may be in (contract §7.9). `path` is null
 * for the list of allowed folders; `parentPath` is null there and in an
 * allowed folder, above which nothing is shown.
 */
export const projectFolderListingSchema = z
  .strictObject({
    path: localPathSchema.nullable(),
    parentPath: localPathSchema.nullable(),
    isGitWorkingTree: z.boolean(),
    folders: z.array(projectFolderSchema).max(PROJECT_FOLDERS_MAX),
    truncated: z.boolean(),
  })
  .refine((listing) => listing.path !== null || (listing.parentPath === null && !listing.isGitWorkingTree), {
    message: 'The list of allowed folders has no parent and is not a Git working tree',
    path: ['path'],
  });

/** `{ data: ProjectFolderListing }`: `GET /project-folders`. */
export const projectFolderListingResponseSchema = successResponseSchema(projectFolderListingSchema);
