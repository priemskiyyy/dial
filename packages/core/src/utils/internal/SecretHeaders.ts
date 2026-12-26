import { NAME } from "src/utils/constants/NAME";

const write = (change: () => void) => {
  try {
    change();
  } catch {
    throw new Error(
      `${NAME}: auth wrote something that cannot stand in a header.`,
    );
  }
};

/** What `auth` writes into. The headers of the platform print what they refuse, and here that may be the secret. */
export class SecretHeaders extends Headers {
  override set(name: string, value: string) {
    write(() => super.set(name, value));
  }

  override append(name: string, value: string) {
    write(() => super.append(name, value));
  }
}
