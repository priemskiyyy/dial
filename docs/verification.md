---
title: What was checked
description: "Which claims were run, on what, and which were not."
---

# What was checked

`pnpm check` runs all of this. Every line was measured with it, on Linux with Node 22.24.0.

| Claim                                               | How it is checked                                                                                                                                                                                                 |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| An order is placed once, whatever the company does  | A company that acts at random, in memory and over a real socket, against a model that knows only the rules. Tool: [Oracles](https://github.com/TanStack/oracles)                                                  |
| The secret goes to nobody else                      | A second server on this machine, to which redirects and next pages point. It hears nothing                                                                                                                        |
| Every answer has to be handled                      | Code that is wrong on purpose. The compiler has to refuse each piece, with the message on record                                                                                                                  |
| The tests notice mistakes                           | Bugs planted into the source, one at a time. Each has to turn a test red, twice, and the test has to be green without it                                                                                          |
| A stress in memory says what one over a socket says | The same runs in both, with one seed. Every count has to be the same                                                                                                                                              |
| It works once it is installed                       | Every package is packed, installed and run, the command too, with types on TypeScript 6 and 7, with and without the types of a browser                                                                            |
| The samples compile and run                         | Every one of the README, these pages and the skill. What a sentence beside them says was compared by hand                                                                                                         |
| Every runtime for servers does the same             | The promises over a real socket on Node, and on Bun, Deno and the runtime of Cloudflare Workers where they are installed. Run on Node 22.18.0, 22.24.0 and 24.24.0, Bun 1.5.0, Deno 2.9.10 and workerd 2026-12-17 |
| A large API stays fast in the editor                | An API with 10, 110 and 410 calls. Every call more has to cost TypeScript as many steps as in a small one                                                                                                         |
| Interrupting a fiber stops the request              | A server on a real socket sees the line go                                                                                                                                                                        |

## What does not hold

- **A write without a key arrives once, but not on Bun before 1.3.14.** Versions 1.3.1 to 1.3.13 sent it twice when the line was cut. 1.3.14, 1.4.0, 1.4.5 and 1.5.0 did not.

## What was not checked

- **No real company was ever called.** Whether one honours `Idempotency-Key`, and for how long, is between you and its documentation. The samples of [Real companies](./companies.md) were compared once, in December 2026, with the API descriptions that these companies publish, and with the answers in there. `pnpm check` does not repeat that.
- **Cloudflare itself.** Its runtime ran on this machine, and nothing was deployed. The tests, the types and the command run on Node only.
- **Windows and macOS.**
- **Many calls over days.** The longest run was one of 50 seconds, once: 91,000 calls to a server on this machine, with cut lines, errors, silence and callers who left. The memory stayed as it was, and no listener was left behind.
- **The lowest versions, only once.** The samples of [Getting started](./getting-started.md) compile on TypeScript 5.4.5, and `forEffect` ran with Effect 4.1.4. On that old TypeScript, the declarations of Effect itself need `skipLibCheck`. `pnpm check` runs on newer ones.
- **What a call costs, only once.** To a server on this machine, a `GET` took 165 microseconds, and 155 with a bare `fetch` and the same schema.
- **How many seconds the types take, only once.** An API with 1,000 calls took 2.7 seconds on TypeScript 6 and 0.6 on TypeScript 7.
