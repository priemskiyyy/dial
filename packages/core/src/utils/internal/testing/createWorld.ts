import type { PreparedCall } from "src/types/internal/PreparedCall";
import type { Told } from "src/types/internal/Told";
import type { Sent } from "src/types/testing/Sent";
import { isGood } from "src/utils/internal/isGood";
import { askFake } from "src/utils/internal/testing/askFake";
import { WrongTest } from "src/utils/internal/testing/WrongTest";

type Tell = (prepared: PreparedCall) => Promise<Told>;

/** A 2xx may have a name of its own, and they did it all the same. */
const didIt = ({ init: { status } }: Told) =>
  status !== undefined && isGood(status);

/**
 * A company that really does what it is asked for, and writes it down in `done`.
 *
 * It honours a key: what it did for one is not done for it again, and gets the same answer. What it refused it may do later. A key counts for all calls together, as it does at Stripe, and belongs to what it came with first.
 */
export const createWorld = (answers: object, done: Sent[]) => {
  const intentions = new Map<string, string>();
  const kept = new Map<string, Promise<Told>>();
  const counted = new WeakSet<PreparedCall>();

  /** Whether they did this one before, for the same key. */
  const isDone = ({ key }: PreparedCall) => key !== undefined && kept.has(key);

  /** Reads the key, before they decide about the rest. */
  const readKey = ({ name, call, key, address, body }: PreparedCall) => {
    if (key === undefined) {
      return;
    }

    // What they see. The name is yours, and one call may have two of them.
    const [method] = call.route.split(" ", 1);
    const intention = JSON.stringify([method, address, body]);
    const first = intentions.get(key) ?? intention;

    if (first !== intention) {
      throw new WrongTest(
        `${name} got the key "${key}", which came with something else before. A key names one intention.`,
      );
    }

    intentions.set(key, intention);
  };

  const work = async (prepared: PreparedCall, tell: Tell) => {
    const { name, input, key } = prepared;
    const told = await tell(prepared);

    // A second try of the same call may do it again, and it is still one call.
    if (didIt(told) && !counted.has(prepared)) {
      counted.add(prepared);
      done.push({ call: name, input, key });
    }

    return told;
  };

  /** They say what the fake says, or what `tell` does. */
  const ask = async (
    prepared: PreparedCall,
    tell: Tell = (one) => askFake(answers, one),
  ) => {
    const { key } = prepared;

    readKey(prepared);

    if (key === undefined) {
      return work(prepared, tell);
    }

    const before = kept.get(key);

    if (before !== undefined) {
      return before;
    }

    const told = work(prepared, tell);

    // Before anybody waits, so that two that come at once are one as well.
    kept.set(key, told);

    let isKept = false;

    try {
      isKept = didIt(await told);
    } finally {
      if (!isKept) {
        kept.delete(key);
      }
    }

    return told;
  };

  return { isDone, readKey, ask };
};
