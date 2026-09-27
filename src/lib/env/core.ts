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

export function parseEnvironment<TSchema extends ZodType>(
  schema: TSchema,
  input: unknown,
): output<TSchema> {
  const result = schema.safeParse(input);

  if (!result.success) {
    const variables = result.error.issues.map((issue) => issue.path.join(".") || "environment");
    throw new EnvironmentValidationError(variables);
  }

  return result.data;
}
