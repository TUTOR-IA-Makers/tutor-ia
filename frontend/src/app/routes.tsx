import type { RouteObject } from 'react-router'
import { RequireRole, RequireSession } from '@/features/session'
import { NotFoundPage } from '@/routes/not-found'
import { PublicLayout } from './layout/PublicLayout'
import { RootLayout } from './layout/RootLayout'

export const routes: RouteObject[] = [
  {
    path: '/',
    element: <PublicLayout />,
    children: [
      {
        index: true,
        lazy: async () => ({ Component: (await import('@/routes/landing')).LandingPage }),
      },
      {
        path: 'privacidade',
        lazy: async () => ({ Component: (await import('@/routes/privacy')).PrivacyPage }),
      },
    ],
  },
  {
    lazy: async () => ({ Component: (await import('./layout/AuthLayout')).AuthLayout }),
    children: [
      {
        path: 'entrar',
        lazy: async () => ({ Component: (await import('@/routes/auth')).LoginPage }),
      },
      {
        path: 'criar-conta',
        lazy: async () => ({ Component: (await import('@/routes/auth')).SignupPage }),
      },
    ],
  },
  {
    element: <RequireSession />,
    children: [
      {
        element: <RequireRole allow="professor" />,
        children: [
          {
            // No app header: a sheet of paper, printed or saved as PDF.
            path: 'questoes/imprimir',
            lazy: async () => ({ Component: (await import('@/routes/print')).PrintPage }),
          },
        ],
      },
      {
        element: <RootLayout />,
        children: [
          // Both roles: the API answers each with what it may see (ADR-0027).
          {
            path: 'turmas',
            lazy: async () => ({ Component: (await import('@/routes/classroom')).ClassroomsPage }),
          },
          {
            path: 'turmas/:id',
            lazy: async () => ({ Component: (await import('@/routes/classroom')).ClassroomPage }),
          },
          {
            path: 'listas/:id',
            lazy: async () => ({ Component: (await import('@/routes/classroom')).UnitPage }),
          },
          {
            path: 'atividades/:id',
            lazy: async () => ({ Component: (await import('@/routes/classroom')).ActivityPage }),
          },
          {
            path: 'envios/:id',
            lazy: async () => ({ Component: (await import('@/routes/classroom')).SubmissionPage }),
          },
          {
            element: <RequireRole allow="aluno" />,
            children: [
              {
                path: 'inicio',
                lazy: async () => ({
                  Component: (await import('@/routes/classroom')).StudentHomePage,
                }),
              },
            ],
          },
          {
            element: <RequireRole allow="professor" />,
            children: [
              {
                path: 'biblioteca',
                lazy: async () => ({ Component: (await import('@/routes/library')).LibraryPage }),
              },
              {
                path: 'gerar',
                lazy: async () => ({ Component: (await import('@/routes/generate')).GeneratePage }),
              },
              {
                path: 'questoes/:id',
                lazy: async () => ({ Component: (await import('@/routes/question')).QuestionPage }),
              },
              {
                path: 'ajuda',
                lazy: async () => ({ Component: (await import('@/routes/help')).HelpPage }),
              },
            ],
          },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
]
