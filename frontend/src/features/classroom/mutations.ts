import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useToast } from '@/components/ui'
import type { ActivityPublication, NewMaterial, NewSection, NewUnit } from '@/domain'
import { useServices } from '@/services'
import { describeClassroomError } from './errors'
import { classroomKeys } from './queryKeys'

function useOnError() {
  const toast = useToast()
  return (error: unknown) => {
    const { title, message } = describeClassroomError(error)
    toast.show({ tone: 'danger', title, description: message })
  }
}

export function useCreateClassroom() {
  const { classroom } = useServices()
  const client = useQueryClient()
  return useMutation({
    mutationFn: (name: string) => classroom.create(name),
    onSuccess: (created) => {
      client.setQueryData(classroomKeys.detail(created.id), created)
      void client.invalidateQueries({ queryKey: classroomKeys.lists() })
    },
    onError: useOnError(),
  })
}

export function useJoinClassroom() {
  const { classroom } = useServices()
  const client = useQueryClient()
  return useMutation({
    mutationFn: (joinCode: string) => classroom.join(joinCode),
    onSuccess: () => client.invalidateQueries({ queryKey: classroomKeys.lists() }),
  })
}

// Every class page shows its sections, so whatever changes one refreshes them.
function useRefreshClassrooms() {
  const client = useQueryClient()
  return () => {
    void client.invalidateQueries({ queryKey: [...classroomKeys.all, 'detail'] })
  }
}

export function useCreateSection(classroomId: string) {
  const { classroom } = useServices()
  const client = useQueryClient()
  return useMutation({
    mutationFn: (section: NewSection) => classroom.createSection(classroomId, section),
    onSuccess: () => client.invalidateQueries({ queryKey: classroomKeys.detail(classroomId) }),
    onError: useOnError(),
  })
}

export function useCreateUnit(sectionId: string) {
  const { classroom } = useServices()
  const client = useQueryClient()
  const refresh = useRefreshClassrooms()
  return useMutation({
    mutationFn: (unit: NewUnit) => classroom.createUnit(sectionId, unit),
    onSuccess: (unit) => {
      client.setQueryData(classroomKeys.unit(unit.id), unit)
      refresh()
    },
    onError: useOnError(),
  })
}

export function usePublishActivity(unitId: string) {
  const { classroom } = useServices()
  const client = useQueryClient()
  const refresh = useRefreshClassrooms()
  return useMutation({
    mutationFn: (publication: ActivityPublication) => classroom.publish(unitId, publication),
    onSuccess: (activity) => {
      client.setQueryData(classroomKeys.activity(activity.id), activity)
      void client.invalidateQueries({ queryKey: classroomKeys.unit(unitId) })
      refresh()
    },
    onError: useOnError(),
  })
}

export function useAddMaterial(sectionId: string) {
  const { classroom } = useServices()
  const refresh = useRefreshClassrooms()
  return useMutation({
    mutationFn: (material: NewMaterial) => classroom.addMaterial(sectionId, material),
    onSuccess: refresh,
  })
}

export function useUploadMaterial(sectionId: string) {
  const { classroom } = useServices()
  const refresh = useRefreshClassrooms()
  return useMutation({
    mutationFn: ({ file, title }: { file: File; title: string }) =>
      classroom.uploadMaterial(sectionId, file, title),
    onSuccess: refresh,
  })
}

export function useDeleteMaterial() {
  const { classroom } = useServices()
  const refresh = useRefreshClassrooms()
  return useMutation({
    mutationFn: (id: string) => classroom.deleteMaterial(id),
    onSuccess: refresh,
    onError: useOnError(),
  })
}

/** The example's practice: never graded, so only the achievement and the flags change. */
export function usePractice(activityId: string) {
  const { classroom } = useServices()
  const client = useQueryClient()
  return useMutation({
    mutationFn: (answer: string) => classroom.practice(activityId, answer),
    onSuccess: (result) => {
      if (!result.firstTime) return
      void client.invalidateQueries({ queryKey: classroomKeys.activity(activityId) })
      void client.invalidateQueries({ queryKey: [...classroomKeys.all, 'detail'] })
      void client.invalidateQueries({ queryKey: [...classroomKeys.all, 'unit'] })
    },
  })
}

export function useSubmit(activityId: string) {
  const { classroom } = useServices()
  const client = useQueryClient()
  return useMutation({
    mutationFn: (source: string) => classroom.submit(activityId, source),
    onSuccess: (submission) => {
      client.setQueryData(classroomKeys.submission(submission.id), submission)
      void client.invalidateQueries({ queryKey: classroomKeys.activity(activityId) })
    },
    onError: useOnError(),
  })
}
