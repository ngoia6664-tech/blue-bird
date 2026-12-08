import { Transform } from '@tiptap/pm/transform'
import { describe, expect, it } from 'vitest'
import { jsonToMd, mdToNodes, toContent } from '../doc/convert'
import { docFromJson } from '../search/doc'
import { lineNode, parseLine, setSpeaker, setText } from './script'

const fromMd = (md: string) => docFromJson(toContent(mdToNodes(md)).json)
const lines = (doc: ReturnType<typeof fromMd>) => doc.content.content.map((p) => [parseLine(p).speaker, parseLine(p).text])
const toMd = (doc: ReturnType<typeof fromMd>) => jsonToMd(JSON.stringify(doc.toJSON()))

describe('chat script lines', () => {
  it('reads "**Tên:** lời thoại"; everything else is narration, colons included', () => {
    const doc = fromMd('**Lan:** Cậu đến muộn: mười phút.\nTrời tối dần: đèn bật sáng.\n**Duy Anh:** Ừ.\nLan: không in đậm\n**Rất quan trọng** lắm: nhé')
    expect(lines(doc)).toEqual([
      ['Lan', 'Cậu đến muộn: mười phút.'],
      [null, 'Trời tối dần: đèn bật sáng.'],
      ['Duy Anh', 'Ừ.'],
      [null, 'Lan: không in đậm'],
      [null, 'Rất quan trọng lắm: nhé'],
    ])
  })

  it('round-trips new lines through markdown', () => {
    const base = fromMd('x')
    const doc = base.type.create(null, [lineNode(base, 'Lan', 'Chào: cậu.'), lineNode(base, null, 'Gió nổi: lạnh.')])
    expect(toMd(doc)).toBe('**Lan:** Chào: cậu.\n\nGió nổi: lạnh.')
    expect(lines(fromMd(toMd(doc)))).toEqual(lines(doc))
  })

  it('editing words keeps the speaker and inline formatting', () => {
    const tr = new Transform(fromMd('**Lan:** Tớ *rất* vui.'))
    setText(tr, 0, 'Tớ *rất* vui.'.replaceAll('*', '') + ' Thật!')
    expect(toMd(tr.doc)).toBe('**Lan:** Tớ *rất* vui. Thật!')
  })

  it('typing into an empty line does not take the bold of the name; line breaks survive', () => {
    const base = fromMd('x')
    const tr = new Transform(base.type.create(null, [lineNode(base, 'Lan')]))
    setText(tr, 0, 'A')
    setText(tr, 0, 'A\nB')
    expect(parseLine(tr.doc.child(0))).toMatchObject({ speaker: 'Lan', text: 'A\nB' })
    expect(tr.doc.child(0).child(1).marks).toEqual([])
    setText(tr, 0, '')
    expect(parseLine(tr.doc.child(0))).toMatchObject({ speaker: 'Lan', text: '' })
  })

  it('changes the speaker both ways and leaves other blocks alone', () => {
    const doc = fromMd('## Hồi một\n**Lan:** Chào.')
    const at = doc.child(0).nodeSize
    const tr = setSpeaker(new Transform(doc), at, 'Minh')
    expect(toMd(tr.doc)).toBe('## Hồi một\n\n**Minh:** Chào.')
    setSpeaker(tr, at, null)
    expect(toMd(tr.doc)).toBe('## Hồi một\n\nChào.')
    setSpeaker(tr, at, 'Lan')
    expect(toMd(tr.doc)).toBe('## Hồi một\n\n**Lan:** Chào.')
  })
})
