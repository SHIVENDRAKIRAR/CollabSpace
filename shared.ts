export const stages = ["Backlog", "To do", "In progress", "Review", "Done"];
export const priorities = ["Low", "Medium", "High", "Urgent"];
export const colors = ["#79849b", "#5889ec", "#ed9939", "#9971e3", "#19ad83"];
export const roles = ["Owner", "Admin", "Manager", "Member"];
export const day = (n = 0) =>
  new Date(Date.now() + 86400000 * n).toISOString().slice(0, 10);
export function cyclic(tasks: any[], id: string, deps: string[]) {
  const graph = new Map(tasks.map((t) => [t.id, t.deps || []]));
  const seen = new Set<string>(),
    todo = [...deps];
  while (todo.length) {
    const k = todo.pop()!;
    if (k === id) return true;
    if (!seen.has(k)) {
      seen.add(k);
      todo.push(...(graph.get(k) || []));
    }
  }
  return false;
}
export const visible = (project: any, user: string, role: string) =>
  role === "Owner" ||
  role === "Admin" ||
  !project.private ||
  project.members.includes(user);
