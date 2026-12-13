import { describe, expect, it } from 'vitest';
import { executableText, segments } from '../../.claude/hooks/lib/shell-text.js';

describe('executableText', () => {
  it('drops single- and double-quoted text', () => {
    expect(executableText(`git commit -m "never run gh pr merge" && echo 'gh pr merge'`)).toBe(
      `git commit -m "" && echo ''`,
    );
  });

  it('drops heredoc bodies but keeps the operator line', () => {
    const command = "cat > body.md <<'EOF'\nRun gh pr merge after review.\nEOF\ngh pr create --body-file body.md";
    expect(executableText(command)).toBe("cat > body.md <<''\ngh pr create --body-file body.md");
  });

  it('keeps command substitutions inside double quotes', () => {
    expect(executableText('git commit -m "$(gh pr merge 1)"')).toBe('git commit -m "$(gh pr merge 1)"');
    expect(executableText('echo "x `gh pr merge 1` y"')).toBe('echo "$(gh pr merge 1)"');
  });

  it('handles the usual commit-message heredoc in a substitution', () => {
    const command = `git commit -m "$(cat <<'EOF'\nfeat: x\n\nDo not gh pr merge.\nEOF\n)"`;
    expect(executableText(command)).not.toMatch(/merge/);
  });

  it.each([
    `bash -c 'gh pr merge 1'`,
    `sh -c "gh pr merge 1"`,
    `echo 'gh pr merge 1' | sh`,
    `eval "gh pr merge 1"`,
    `echo 1 | xargs -I{} gh pr merge {}`,
    `node -e "require('child_process').execSync('gh pr merge 1')"`,
    "bash <<'EOF'\ngh pr merge 1\nEOF",
    `. ./script.sh 'x'`,
  ])('returns the original command when it runs an interpreter: %j', (command) => {
    expect(executableText(command)).toBe(command);
  });
});

describe('segments', () => {
  it('splits on operators, pipes, newlines and substitutions', () => {
    expect(segments('a && b || c; d | e\nf $(g) `h`')).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']);
  });
});
