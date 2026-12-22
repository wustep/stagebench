import { memo, type ReactNode } from 'react'
import type { SectionDef } from '../hardware/types'
import { Control } from './Control'
import { Printing } from './Printing'

export const Section = memo(function Section({ section, children }: { section: SectionDef; children?: ReactNode }) {
  const { box, oled } = section
  return (
    <section id={`section-${section.id}`} className="section" data-section={section.id} aria-label={section.label}
      style={{ left: box.x, top: box.y, width: box.w, height: box.h }}>
      <Printing prints={section.prints} box={box} />
      {oled && (
        <div className="oled" data-oled={section.id} style={{ left: oled.x - box.x, top: oled.y, width: oled.w, height: oled.h }}>{children}</div>
      )}
      {section.controls.map((control) => <Control key={control.id} control={control} originX={box.x} />)}
    </section>
  )
})
