import { PlaceholderPage } from '../layouts/placeholder-page.js';

export default function Page() {
  return (
    <PlaceholderPage
      title="Agents"
      description="Agent profiles: reusable configurations of model, tools and knowledge."
      emptyTitle="No agent profiles yet"
      emptyDescription="Agent profiles will be listed here. Profiles describe a configuration; they do not run agents."
    />
  );
}
