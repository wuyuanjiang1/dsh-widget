/** The small part of DSH's session API needed by a native card. */
type Binding = {
  readonly sessionId: string
  readonly ctx: { get(name: 'conversation'): unknown }
}

export type DraftHost = {
  sessions?: { binding?(id: string): Binding | null | undefined }
}

type Conversation = {
  input?: {
    for?(scope: Binding['ctx']): {
      state: { getSnapshot(): { phase: string } }
      canInsertReferences(): boolean
    }
    requestDraftInitialization?(binding: Binding, options: {
      prompt: string
      whenDraftExists: 'append'
    }): 'applied' | 'preserved' | 'blocked'
  }
}

function current(ctx: DraftHost, id: string): Binding | undefined {
  try {
    const binding = ctx.sessions?.binding?.(id)
    return binding?.sessionId === id ? binding : undefined
  } catch {
    return undefined
  }
}

/** Capture the slot's session generation. An old card cannot write into a reopened session. */
export function draftFor(ctx: DraftHost, sessionId: string): (text: string) => boolean {
  const binding = typeof sessionId === 'string' && sessionId.trim() ? current(ctx, sessionId) : undefined
  if (!binding) return () => false

  return text => {
    // The editor strips reference placeholders even when it reports "applied".
    if (typeof text !== 'string' || !text.replace(/[\uE100-\uE11D\uFFFC]/gu, '').trim()) return false
    if (current(ctx, sessionId) !== binding) return false
    try {
      const input = (binding.ctx.get('conversation') as Conversation | undefined)?.input
      if (!input?.requestDraftInitialization) return false
      // rc.4's append verb alone does not exclude a claimed command or a blocked composer.
      if (input.for) {
        const editor = input.for(binding.ctx)
        if (editor.state.getSnapshot().phase !== 'plain' || !editor.canInsertReferences()) return false
      }
      return input.requestDraftInitialization(binding, { prompt: text, whenDraftExists: 'append' }) === 'applied'
    } catch {
      // A service or its session may have been disposed. The caller offers manual copy.
      return false
    }
  }
}
