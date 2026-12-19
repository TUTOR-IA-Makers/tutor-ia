import { HttpError } from '@/lib/http'

/** The server's reason for refusing an edit (422), shown beside the edited code. */
export function refusalDetail(error: unknown): string | null {
  return error instanceof HttpError && error.status === 422 ? error.detail : null
}
