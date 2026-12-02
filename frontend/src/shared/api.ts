export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly body: Record<string, unknown>

  constructor(status: number, code: string, message: string, body: Record<string, unknown>) {
    super(message || code)
    this.status = status
    this.code = code
    this.body = body
  }
}

export type RequestOptions = Omit<RequestInit, 'body'> & { json?: unknown }

export function createApi(base: string) {
  return async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const { json, headers, ...rest } = options
    const response = await fetch(`${base}${path}`, {
      credentials: 'same-origin',
      ...rest,
      headers: {
        Accept: 'application/json',
        ...(json === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...headers,
      },
      body: json === undefined ? undefined : JSON.stringify(json),
    })
    const isJson = response.headers.get('content-type')?.includes('application/json') ?? false
    const text = await response.text()
    const data: Record<string, unknown> = isJson && text ? JSON.parse(text) : {}
    if (!response.ok) {
      const code = typeof data.error === 'string' ? data.error : 'http_error'
      const message = typeof data.message === 'string' ? data.message : ''
      throw new ApiError(response.status, code, message, data)
    }
    return data as T
  }
}

export const api = createApi('/api')
