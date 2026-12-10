import type { GitHubIssue } from '../GitHub/GitHub.ts'

const defaultLabelClass = 'GitHubLabelDefault'

export const getLabelClassName = (color: string): string => (color ? `GitHubLabelColor-${color}` : defaultLabelClass)

const getChannel = (color: string, index: number): number => Number.parseInt(color.slice(index, index + 2), 16)

// Matches GitHub's label contrast heuristic: perceived lightness with a
// threshold slightly below the midpoint.
const lightnessThreshold = 0.453

export const getLabelTextColor = (color: string): string => {
  const lightness = (getChannel(color, 0) * 299 + getChannel(color, 2) * 587 + getChannel(color, 4) * 114) / 1000 / 255
  return lightness > lightnessThreshold ? '#1f2328' : '#ffffff'
}

export const renderLabelCss = (issues: readonly GitHubIssue[]): string => {
  const colors = new Set<string>()
  for (const issue of issues) {
    for (const label of issue.labels) {
      if (label.color) colors.add(label.color)
    }
  }
  return [...colors]
    .toSorted((a, b) => a.localeCompare(b))
    .map((color) => `.${getLabelClassName(color)} { background-color: #${color}; color: ${getLabelTextColor(color)}; }`)
    .join('\n')
}
