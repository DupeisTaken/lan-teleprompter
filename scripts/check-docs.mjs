import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function toPosix(filePath) {
  return filePath.split(path.sep).join("/");
}

function walkMarkdownFiles(dirRelative) {
  const results = [];
  const startDir = path.join(root, dirRelative);
  if (!fs.existsSync(startDir)) return results;

  const stack = [startDir];
  while (stack.length > 0) {
    const current = stack.pop();
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(fullPath);
      } else if (entry.isFile() && entry.name.endsWith(".md")) {
        results.push(toPosix(path.relative(root, fullPath)));
      }
    }
  }
  return results.sort();
}

/**
 * Strip fenced code blocks and inline code spans before scanning headings/links
 * so examples inside code snippets do not create false positives.
 */
function stripFencedCode(content) {
  const lines = content.split(/\r?\n/);
  const output = [];
  let inFence = false;
  let fenceChar = "";
  let fenceLength = 0;

  for (const line of lines) {
    const fenceMatch = line.match(/^\s*(`{3,}|~{3,})/);
    if (!inFence && fenceMatch) {
      inFence = true;
      fenceChar = fenceMatch[1][0];
      fenceLength = fenceMatch[1].length;
      output.push("");
      continue;
    }
    if (inFence) {
      const closeRegex = new RegExp(`^\\s*${fenceChar}{${fenceLength},}\\s*$`);
      if (closeRegex.test(line)) {
        inFence = false;
      }
      output.push("");
      continue;
    }
    output.push(line);
  }
  return output.join("\n");
}

function slugifyHeading(rawHeading) {
  const cleaned = rawHeading
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/[*_~]/g, "")
    .trim();

  return cleaned
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}\s_-]/gu, "")
    .replace(/ /g, "-");
}

function parseMarkdown(content) {
  const stripped = stripFencedCode(content);
  const headings = [];
  const usedIds = new Set();

  for (const line of stripped.split(/\r?\n/)) {
    const match = line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (!match) continue;
    const base = slugifyHeading(match[2]);
    let id = base;
    let counter = 0;
    while (usedIds.has(id)) {
      counter += 1;
      id = `${base}-${counter}`;
    }
    usedIds.add(id);
    headings.push({ level: match[1].length, text: match[2], id });
  }

  // Remove inline code before extracting links so `[a](b)` in backticks is ignored.
  const withoutInlineCode = stripped.replace(/`[^`\n]+`/g, "");
  const links = [];
  const linkRegex = /!?\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
  let linkMatch;
  while ((linkMatch = linkRegex.exec(withoutInlineCode)) !== null) {
    links.push(linkMatch[1]);
  }

  return { headings, links };
}

function validateRelativeLinks(source, model, headingCache) {
  const errors = [];
  for (const rawHref of model.links) {
    const href = rawHref.replace(/^<|>$/g, "");
    if (/^(?:[a-z][a-z\d+.-]*:|\/\/|\/)/i.test(href)) continue;

    const [rawFile, rawFragment] = href.split("#");
    const target = rawFile
      ? path.posix.normalize(
          path.posix.join(
            path.posix.dirname(source),
            decodeURIComponent(rawFile),
          ),
        )
      : source;

    if (target.startsWith("../")) {
      errors.push(`${source}: link escapes repository root: ${href}`);
      continue;
    }

    const fullTarget = path.join(root, target);
    if (!fs.existsSync(fullTarget)) {
      errors.push(
        `${source}: missing link target ${href} (resolved ${target})`,
      );
      continue;
    }

    if (rawFragment && target.endsWith(".md")) {
      const fragment = decodeURIComponent(rawFragment);
      let headings = headingCache.get(target);
      if (!headings) {
        headings = parseMarkdown(fs.readFileSync(fullTarget, "utf8")).headings;
        headingCache.set(target, headings);
      }
      if (!headings.some((h) => h.id === fragment)) {
        errors.push(`${source}: missing heading anchor ${href}`);
      }
    }
  }
  return errors;
}

function validateIssueTemplates() {
  const errors = [];
  const templateDir = path.join(root, ".github", "ISSUE_TEMPLATE");
  const configPath = path.join(templateDir, "config.yml");
  const requiredForms = [
    { file: "01-bug_report.yml", label: "bug" },
    { file: "02-enhancement.yml", label: "enhancement" },
    { file: "03-feature_request.yml", label: "feature" },
    { file: "04-documentation.yml", label: "documentation" },
  ];

  if (!fs.existsSync(configPath)) {
    errors.push(".github/ISSUE_TEMPLATE/config.yml is missing");
  } else {
    const configContent = fs.readFileSync(configPath, "utf8");
    if (!/^blank_issues_enabled:\s*(true|false)\s*$/m.test(configContent)) {
      errors.push(
        ".github/ISSUE_TEMPLATE/config.yml must set blank_issues_enabled",
      );
    }
  }

  for (const { file, label } of requiredForms) {
    const fullPath = path.join(templateDir, file);
    if (!fs.existsSync(fullPath)) {
      errors.push(`.github/ISSUE_TEMPLATE/${file} is missing`);
      continue;
    }
    const content = fs.readFileSync(fullPath, "utf8");
    if (!/^name:\s+\S+/m.test(content)) {
      errors.push(`.github/ISSUE_TEMPLATE/${file}: missing name`);
    }
    if (!/^description:\s+\S+/m.test(content)) {
      errors.push(`.github/ISSUE_TEMPLATE/${file}: missing description`);
    }
    if (!content.includes(`"${label}"`) && !content.includes(`'${label}'`)) {
      errors.push(
        `.github/ISSUE_TEMPLATE/${file}: missing expected label "${label}"`,
      );
    }
    if (!/^body:\s*$/m.test(content)) {
      errors.push(`.github/ISSUE_TEMPLATE/${file}: missing body section`);
    }
    if (!/required:\s*true/m.test(content)) {
      errors.push(
        `.github/ISSUE_TEMPLATE/${file}: must require at least one field`,
      );
    }
  }

  const prTemplatePath = path.join(root, ".github", "pull_request_template.md");
  if (!fs.existsSync(prTemplatePath)) {
    errors.push(".github/pull_request_template.md is missing");
  }

  return errors;
}

function validateReferencedNpmScripts(markdownFiles) {
  const errors = [];
  const pkg = JSON.parse(
    fs.readFileSync(path.join(root, "package.json"), "utf8"),
  );
  const definedScripts = new Set(Object.keys(pkg.scripts ?? {}));

  for (const relPath of markdownFiles) {
    const content = fs.readFileSync(path.join(root, relPath), "utf8");
    const regex = /\bnpm run ([a-z0-9:_-]+)/g;
    let match;
    while ((match = regex.exec(content)) !== null) {
      const scriptName = match[1];
      if (!definedScripts.has(scriptName)) {
        errors.push(
          `${relPath}: references unknown npm script "npm run ${scriptName}"`,
        );
      }
    }
  }
  return errors;
}

function main() {
  const errors = [];
  const rootDocs = [
    "README.md",
    "AGENTS.md",
    ".github/pull_request_template.md",
  ];
  for (const rel of rootDocs) {
    if (!fs.existsSync(path.join(root, rel))) {
      errors.push(`Missing required repository document: ${rel}`);
    }
  }

  const docsFiles = walkMarkdownFiles("docs");
  if (!docsFiles.includes("docs/README.md")) {
    errors.push("Missing docs/README.md hub");
  }

  const markdownFiles = [
    ...rootDocs.filter((rel) => fs.existsSync(path.join(root, rel))),
    ...docsFiles,
  ];

  const models = new Map();
  const headingCache = new Map();
  for (const relPath of markdownFiles) {
    const content = fs.readFileSync(path.join(root, relPath), "utf8");
    const model = parseMarkdown(content);
    models.set(relPath, model);
    headingCache.set(relPath, model.headings);
    if (model.headings.length === 0) {
      errors.push(`${relPath}: missing top-level Markdown heading`);
    }
  }

  for (const [relPath, model] of models.entries()) {
    errors.push(...validateRelativeLinks(relPath, model, headingCache));
  }

  // Ensure every page under docs/ is reachable from docs/README.md or its section README.
  const reachable = new Set(["docs/README.md"]);
  const queue = ["docs/README.md"];
  while (queue.length > 0) {
    const current = queue.shift();
    const model = models.get(current);
    if (!model) continue;
    for (const rawHref of model.links) {
      const href = rawHref.replace(/^<|>$/g, "");
      if (/^(?:[a-z][a-z\d+.-]*:|\/\/|\/)/i.test(href)) continue;
      const [rawFile] = href.split("#");
      if (!rawFile) continue;
      const target = path.posix.normalize(
        path.posix.join(
          path.posix.dirname(current),
          decodeURIComponent(rawFile),
        ),
      );
      if (
        target.startsWith("docs/") &&
        target.endsWith(".md") &&
        !reachable.has(target)
      ) {
        reachable.add(target);
        queue.push(target);
      }
    }
  }

  for (const docPath of docsFiles) {
    if (!reachable.has(docPath)) {
      errors.push(
        `${docPath}: not reachable from docs/README.md (add a link from docs/README.md or its section index)`,
      );
    }
  }

  errors.push(...validateIssueTemplates());
  errors.push(...validateReferencedNpmScripts(markdownFiles));

  if (errors.length > 0) {
    console.error("Documentation check failed:");
    for (const err of errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }

  console.log(
    `docs:check passed (${markdownFiles.length} Markdown files, 4 issue forms, PR template verified).`,
  );
}

main();
