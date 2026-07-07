// 技能系统：可复用的命名工作流（类似 Claude Code 的 skills / superpowers）。
// 每个技能是一个 Markdown 文件，带 name/description 前置元数据 + 指令正文。
// 调用技能时，把技能指令注入到本次任务里，让模型按既定工作流执行。

import * as fs from "node:fs/promises";
import * as path from "node:path";

/** 一个技能：名字、简介、给模型的指令正文。 */
export interface Skill {
  name: string;
  description: string;
  instructions: string;
}

/** 解析单个技能 Markdown（--- 前置元数据 --- + 正文）。 */
function parseSkill(raw: string, fallbackName: string): Skill {
  let name = fallbackName;
  let description = "";
  let body = raw;

  const fm = raw.match(/^---\s*\n([\s\S]*?)\n---\s*\n?([\s\S]*)$/);
  if (fm) {
    const meta = fm[1] ?? "";
    body = fm[2] ?? "";
    const nameM = meta.match(/^name:\s*(.+)$/m);
    const descM = meta.match(/^description:\s*(.+)$/m);
    if (nameM?.[1]) name = nameM[1].trim();
    if (descM?.[1]) description = descM[1].trim();
  }

  return { name, description, instructions: body.trim() };
}

/** 从单个目录加载技能（目录不存在或读失败则返回空，不报错）。 */
async function loadSkills(dir: string): Promise<Skill[]> {
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const skills: Skill[] = [];
  for (const e of entries) {
    if (!e.isFile() || !e.name.endsWith(".md")) continue;
    try {
      const raw = await fs.readFile(path.join(dir, e.name), "utf-8");
      skills.push(parseSkill(raw, e.name.replace(/\.md$/, "")));
    } catch {
      // 单个技能读失败不影响其它
    }
  }
  return skills;
}

/** 从多个目录加载技能，后面的目录同名技能覆盖前面的（便于项目级覆盖内置）。 */
export async function loadSkillsFrom(dirs: string[]): Promise<Skill[]> {
  const byName = new Map<string, Skill>();
  for (const dir of dirs) {
    for (const s of await loadSkills(dir)) {
      byName.set(s.name, s);
    }
  }
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** 按名字查找技能（大小写不敏感）。 */
export function findSkill(skills: Skill[], name: string): Skill | undefined {
  const key = name.trim().toLowerCase();
  return skills.find((s) => s.name.toLowerCase() === key);
}

/** 把技能指令与用户补充组装成一次任务输入。 */
export function buildSkillInput(skill: Skill, extra: string): string {
  const parts = [
    "请按下面这个技能的说明来完成任务。",
    `# 技能：${skill.name}`,
    skill.instructions,
  ];
  const trimmed = extra.trim();
  if (trimmed.length > 0) {
    parts.push("", "# 本次的具体输入 / 补充", trimmed);
  }
  return parts.join("\n");
}
