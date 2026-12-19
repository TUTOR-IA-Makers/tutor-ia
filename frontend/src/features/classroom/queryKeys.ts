export const classroomKeys = {
  all: ['classroom'] as const,
  lists: () => [...classroomKeys.all, 'list'] as const,
  detail: (id: string) => [...classroomKeys.all, 'detail', id] as const,
  unit: (id: string) => [...classroomKeys.all, 'unit', id] as const,
  activity: (id: string) => [...classroomKeys.all, 'activity', id] as const,
  submission: (id: string) => [...classroomKeys.all, 'submission', id] as const,
}
