/**
 * DSH 主题色映射。
 *
 * 名字必须用 DSH 真实定义的 token（从 app.asar 里核对过），
 * 用错名字 `var()` 会静默回退到兜底色，卡片就不跟主题变了。
 *
 * 每个都是**单层** `var(--token, #fallback)`：
 * 嵌套 `var(--a, var(--b))` 在 border 简写里会让整条声明失效，踩过一次。
 */
export const THEME = {
  text: 'var(--dsw-alias-label-primary, #1f2328)',
  muted: 'var(--dsw-alias-label-secondary, #6b7280)',
  border: 'var(--dsw-alias-border-l2, #d4d7dc)',
  surface: 'var(--dsw-alias-bg-layer-1, #ffffff)',
  surface2: 'var(--dsw-alias-bg-layer-2, #f3f4f6)',
  /** 强调色：浅色主题取 deepseek-500，深色主题自动切 400 */
  primary: 'var(--dsw-alias-button-info-fill, #4d6bfe)',
  danger: 'var(--dsw-static-red-500, #d5484a)',
  success: 'var(--dsw-static-green-500, #22c55e)',
  warning: 'var(--dsw-static-amber-500, #e0902a)',
} as const

export type ThemeKey = keyof typeof THEME
