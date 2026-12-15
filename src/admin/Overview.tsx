import { useMemo, useState } from 'react'
import { useStore } from '../store'
import { IncidentDrawer } from './IncidentDrawer'
import { OperationsBoard } from './OfficialOverview'

export function Overview() {
  const { incidents } = useStore()
  const [selected, setSelected] = useState<string | null>(null)
  const open = useMemo(() => incidents.filter(i => i.status !== 'resolved' && i.status !== 'rejected'), [incidents])

  return <>
    <OperationsBoard reports={open} allReports={incidents} onOpenReport={setSelected} />
    <IncidentDrawer incident={incidents.find(i => i.id === selected)} onClose={() => setSelected(null)} />
  </>
}
