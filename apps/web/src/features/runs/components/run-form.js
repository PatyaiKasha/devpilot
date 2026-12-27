import { EXECUTION_LIMITS } from '@devpilot/contracts';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

import { listAll } from '../../../api/index.js';
import { Button } from '../../../components/button/button.js';
import { ErrorState } from '../../../components/error-state/error-state.js';
import { Input } from '../../../components/form/input.js';
import { Select } from '../../../components/form/select.js';
import { Textarea } from '../../../components/form/textarea.js';
import { useApiResource } from '../../../hooks/use-api-resource.js';
import { useUnsavedChanges } from '../../../unsaved-changes/unsaved-changes-provider.js';
import { isClosedStatus } from '../../tasks/task-display.js';
import { listTasks } from '../../tasks/tasks-api.js';
import {
  defaultMinutes,
  hasRunChanges,
  LOCAL_PATH_REQUIRED,
  NONE,
  refusedAgentIds,
  RUN_FIELDS,
  SOME_PROFILE_DISABLED,
  submitFieldErrors,
  validateRunForm,
} from '../run-form-values.js';

import { AgentsPicker } from './agents-picker.js';
import styles from './run-form.module.css';

const count = new Intl.NumberFormat('en-US');

const byName = (items) => items.map((item) => ({ value: item.id, label: item.name }));

/** Open tasks a run on `projectId` can name: those of the project and the ones without a project. */
async function loadTasks(projectId, signal) {
  const order = { sortBy: 'updatedAt', sortOrder: 'desc' };
  const [own, global] = await Promise.all([
    listAll(listTasks, { ...order, projectId }, { signal }),
    listAll(listTasks, { ...order, projectId: null }, { signal }),
  ]);
  return [...own, ...global];
}

function taskOptions(tasks, current) {
  const options = tasks
    .filter((task) => !isClosedStatus(task.status) || task.id === current)
    .map((task) => ({ value: task.id, label: task.projectId === null ? `${task.title} (no project)` : task.title }));
  if (current !== NONE && !options.some((option) => option.value === current)) {
    options.push({ value: current, label: 'Selected task' });
  }
  return options;
}

/**
 * The form of a new run (contract §8.10). Values are checked with the
 * contract's input schema before `onSubmit(input)` runs, which returns a
 * promise. If it rejects, a refusal about one field marks that field;
 * anything else is shown above the buttons with its request ID.
 *
 * - `projects`: the active ones; `profiles`: the enabled ones.
 */
