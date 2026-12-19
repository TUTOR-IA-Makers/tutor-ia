const segment = (value: string) => encodeURIComponent(value)

export const API_PREFIX = '/api/v1'

export const ENDPOINTS = {
  health: '/health',
  structures: '/structures',
  questions: '/questions',
  deletions: '/questions/deletions',
  question: (id: string) => `/questions/${segment(id)}`,
  generation: (id: string) => `/questions/${segment(id)}/generation`,
  testRuns: (id: string) => `/questions/${segment(id)}/test-runs`,
  approve: (id: string) => `/questions/${segment(id)}/approve`,
  reject: (id: string) => `/questions/${segment(id)}/reject`,
  regenerate: (id: string) => `/questions/${segment(id)}/regenerate`,
  resume: (id: string) => `/questions/${segment(id)}/resume`,
  statement: (id: string) => `/questions/${segment(id)}/statement`,
  solution: (id: string) => `/questions/${segment(id)}/solution`,
  testCase: (id: string, caseId: string) =>
    `/questions/${segment(id)}/test-cases/${segment(caseId)}`,
  moodleExport: '/exports/moodle',
  session: '/session',
  logout: '/session/logout',
  accounts: '/accounts',
} as const
