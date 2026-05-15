import type { Block, KnownBlock } from "@slack/web-api";
import type { ChannelProgressDraftLine } from "openclaw/plugin-sdk/channel-streaming";
import { SLACK_MAX_BLOCKS } from "./blocks-input.js";
import { truncateSlackText } from "./truncate.js";

const SLACK_PROGRESS_PLAN_BLOCK_ID = "openclaw-progress-plan";
const SLACK_PROGRESS_DETAIL_MAX_CHARS = 48;
const SLACK_PROGRESS_TASK_TITLE_MAX = 120;

type SlackPlanTaskStatus = "in_progress" | "complete" | "error";

type SlackPlanTask = {
  task_id: string;
  title: string;
  status: SlackPlanTaskStatus;
};

type SlackPlanBlock = {
  type: "plan";
  block_id: string;
  title: string;
  tasks: SlackPlanTask[];
};

function compactDetail(value: string): string {
  const normalized = value.replace(/\s+/g, " ").trim();
  const chars = Array.from(normalized);
  if (chars.length <= SLACK_PROGRESS_DETAIL_MAX_CHARS) {
    return normalized;
  }
  const keepStart = Math.ceil((SLACK_PROGRESS_DETAIL_MAX_CHARS - 1) * 0.45);
  const keepEnd = SLACK_PROGRESS_DETAIL_MAX_CHARS - keepStart - 1;
  return `${chars.slice(0, keepStart).join("").trimEnd()}…${chars
    .slice(-keepEnd)
    .join("")
    .trimStart()}`;
}

function compactTitle(value: string): string {
  return truncateSlackText(value.replace(/\s+/g, " ").trim(), SLACK_PROGRESS_TASK_TITLE_MAX);
}

function lineDetailParts(line: ChannelProgressDraftLine): string[] {
  return [line.detail, line.status && !line.detail?.includes(line.status) ? line.status : undefined]
    .map((part) => part?.trim())
    .filter((part): part is string => Boolean(part));
}

function lineTaskTitle(line: ChannelProgressDraftLine): string {
  const label = line.label.replace(/\s+/g, " ").trim() || line.toolName || line.kind || "Update";
  const detail = lineDetailParts(line).join(" · ");
  const fallback = line.text.replace(/\s+/g, " ").trim();
  if (detail) {
    return compactTitle(`${label} — ${compactDetail(detail)}`);
  }
  if (fallback && fallback !== label) {
    return compactTitle(fallback);
  }
  return compactTitle(label);
}

function lineTaskStatus(line: ChannelProgressDraftLine): SlackPlanTaskStatus {
  const normalized = line.status?.replace(/\s+/g, " ").trim().toLowerCase();
  if (!normalized) {
    return "in_progress";
  }
  if (
    normalized === "complete" ||
    normalized === "completed" ||
    normalized === "done" ||
    normalized === "ok" ||
    normalized === "success" ||
    normalized === "succeeded" ||
    normalized === "successful" ||
    normalized === "exit 0"
  ) {
    return "complete";
  }
  if (
    normalized === "error" ||
    normalized === "failed" ||
    normalized === "failure" ||
    normalized.startsWith("exit ")
  ) {
    return normalized === "exit 0" ? "complete" : "error";
  }
  return "in_progress";
}

function slugTaskIdPart(value: string | undefined): string {
  const normalized = value
    ?.trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return normalized || "task";
}

function buildPlanTasks(lines: readonly ChannelProgressDraftLine[]): SlackPlanTask[] {
  return lines.slice(-SLACK_MAX_BLOCKS).map((line, index) => ({
    task_id: `${slugTaskIdPart(line.id ?? line.toolName ?? line.kind ?? line.label)}_${index + 1}`,
    title: lineTaskTitle(line),
    status: lineTaskStatus(line),
  }));
}

export function buildSlackProgressDraftBlocks(params: {
  label?: string;
  lines: readonly ChannelProgressDraftLine[];
}): (Block | KnownBlock)[] | undefined {
  const label = params.label?.trim();
  const tasks = buildPlanTasks(params.lines);
  if (!label && tasks.length === 0) {
    return undefined;
  }
  const blocks = [
    {
      type: "plan",
      block_id: SLACK_PROGRESS_PLAN_BLOCK_ID,
      title: label || "OpenClaw is working",
      tasks,
    } satisfies SlackPlanBlock,
  ];
  return blocks as (Block | KnownBlock)[];
}