export function RunForm({ initialValues, projects, profiles, onSubmit, onCancel }) {
  const formRef = useRef(null);
  const focusRequest = useRef(null);
  const [values, setValues] = useState(initialValues);
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState(null);
  const [pending, setPending] = useState(false);
  const [refusedIds, setRefusedIds] = useState([]);
  const [agentsNotice, setAgentsNotice] = useState(null);
  // The time limit follows the agents until the owner edits it.
  const [isTimeoutEdited, setIsTimeoutEdited] = useState(false);

  const { projectId, agents } = values;
  const project = projects.find((item) => item.id === projectId);
  const missingFolder = project !== undefined && project.localPath === null;
  const tasks = useApiResource(projectId === NONE ? null : projectId, (signal) => loadTasks(projectId, signal));

  // Not while saving: the run opens before the form is gone.
  useUnsavedChanges(hasRunChanges(values, initialValues) && !pending);

  // Focus the first invalid field once it is enabled again (fields are
  // disabled while the request is pending).
  useEffect(() => {
    if (pending || !focusRequest.current) return;
    formRef.current?.elements.namedItem(focusRequest.current)?.focus();
    focusRequest.current = null;
  }, [errors, pending]);

  function showFieldErrors(fieldErrors) {
    setErrors(fieldErrors);
    focusRequest.current = RUN_FIELDS.find((field) => fieldErrors[field]) ?? null;
  }

  /** `next`: the agents after the change, which may come with a change of the agent of the run. */
  function changeAgents(next, { notice = null, ...others } = {}) {
    setValues((current) => ({
      ...current,
      ...others,
      agents: next,
      ...(isTimeoutEdited ? {} : { timeoutMinutes: defaultMinutes(next) }),
    }));
    const stillRefused = refusedIds.filter((id) => next.some((agent) => agent.agentProfileId === id));
    setRefusedIds(stillRefused);
    setAgentsNotice(notice);
    setErrors((current) => ({
      ...current,
      agents: stillRefused.length > 0 ? current.agents : undefined,
      ...('agentProfileId' in others || current.agentProfileId === SOME_PROFILE_DISABLED ? { agentProfileId: undefined } : {}),
      ...(isTimeoutEdited ? {} : { timeoutMinutes: undefined }),
    }));
  }

  /** The agent of a run cannot start itself, so it leaves the other agents. */
  function changeMainAgent(agentProfileId) {
    const next = agents.filter((agent) => agent.agentProfileId !== agentProfileId);
    const { name } = profiles.find((profile) => profile.id === agentProfileId) ?? {};
    const notice =
      next.length < agents.length ? `${name} is now the agent of the run, so it was taken out of the other agents.` : null;
    changeAgents(next, { agentProfileId, notice });
  }

  function handleChange(event) {
    const { name, value } = event.target;
    if (name === 'agentProfileId') {
      changeMainAgent(value);
      return;
    }
    if (name === 'timeoutMinutes') setIsTimeoutEdited(true);
    // A task of the project that was chosen before does not fit another one.
    const task = name === 'projectId' ? tasks.data?.find((item) => item.id === values.taskId) : undefined;
    const dropTask = task !== undefined && task.projectId !== null;
    setValues((current) => ({ ...current, [name]: value, ...(dropTask ? { taskId: NONE } : {}) }));
    setErrors((current) => ({ ...current, [name]: undefined, ...(name === 'projectId' ? { taskId: undefined } : {}) }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (pending) return;

    const { input, errors: invalid = {} } = validateRunForm(values);
    if (missingFolder) invalid.projectId = LOCAL_PATH_REQUIRED;
    setSubmitError(null);
    if (Object.keys(invalid).length > 0) {
      showFieldErrors(invalid);
      return;
    }

    setErrors({});
    setPending(true);
    try {
      await onSubmit(input);
    } catch (error) {
      const fieldErrors = submitFieldErrors(error, input.agents);
      setRefusedIds(refusedAgentIds(error, input.agents));
      if (Object.keys(fieldErrors).length > 0) showFieldErrors(fieldErrors);
      else setSubmitError(error);
    } finally {
      setPending(false);
    }
  }

  const fieldProps = (name) => ({
    name,
    value: values[name],
    error: errors[name],
    onChange: handleChange,
    disabled: pending,
  });

  return (
    <form ref={formRef} className={styles.form} onSubmit={handleSubmit} noValidate>
      <div className={styles.row}>
        <Select
          label="Project"
          required
          placeholder="Choose a project"
          options={byName(projects)}
          {...fieldProps('projectId')}
        />
        <Select
          label="Agent profile"
          required
          placeholder="Choose a profile"
          hint="Its instructions and documents are used. Its preferred tool and model are not."
          options={byName(profiles)}
          {...fieldProps('agentProfileId')}
        />
      </div>

      {missingFolder || errors.projectId === LOCAL_PATH_REQUIRED ? (
        <p className={styles.warning}>
          This project has no local folder. Set one in the{' '}
          <Link href={{ pathname: '/projects/[projectId]/settings', query: { projectId } }}>project settings</Link>: a Git
          folder inside one of the folders of <code>PROJECT_ROOTS</code>.
        </p>
      ) : null}

      <AgentsPicker
        name="agents"
        profiles={profiles.filter((profile) => profile.id !== values.agentProfileId)}
        value={agents}
        onChange={(next) => changeAgents(next)}
        disabled={pending}
        error={errors.agents}
        notice={agentsNotice}
        refusedIds={refusedIds}
      />

      <Select
        label="Task"
        placeholder={projectId === NONE ? 'Choose a project first' : 'No task'}
        hint={
          tasks.status === 'error'
            ? 'The tasks could not be loaded. You can start the run without one.'
            : 'Optional. The agent gets its title and description.'
        }
        options={taskOptions(tasks.data ?? [], values.taskId)}
        {...fieldProps('taskId')}
        disabled={pending || projectId === NONE}
      />
      <Textarea
        label="Request"
        required
        rows={8}
        hint={`What the agent should do. ${count.format(values.prompt.length)} / ${count.format(EXECUTION_LIMITS.PROMPT_MAX)} characters.`}
        {...fieldProps('prompt')}
      />
      <Input
        label="Time limit in minutes"
        required
        inputMode="numeric"
        autoComplete="off"
        className={styles.short}
        hint={
          agents.length > 0
            ? '1 to 60, for all agents together. The run is stopped when it is reached.'
            : '1 to 60. The agent is stopped when it is reached.'
        }
        {...fieldProps('timeoutMinutes')}
      />

      <section className={styles.warning} aria-labelledby="run-before">
        <h2 id="run-before" className={styles.warningTitle}>
          Before you start
        </h2>
        <ul>
          <li>The project folder must have no uncommitted changes. Commit or stash them first.</li>
          {agents.length > 0 ? (
            <OrchestratedNotes agents={agents} />
          ) : (
            <>
              <li>The agent changes files in that folder at once, without asking. It cannot run commands.</li>
              <li>What the agent reads is sent to Anthropic, the vendor of Claude Code.</li>
            </>
          )}
          <li>
            After the run, review the changes. DevPilot commits them only when you ask for it on the page of the run, and
            never pushes or reverts.
          </li>
        </ul>
      </section>

      {submitError ? (
        <ErrorState className={styles.submitError} title="The run was not started" error={submitError} />
      ) : null}

      <div className={styles.actions}>
        <Button type="submit" variant="primary" loading={pending}>
          Start run
        </Button>
        <Button onClick={onCancel} disabled={pending}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** What a run with added agents does (ADR-008). */
function OrchestratedNotes({ agents }) {
  return (
    <>
      <li>The agent of the run cannot change files itself. It gives work to the other agents and decides which of them to use.</li>
      {agents.some((agent) => agent.canEdit) ? (
        <>
          <li>
            The agents with “Can edit files” change files in that folder at once, without asking. No agent can run commands.
          </li>
          {agents.every((agent) => agent.canEdit) ? null : (
            <li>
              The others can only read. This limits an agent, not the run: its report can lead to another agent changing a file.
            </li>
          )}
        </>
      ) : (
        <li>
          <strong>No added agent can edit files, so this run will change nothing.</strong> No agent can run commands.
        </li>
      )}
      <li>What the agents read is sent to Anthropic, the vendor of Claude Code.</li>
      <li>Such a run uses more of your plan limit than a run of one agent.</li>
    </>
  );
}
