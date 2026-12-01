import * as esbuild from 'esbuild';
import { copyFileSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const cliOut = join(root, 'scripts', 'buyskill-cli.mjs');

await esbuild.build({
  entryPoints: [join(root, 'src', 'cli', 'buyskill-cli.ts')],
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'esm',
  outfile: cliOut,
  external: ['node:sqlite', 'node:fs', 'node:path', 'node:crypto', 'node:url', 'node:os'],
});

const workspacePluginDir = join(root, '.agents', 'plugins', 'buyskill');
const globalPluginDir = join(homedir(), '.gemini', 'config', 'plugins', 'buyskill');

const skillRoots = [
  join(workspacePluginDir, 'skills', 'smart-shopping'),
  join(workspacePluginDir, 'skills', 'buyskill'),
  join(root, '.agents', 'skills', 'smart-shopping'),
  join(root, '.agents', 'skills', 'buyskill'),
  join(globalPluginDir, 'skills', 'smart-shopping'),
  join(globalPluginDir, 'skills', 'buyskill'),
  join(homedir(), '.gemini', 'config', 'skills', 'buyskill'),
  join(homedir(), '.agents', 'skills', 'buyskill'),
];

const smartShoppingSkillSrc = join(workspacePluginDir, 'skills', 'smart-shopping', 'SKILL.md');
const buyskillSkillSrc = join(workspacePluginDir, 'skills', 'buyskill', 'SKILL.md');
const specSrc = join(root, 'system_prompt_tr_l_mua_s_m_th_ng_minh_v2_0_b_n_ho_n_ch_nh_zero_api.md');

for (const skillDir of skillRoots) {
  mkdirSync(join(skillDir, 'scripts'), { recursive: true });
  mkdirSync(join(skillDir, 'references'), { recursive: true });
  copyFileSync(cliOut, join(skillDir, 'scripts', 'buyskill-cli.mjs'));
  copyFileSync(specSrc, join(skillDir, 'references', 'SYSTEM_PROMPT_V2.md'));
  const isBuySkillNamed = skillDir.endsWith('buyskill');
  copyFileSync(isBuySkillNamed ? buyskillSkillSrc : smartShoppingSkillSrc, join(skillDir, 'SKILL.md'));
}

// Sync plugin metadata & rules into global Antigravity plugins dir
mkdirSync(join(globalPluginDir, 'rules'), { recursive: true });
copyFileSync(join(workspacePluginDir, 'plugin.json'), join(globalPluginDir, 'plugin.json'));
copyFileSync(join(workspacePluginDir, 'rules', 'AGENTS.md'), join(globalPluginDir, 'rules', 'AGENTS.md'));

console.log('Built scripts/buyskill-cli.mjs and synced workspace + global buyskill skills/plugins.');
