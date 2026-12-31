import type { Group, Term } from "./query";

type Simple = { terms: Term[]; any: boolean };

export function putChild(group: Group, index: number, value?: Term | Group): Group {
  const children = [...group.children];
  if (value) children[index] = value;
  else children.splice(index, 1);
  return { ...group, children };
}

function isTerm(node: Group | Term): node is Term {
  return "kind" in node;
}

// Only use the compact controls when exclusions apply to the entire query.
// In particular, "A OR NOT B" must never be shown as "A without B".
export function simpleView(group?: Group): Simple | null {
  if (!group) return { terms: [], any: false };
  if (group.negated) return null;
  const { children } = group;
  if (children.every(isTerm)) {
    if (group.op === "or" && children.some((t) => t.negated)) return null;
    return { terms: children, any: group.op === "or" };
  }
  const branches = children.filter((node) => "op" in node);
  const terms = children.filter(isTerm);
  const choices = branches[0];
  if (
    group.op !== "and" ||
    branches.length !== 1 ||
    terms.some((t) => !t.negated) ||
    choices.negated ||
    choices.op !== "or" ||
    !choices.children.every(isTerm) ||
    choices.children.some((t) => t.negated)
  )
    return null;
  return { terms: [...choices.children, ...terms], any: true };
}

export function simpleGroup({ terms, any }: Simple): Group | undefined {
  if (!terms.length) return;
  const include = terms.filter((t) => !t.negated);
  if (!any || include.length < 2) return { op: "and", children: terms };
  const choices: Group = { op: "or", children: include };
  const exclude = terms.filter((t) => t.negated);
  return exclude.length ? { op: "and", children: [...exclude, choices] } : choices;
}

export function describe(node: Group | Term, nested = false): string {
  if (isTerm(node)) return node.negated ? `без ${node.label}` : node.label;
  const children = node.children.map((child) => describe(child, true)).filter(Boolean);
  if (!children.length) return "";
  const content = children.join(node.op === "and" ? " и " : " или ");
  if (node.negated) return `не (${content})`;
  return nested && children.length > 1 ? `(${content})` : content;
}
