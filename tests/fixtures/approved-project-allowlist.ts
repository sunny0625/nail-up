export type ApprovedProject = {
  readonly name: string;
  readonly projectRef: string;
  readonly apiHost: string;
  readonly databaseHost: string;
};

// Non-secret references for the development project, supplied at gate G5
// (Task 7.1 Part A). Production is undecided and unauthorized, so no
// production entry exists. Hosts are compared by exact equality.
export const APPROVED_PROJECT_ALLOWLIST: readonly ApprovedProject[] = [
  {
    name: "nail-up-dev",
    projectRef: "heedhjdqzkfdspaufagx",
    apiHost: "heedhjdqzkfdspaufagx.supabase.co",
    databaseHost: "db.heedhjdqzkfdspaufagx.supabase.co",
  },
];
