import { text, type VirtualDomNode } from '@lvce-editor/virtual-dom-worker'

export type Node = readonly VirtualDomNode[]

type Properties = Readonly<Record<string, boolean | number | string>>

export const textNode = (value: string): Node => [text(value)]

export const element = (type: number, properties: Properties, children: readonly Node[] = []): Node => [
  { ...properties, childCount: children.length, type },
  ...children.flat(),
]
