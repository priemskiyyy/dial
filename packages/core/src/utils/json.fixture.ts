/** An answer in JSON, as a company sends it. */
export const json = (
  value: object | null,
  status = 200,
  headers: { [name: string]: string } = {},
) => Response.json(value, { status, headers });
