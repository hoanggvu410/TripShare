/**
 * M0 has no browser-visible environment variables. Add explicit properties here
 * only when a milestone needs them; never pass the complete process.env object.
 */
export const publicEnvironment = Object.freeze({});

export type PublicEnvironment = typeof publicEnvironment;
