import type { ZodType, output } from "zod";

export class EnvironmentValidationError extends Error {
  readonly variables: readonly string[];

  constructor(variables: readonly string[]) {
    const uniqueVariables = [...new Set(variables)].sort();

    super(`Invalid environment configuration: ${uniqueVariables.join(", ")}.`);
    this.name = "EnvironmentValidationError";
    this.variables = uniqueVariables;
  }
}

/** Kiểm tra biến môi trường theo schema. */
export function parseEnvironment<TSchema extends ZodType>(
  schema: TSchema,
  input: unknown,
): output<TSchema> {
  const result = schema.safeParse(input);

  if (!result.success) {
    // Only the variable name: an item index (e.g. one bad id in a comma list) adds nothing useful.
    const variables = result.error.issues.map((issue) =>
      issue.path.length > 0 ? String(issue.path[0]) : "environment",
    );
    throw new EnvironmentValidationError(variables);
  }

  return result.data;
}
