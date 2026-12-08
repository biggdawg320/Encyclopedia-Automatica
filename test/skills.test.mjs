// Every skill's SKILL.md front matter must parse as YAML and name its folder.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import YAML from 'yaml';

const skillsDir = new URL('../.agents/skills/', import.meta.url);

const frontMatter = (text) => {
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  assert.ok(match, 'front matter must be delimited by --- lines');
  return match[1];
};

test('skill front matter parses, names its folder, and has a description', () => {
  const folders = readdirSync(skillsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
  assert.ok(folders.length > 0, 'there is at least one skill');
  for (const folder of folders) {
    const text = readFileSync(new URL(`${folder}/SKILL.md`, skillsDir), 'utf8');
    const meta = YAML.parse(frontMatter(text));
    assert.equal(meta.name, folder, `${folder}: name must match the folder`);
    assert.equal(typeof meta.description, 'string', `${folder}: description must be a string`);
    assert.ok(meta.description.trim().length > 0, `${folder}: description must not be empty`);
  }
});
