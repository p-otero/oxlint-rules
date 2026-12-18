import { describe, expect } from "bun:test";

import { createRuleHarness } from "./harness.ts";

const status = `export const Status = {
  ok: "ok",
  failed: "failed",
} as const;
`;

const rule = createRuleHarness("p-otero/no-loose-semantic-literals", {
  ruleOptions: [{ roots: ["src"] }],
  files: { "src/status.ts": status },
});

describe("p-otero/no-loose-semantic-literals", () => {
  rule.valid("allows the values inside the exported as const object", status, {
    filename: "src/status.ts",
    lint: ["src/status.ts"],
  });

  rule.valid(
    "allows literals that are not semantic values",
    `
      import { Status } from "./status.ts";

      export const read = (value: string) =>
        value === "something-else" ? Status.ok : Status.failed;
    `,
    { filename: "src/use.ts" },
  );

  rule.valid(
    "allows a single literal type for a non-semantic value",
    `export type Kind = "custom";`,
    { filename: "src/use.ts" },
  );

  rule.valid(
    "allows indexing the as const object",
    `
      import { Status } from "./status.ts";

      export type Ok = (typeof Status)["ok"];
    `,
    { filename: "src/use.ts" },
  );

  rule.valid(
    "ignores files under a test directory unless they are test files",
    `
      export const check = (value: string) => value === "ok";
    `,
    { filename: "src/test/helper.ts" },
  );

  rule.valid(
    "ignores files outside the configured roots",
    `
    export const check = (value: string) => value === "ok";
  `,
    {
      filename: "scripts/tool.ts",
    },
  );

  rule.invalid(
    "reports a loose semantic literal in a comparison",
    `
      import { Status } from "./status.ts";

      export const isOk = (value: string) => value === "ok";
    `,
    (output) => {
      expect(output).toContain('loose semantic literal "ok"');
    },
    { filename: "src/use.ts" },
  );

  rule.invalid(
    "reports a literal union of semantic values",
    `
      export type StatusValue = "ok" | "failed";
    `,
    (output) => {
      expect(output).toContain("literal union StatusValue");
    },
    { filename: "src/use.ts" },
  );

  rule.invalid(
    "reports a single semantic literal type",
    `
      export type Ok = "ok";
    `,
    undefined,
    { filename: "src/use.ts" },
  );

  rule.invalid(
    "checks test files inside test directories",
    `
      export const check = (value: string) => value === "failed";
    `,
    undefined,
    { filename: "src/test/helper.test.ts" },
  );
});

const kind = `export const Kind = { function: "function", key: "key", section: "section", button: "button" } as const;
`;
const tone = `const Tone = { success: "success", neutral: "neutral" } as const;

export { Tone };
`;

const precise = createRuleHarness("p-otero/no-loose-semantic-literals", {
  ruleOptions: [{ roots: ["src"] }],
  files: { "src/kind.ts": kind, "src/tone.ts": tone },
});

describe("p-otero/no-loose-semantic-literals precision", () => {
  precise.valid(
    "allows the operand of a typeof comparison",
    `export const call = (value: unknown) => typeof value === "function";`,
    { filename: "src/use.ts" },
  );

  precise.valid(
    "allows property keys in Pick and Omit",
    `
      type Row = { key: string; label: string };
      export type Keyed = Pick<Row, "key">;
      export type Rest = Omit<Row, "key" | "label">;
    `,
    { filename: "src/use.ts" },
  );

  precise.valid(
    "allows tag names given to the element prop types",
    `
      import type { ComponentProps, ComponentPropsWithoutRef } from "react";

      export type SectionProps = ComponentProps<"section">;
      export type ButtonProps = React.ComponentPropsWithoutRef<"button" | "section">;
      export type Tag = JSX.IntrinsicElements["section"];
      export type Button = HTMLElementTagNameMap["button"];
      export type Part = PartProps<"section">;
    `,
    { filename: "src/use.tsx" },
  );

  precise.invalid(
    "still reports a tag name used as a value",
    `export const isSection = (tag: string) => tag === "section";`,
    (output) => {
      expect(output).toContain('loose semantic literal "section"');
    },
    { filename: "src/use.ts" },
  );

  precise.valid(
    "allows the values of an object exported through a list",
    tone,
    { filename: "src/tone.ts", lint: ["src/tone.ts"] },
  );

  precise.invalid(
    "reports a value of an object exported through a list",
    `export const done = (tone: string) => tone === "success";`,
    (output) => {
      expect(output).toContain('loose semantic literal "success"');
    },
    { filename: "src/use.ts" },
  );

  precise.invalid(
    "still reports a comparison that isn't on typeof",
    `export const isKey = (value: string) => value === "key";`,
    (output) => {
      expect(output).toContain('loose semantic literal "key"');
    },
    { filename: "src/use.ts" },
  );

  precise.invalid(
    "still reports a semantic literal in Extract",
    `
      import { Kind } from "./kind.ts";

      export type OnlyKey = Extract<(typeof Kind)[keyof typeof Kind], "key">;
    `,
    (output) => {
      expect(output).toContain('loose semantic literal "key"');
    },
    { filename: "src/use.ts" },
  );
});
