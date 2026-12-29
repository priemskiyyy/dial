# Contributing

Use Node 22.18, 24.11 or 26 and the pnpm version in `package.json`. Run `pnpm install --frozen-lockfile`, then `pnpm check` before you submit a change, and read its output.

## Layout

| Folder                             | Holds                                                                     |
| ---------------------------------- | ------------------------------------------------------------------------- |
| `packages/core/src/types`          | public types, one per file. What nobody outside may see is in `internal/` |
| `packages/core/src/utils`          | public functions, one per file, and their tests beside them               |
| `packages/core/src/utils/internal` | the parts. Decisions are pure functions, only `createSender` sends        |
| `packages/core/src/contracts`      | what must not compile, by topic                                           |
| `packages/effect`                  | the same calls as effects                                                 |
| `scripts`                          | the checks of the repository                                              |
| `docs`                             | the site                                                                  |
| `tools/typescript-7`               | the second compiler                                                       |

Imports inside a package start with `src/`. Package roots list their exports one by one, and no other file re-exports anything.

## The checks

`pnpm check` runs all of them. Each one also runs alone, after `pnpm build`: the packages read the types of each other from there.

| Command                | Fails when                                                                                                                  |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `pnpm lint:typescript` | something does not compile, on TypeScript 6 or 7                                                                            |
| `pnpm lint:eslint`     | the style is broken. Every message names the alternative                                                                    |
| `pnpm test:lint`       | a lint rule that was chosen here stopped working, or has no probe that it must refuse. Of a whole preset it probes one rule |
| `pnpm lint:words`      | an em dash, an emoji or a generated-by line got in                                                                          |
| `pnpm lint:prettier`   | a file is not formatted. `pnpm format` does it                                                                              |
| `pnpm test:contracts`  | a mistake compiles, is refused for another reason, or gets another message than the one on record                           |
| `pnpm test:any`        | a name, a written type or the answer of a function is `any`, also if nobody wrote it there                                  |
| `pnpm test:coverage`   | a test fails, or a line or a branch has none                                                                                |
| `pnpm test:mutation`   | no test fails twice with a bug of `scripts/mutants.mjs`, and is green without it. Use Node 22.18, as 24.24.0 hides one      |
| `pnpm verify:snippets` | an example of a README, a page or the skill does not compile, or does not run                                               |
| `pnpm test:package`    | a package cannot be built, packed, installed and used, shows an `any`, or grew too large                                    |
| `pnpm test:runtimes`   | a promise is broken over a real socket, on Node, or on Bun, Deno or `workerd` where they are installed.                     |
| `pnpm verify:release`  | the versions, the ranges between the packages and the changelog do not fit together. See [RELEASING.md](RELEASING.md)       |
| `pnpm build:docs`      | a link or a heading behind it is dead, on a page or in a README                                                             |

## Code

ESLint enforces every rule that it can check, and `pnpm test:lint` proves each one that was chosen here. Change a rule and its probe together. What it cannot check:

- One line of comment, and only for what is not obvious. A public export has one or two sentences that explain the contract, and an `@example`.
- What can happen on a normal day is an answer with a `status`. What wants a person is thrown, as a `DialError` with a `because`. Wrong options throw at the start of the app.
- Where a typed tree meets the code that walks it, an overload is the border. There is no assertion.
- **Open an issue before you change a public name or type.**

## Tests

Tests need no network: the ones over a socket talk to a server of their own. Write the test for a rule first, and watch it fail once. Then plant the bug it is for in `scripts/mutants.mjs`. A check that was never seen failing proves nothing.

A contract is a `@ts-expect-error` with a reason, on the line above the mistake. After a change, run `pnpm test:contracts --update` and **read** the difference in `contracts.messages.txt`. It is what somebody will read at night.

## Words

Short sentences, plain words. No em dashes, no emojis, no generated-by lines, in code, documentation and commit messages. Say plainly what was not verified.
