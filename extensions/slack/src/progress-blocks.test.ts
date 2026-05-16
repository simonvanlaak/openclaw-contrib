import { describe, expect, it } from "vitest";
import { buildSlackProgressDraftBlocks } from "./progress-blocks.js";

function progressLine(index: number) {
  return {
    kind: "tool" as const,
    icon: "🛠️",
    label: `Exec ${index}`,
    detail: `run ${index}`,
    text: `🛠️ Exec ${index}: run ${index}`,
  };
}

function expectPlanTask(task: unknown, fields: { task_id: string; title: string; status: string }) {
  expect(task).toEqual({
    task_id: fields.task_id,
    title: fields.title,
    status: fields.status,
  });
}

describe("buildSlackProgressDraftBlocks", () => {
  it("renders structured progress lines as a Slack plan task-card", () => {
    expect(
      buildSlackProgressDraftBlocks({
        label: "Shelling...",
        lines: [
          {
            kind: "tool",
            icon: "🛠️",
            label: "Exec",
            detail: "run tests",
            text: "🛠️ Exec: run tests",
            toolName: "exec",
          },
        ],
      }),
    ).toEqual([
      {
        type: "plan",
        block_id: "openclaw-progress-plan",
        title: "Shelling...",
        tasks: [
          {
            task_id: "exec_1",
            title: "Exec — run tests",
            status: "in_progress",
          },
        ],
      },
    ]);
  });

  it("compacts long rich task titles independently from the text fallback", () => {
    const blocks = buildSlackProgressDraftBlocks({
      lines: [
        {
          kind: "tool",
          icon: "🛠️",
          label: "Exec",
          detail: "run tests in /Users/example/Projects/openclaw/packages/very/deep/path/example",
          text: "🛠️ Exec: run tests in /Users/example/Projects/openclaw/packages/very/deep/path/example",
        },
      ],
    });

    expect(blocks?.[0]).toEqual({
      type: "plan",
      block_id: "openclaw-progress-plan",
      title: "OpenClaw is working",
      tasks: [
        {
          task_id: "tool_1",
          title: "Exec — run tests in /Users/ex…es/very/deep/path/example",
          status: "in_progress",
        },
      ],
    });
  });

  it("maps completed and failed progress statuses onto Slack plan task states", () => {
    const blocks = buildSlackProgressDraftBlocks({
      label: "Shelling...",
      lines: [
        {
          kind: "command-output",
          label: "Exec",
          detail: "command finished",
          status: "completed",
          text: "🛠️ Exec: completed",
          toolName: "exec",
        },
        {
          kind: "command-output",
          label: "Exec",
          detail: "command failed",
          status: "exit 1",
          text: "🛠️ Exec: exit 1",
          toolName: "exec",
        },
      ],
    });

    const plan = blocks?.[0];
    expect(plan).toMatchObject({
      type: "plan",
      title: "Shelling...",
    });
    expectPlanTask((plan as { tasks?: unknown[] }).tasks?.[0], {
      task_id: "exec_1",
      title: "Exec — command finished · completed",
      status: "complete",
    });
    expectPlanTask((plan as { tasks?: unknown[] }).tasks?.[1], {
      task_id: "exec_2",
      title: "Exec — command failed · exit 1",
      status: "error",
    });
  });

  it("keeps newest rich progress lines when capping Slack plan tasks", () => {
    const blocksWithLabel = buildSlackProgressDraftBlocks({
      label: "Shelling...",
      lines: Array.from({ length: 60 }, (_value, index) => progressLine(index)),
    });
    expect(blocksWithLabel).toHaveLength(1);
    const planWithLabel = blocksWithLabel?.[0] as { tasks?: unknown[] };
    expect(planWithLabel.tasks).toHaveLength(50);
    expectPlanTask(planWithLabel.tasks?.[0], {
      task_id: "tool_1",
      title: "Exec 10 — run 10",
      status: "in_progress",
    });
    expectPlanTask(planWithLabel.tasks?.at(-1), {
      task_id: "tool_50",
      title: "Exec 59 — run 59",
      status: "in_progress",
    });

    const blocksWithoutLabel = buildSlackProgressDraftBlocks({
      lines: Array.from({ length: 60 }, (_value, index) => progressLine(index)),
    });
    expect(blocksWithoutLabel).toHaveLength(1);
    const planWithoutLabel = blocksWithoutLabel?.[0] as { tasks?: unknown[] };
    expect(planWithoutLabel.tasks).toHaveLength(50);
    expectPlanTask(planWithoutLabel.tasks?.[0], {
      task_id: "tool_1",
      title: "Exec 10 — run 10",
      status: "in_progress",
    });
    expectPlanTask(planWithoutLabel.tasks?.at(-1), {
      task_id: "tool_50",
      title: "Exec 59 — run 59",
      status: "in_progress",
    });
  });

  it("does not emit an empty Slack plan task-card when there are no tasks", () => {
    expect(
      buildSlackProgressDraftBlocks({
        label: "Shelling...",
        lines: [],
      }),
    ).toBeUndefined();
  });
});
