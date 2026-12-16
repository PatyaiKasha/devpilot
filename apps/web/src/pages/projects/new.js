import Head from 'next/head';
import { useRouter } from 'next/router';

import { PageHeader } from '../../components/page-header/page-header.js';
import { useToast } from '../../components/toast/toast-provider.js';
import { ProjectForm } from '../../features/projects/components/project-form.js';
import { createProject } from '../../features/projects/projects-api.js';

export default function NewProjectPage() {
  const router = useRouter();
  const toast = useToast();

  async function create(input) {
    const project = await createProject(input);
    toast.show({ title: 'Project created', description: project.name, tone: 'success' });
    await router.push({ pathname: '/projects/[projectId]', query: { projectId: project.id } });
  }

  return (
    <>
      <Head>
        <title>New project · DevPilot</title>
      </Head>
      <PageHeader title="New project" description="Only the name is required; you can fill in the rest later." />
      <ProjectForm submitLabel="Create project" cancelHref="/projects" onSubmit={create} />
    </>
  );
}
