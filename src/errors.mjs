/** Erro esperado, com mensagem segura para mostrar ao usuário ou ao Claude. */
export class OsError extends Error {
  constructor(message, code = 'invalid', status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}
export const notFound = (m) => new OsError(m, 'not_found', 404);
export const forbidden = (m) => new OsError(m, 'forbidden', 403);
