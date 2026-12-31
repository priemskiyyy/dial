# Changelog

[RELEASING.md](RELEASING.md) has the steps.

## @priemskiyyy/dial 0.1.2 - 2026-12-31

- `sent` of a `fake` keeps an input of another JavaScript realm as it was sent. A test in Jest runs in a realm of its own, so what `await response.json()` and `structuredClone()` give there comes from another one. When the test or the app changed such an object or `Date` after the call, `sent` changed with it. Nothing else reads an input this way, so an app is not affected.

## @priemskiyyy/dial-effect 0.1.2 - 2026-12-31

- No change of its own. It has the version of the others, and asks for `@priemskiyyy/dial` 0.1.2 or later.

## @priemskiyyy/dial-cli 0.1.2 - 2026-12-31

- No change of its own. It has the version of the others, and asks for `@priemskiyyy/dial` 0.1.2 or later.

## @priemskiyyy/dial 0.1.1 - 2026-12-30

- Dial reads a duration with [Noon](https://github.com/priemskiyyy/noon). Noon is built into the package with its license, so nothing more is installed. Every text means what it did, and the messages are the same. Only JavaScript that gives a list with a text in it, as in `["10s"]`, is refused now. It was read as the text.

## @priemskiyyy/dial-effect 0.1.1 - 2026-12-30

- No change of its own. It has the version of the others, and asks for `@priemskiyyy/dial` 0.1.1 or later.

## @priemskiyyy/dial-cli 0.1.1 - 2026-12-30

- No change of its own. It has the version of the others, and asks for `@priemskiyyy/dial` 0.1.1 or later.

## @priemskiyyy/dial 0.1.0 - 2026-12-28

- First release. `dial`, `call`, `pages` and `bearer`: typed calls to the API of another company, with every answer checked and named.
- `GET`, `PUT` and `DELETE` are tried again, `POST` and `PATCH` only with a `key`. A second try that hears 409 waits for the first one.
- A name in `errors` may come with `data`: `402: { name: "no money", data: schema }`.
- `headers` beside `output`, for what an answer has only there: `headers: z.object({ location: z.url() })`.
- `body: "form"` for companies that take no JSON, lists in an address and in a form, pages that are named in a header or by a place alone, and paths such as `/messages:send`.
- `auth` may be `async`, and gives back an `unavailable` when whoever has the token is away.
- An input that JSON would lose or change, such as a `Set`, a `File` or `NaN`, does not compile, or is refused before it is sent.
- `fake` in `@priemskiyyy/dial/testing`: the same API without a network.
- `attack` in `@priemskiyyy/dial/testing`: plays your code with everything that can go wrong, the shortest stories first.
- `stress` in `@priemskiyyy/dial/testing`: runs your code many times at once against a company that is broken, busy, slow, or cuts the line.
- All three take several APIs as well, for code that needs more than one company.
- A skill for agents in `agent/SKILL.md` of the package.

## @priemskiyyy/dial-effect 0.1.0 - 2026-12-28

- First release. `effect`: the same calls as effects, with every answer that is no data as a tagged failure. An interrupted fiber stops the request.

## @priemskiyyy/dial-cli 0.1.0 - 2026-12-28

- First release. `dial-stress`: a `stress` from the command line, over a real socket on your machine.
