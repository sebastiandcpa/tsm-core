// @vitest-environment node
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ApiClientError } from '../api/client'
import { ApiErrorState } from './PageState'

describe('API error presentation', () => {
  it.each([
    [new ApiClientError('PERMISSION_DENIED', 'Sin permiso.', 403), 'Acceso denegado'],
    [new ApiClientError('SCHEMA_REQUIRED', 'Falta 0027.', 409), 'Actualización de base de datos requerida'],
    [new ApiClientError('VERSION_CONFLICT', 'Versión desactualizada.', 409), 'La información cambió'],
    [new ApiClientError('PERSONNEL_EXISTS', 'Ya existe.', 409), 'Conflicto de datos'],
    [new ApiClientError('SERVER_ERROR', 'Fallo real.', 500), 'Servicio temporalmente no disponible'],
  ])('distinguishes %s', (error, title) => {
    const markup = renderToStaticMarkup(<ApiErrorState error={error} />)
    expect(markup).toContain(title)
    expect(markup).toContain(error.message)
  })
})
