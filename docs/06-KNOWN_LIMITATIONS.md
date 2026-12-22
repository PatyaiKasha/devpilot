# DevPilot: known limitations

What the MVP does not do, or does with a catch. Features that are out of the MVP by design (running agents, calling AI providers, live prices, GitHub sync and others) are listed in the [`README`](../README.md#mvp-boundary) and never appear as working.

## Installation

- **One computer, one user.** DevPilot opens only on the computer it is installed on, without sign-in. Whoever can use your system account can read the data ([ADR-003](adr/ADR-003-hosting.md)).
- **Sign-in is not ready for the internet.** The Supabase sign-in is in the code and covered by tests, but it has never run against a real Supabase project. Check that before any deployment other machines can reach.
- **No autostart.** DevPilot runs until its terminal is closed ([start and stop](05-LOCAL_INSTALLATION.md#start-and-stop)). It cannot run at the same time as `pnpm dev`, which uses the same ports.
- **Backups are not encrypted,** and a copy outside the computer exists only if you make one ([backups](05-LOCAL_INSTALLATION.md#backups)).

## Data

- **Nothing can be deleted.** Projects, tasks and documents can be archived, and agent profiles and AI tools disabled. AI providers and models can only be edited.
- **Only projects can be restored.** An archived task or document leaves every list and the search. It is still in the database and opens by its ID through the API, but the app cannot bring it back (contract G-06).
- **The last save wins.** If a record is edited in two tabs, the later save replaces the same fields of the earlier one without a warning. Documents have no version history.
- **No export** except the database dumps.

## Screens

- **`/models` shows the first 100 providers** by name. Any others are missing from the list, the model form and the filter ([#120](https://github.com/PatyaiKasha/devpilot/issues/120)).
- **Search matches whole words and beginnings of words,** not the middle of a word: `pilot` does not find `DevPilot`. It does not know word forms, and it does not look into the instructions of agent profiles.
- **"Overdue" can differ for a few hours.** The mark on a task follows the date of your computer, but My Focus sorts by the UTC date (contract G-02). Around midnight a task can be marked overdue and not be sorted first yet, or the other way round.

## Accessibility and browsers

- **Tested in Chromium only,** by automated checks (axe-core WCAG A and AA rules, keyboard, focus, widths down to 800 px). Firefox, Safari and screen readers have not been tried. There is no phone layout.
- **Focus is lost when a list reloads.** After a record is saved in a side panel, or archived from a list, the rows are drawn again, and the row you came from does not keep the keyboard focus.
- **Overview counts have a different spoken name.** A link that shows "3 Open tasks" is announced as "Open tasks: 3", so a voice command that repeats the visible text may not find it. The axe rule for this, `label-content-name-mismatch` (experimental), is therefore off in `e2e/accessibility.spec.js`.
