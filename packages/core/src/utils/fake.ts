import type { CallTree } from "src/types/CallTree";
import type { OneOrSeveral } from "src/types/internal/OneOrSeveral";
import type { Opened } from "src/types/internal/Opened";
import type { PreparedCall } from "src/types/internal/PreparedCall";
import type { RuntimeTestable } from "src/types/internal/RuntimeTestable";
import type { FakeAnswers } from "src/types/testing/FakeAnswers";
import type { Sent } from "src/types/testing/Sent";
import { askFake } from "src/utils/internal/testing/askFake";
import { listApis } from "src/utils/internal/testing/listApis";
import { openApis } from "src/utils/internal/testing/openApis";
import { untilGivenUp } from "src/utils/internal/untilGivenUp";

/**
 * The same API without a network. It checks everything that the real one checks, and answers only what the real one could.
 *
 * What you do not describe throws when somebody asks for it. `sent` holds every call, in the order they came. Several APIs go in as `{ payments, mail }`.
 *
 * @example
 * ```ts
 * const { api, sent } = fake(prints, { prints: { get: () => print } });
 *
 * await api.prints.get({ print: "print-1" }); // { status: "ok", data: print }
 * sent; // [{ call: "prints.get", input: { print: "print-1" }, key: undefined }]
 * ```
 */
export function fake<T extends CallTree, Described = undefined>(
  api: OneOrSeveral<T, Described>,
  answers: NoInfer<FakeAnswers<T>>,
): { api: Opened<T, Described>; sent: Sent<T>[] };

export function fake(
  api: RuntimeTestable,
  answers: object,
): { api: object; sent: Sent[] } {
  const sent: Sent[] = [];

  const send = async (prepared: PreparedCall) => {
    const { name, input, key, signal } = prepared;

    signal?.throwIfAborted();
    sent.push({ call: name, input, key });

    const { reply } = await untilGivenUp(askFake(answers, prepared), signal);

    return reply;
  };

  return { api: openApis(listApis(api), () => send), sent };
}
