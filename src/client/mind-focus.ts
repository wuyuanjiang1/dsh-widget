import { mindTree, type GraphSpec, type Topic } from '../shared/graph.ts'

/** Keep rendering and the state/draft contract on the same kind of graph. */
export function mindRoot(spec:GraphSpec) {
  const legacy = (spec.layout.kind === 'tree' || spec.layout.kind === 'radial')
    && /思维导图|脑图|mind[ -]?map/i.test(spec.title ?? '')
    && !spec.state && !spec.nodes.some(n => n.gate) && !spec.edges.some(e => e.label)
  return legacy || spec.layout.kind==='mindmap' ? mindTree(spec.nodes,spec.edges) : null
}

// Root-to-node path of the currently visible selected topic.
// Collapsing a node hides its children, not the node itself. In guide mode (step
// given) only the presented top-level branch's subtree belongs to that step.
export function focusPath(root: Topic, id: unknown, closed: readonly string[], step?: number): Topic[] {
  if (!root || typeof id !== 'string' || !id) return []
  const hidden = new Set(Array.isArray(closed) ? closed : [])
  const guiding = step !== undefined
  if (guiding && (!Number.isInteger(step) || (step as number) < 0 || (step as number) >= root.children.length)) return []
  const branch = guiding ? root.children[step as number] : undefined

  const walk = (node: Topic, ancestors: Topic[], depth: number): Topic[] => {
    if (depth === 1 && guiding && node !== branch) return []
    const path = [...ancestors, node]
    if (node.id === id) return path
    if (depth > 0 && hidden.has(node.id)) return []
    for (const child of node.children ?? []) {
      const found = walk(child, path, depth + 1)
      if (found.length) return found
    }
    return []
  }
  return walk(root, [], 0)
}
