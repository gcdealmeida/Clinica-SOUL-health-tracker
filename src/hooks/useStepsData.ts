import { useCallback, useEffect, useState } from 'react'
import { pb } from '@/lib/pocketbase/client'
import { healthService } from '@/services/health'
import { HealthCategory, HealthMetric } from '@/types'

/**
 * Dados da área de Atividade/Passos: registros category 'passos'
 * (gravados pelo endpoint /backend/v1/health/apple/steps ou manualmente),
 * registros de exercício (category 'atividade') e a META de passos/dia
 * persistida na coleção health_goals (category 'passos', period 'daily').
 */

export interface StepsGoal {
  id: string
  target: number
}

const GOAL_COLLECTION = 'health_goals'

const authUserId = (): string | null => {
  const model = pb.authStore.model as { id?: string } | null
  return model?.id ?? null
}

export function useStepsData() {
  const [steps, setSteps] = useState<HealthMetric[]>([])
  const [activity, setActivity] = useState<HealthMetric[]>([])
  const [goal, setGoal] = useState<StepsGoal | null>(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [stepsList, activityList] = await Promise.all([
        healthService.listUserMetrics(undefined, 400, 'passos' as HealthCategory),
        healthService.listUserMetrics(undefined, 60, 'atividade' as HealthCategory),
      ])
      setSteps(stepsList)
      setActivity(activityList)

      const uid = authUserId()
      if (uid) {
        const res = await pb.collection(GOAL_COLLECTION).getList(1, 5, {
          filter: `user = "${uid}" && category = "passos" && active = true`,
          sort: '-created',
        })
        const first = res.items[0]
        setGoal(first ? { id: first.id, target: Number(first.target_value) || 0 } : null)
      }
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  /** Cria (ou atualiza) a meta de passos por dia do usuário. */
  const saveGoal = useCallback(
    async (target: number) => {
      const uid = authUserId()
      if (!uid) throw new Error('Usuário não autenticado')
      if (goal) {
        await pb.collection(GOAL_COLLECTION).update(goal.id, { target_value: target })
        setGoal({ ...goal, target })
      } else {
        const rec = await pb.collection(GOAL_COLLECTION).create({
          user: uid,
          created_by: uid,
          category: 'passos',
          title: 'Passos por dia',
          target_value: target,
          unit: 'passos',
          period: 'daily',
          active: true,
        })
        setGoal({ id: rec.id, target })
      }
    },
    [goal],
  )

  return { steps, activity, goal, loading, reload: load, saveGoal }
}
