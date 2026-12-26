// The printer of every example, and somebody who takes money. They answer in memory, and no example can reach anybody else.

const PRICE = { amount: 1.2, currency: "EUR" };

const prints = new Map(
  ["print-1", "print-2", "print-3"].map((id) => [
    id,
    { id, state: "SENT", price: PRICE },
  ]),
);

const orders = new Map();

const answer = (status, body) => Response.json(body, { status });

const listPrints = (search) => {
  const from = Number.parseInt(search.get("cursor") ?? "0", 10);
  const state = search.get("state");

  const wanted = [...prints.values()].filter(
    (print) => state === null || print.state === state,
  );

  const page = { prints: wanted.slice(from, from + 2) };

  if (from + 2 >= wanted.length) {
    return answer(200, { ...page, next: null });
  }

  const cursor = `${from + 2}`;
  const filter = state === null ? "" : `&state=${state}`;

  return answer(200, {
    ...page,
    cursor,
    next: `/v1/prints?cursor=${cursor}${filter}`,
  });
};

const order = (key, body) => {
  if (key === null) {
    return answer(400, { problem: "no key" });
  }

  const print = orders.get(key) ?? {
    id: `print-${prints.size + 1}`,
    state: "PRINTING",
    price: PRICE,
  };

  if (typeof body.address?.street !== "string") {
    return answer(422, { problem: "no street" });
  }

  orders.set(key, print);
  prints.set(print.id, print);

  return answer(201, print);
};

const pay = (headers, body) => {
  const amount = new URLSearchParams(body).get("amount");

  if (
    headers.get("content-type") !== "application/x-www-form-urlencoded" ||
    amount === null
  ) {
    return answer(400, { problem: "no form" });
  }

  return answer(200, {
    id: "pi_1",
    status: "requires_payment_method",
    amount: Number.parseInt(amount, 10),
  });
};

const openUpload = (address) =>
  new Response(null, {
    headers: { location: `${address}&upload_id=upload-1` },
  });

const giveToken = (body) => {
  const form = new URLSearchParams(body);

  if (form.get("client_secret") !== "secret") {
    return answer(401, { problem: "who are you" });
  }

  return answer(200, { access_token: "secret", expires_in: 3600 });
};

globalThis.fetch = async (address, { method, headers, body, signal }) => {
  signal?.throwIfAborted();

  const { origin, pathname, searchParams } = new URL(address);

  if (address === "https://api.stripe.com/v1/payment_intents") {
    return pay(new Headers(headers), body);
  }

  if (address === "https://login.prints.test/oauth/token") {
    return giveToken(body);
  }

  if (address === "https://api.shop.test/v1/orders") {
    return answer(402, { missing: 250 });
  }

  if (address.startsWith("https://storage.googleapis.com/upload/")) {
    return openUpload(address);
  }

  if (origin !== "https://api.prints.test") {
    throw new TypeError(`No example may call ${origin}.`);
  }

  const given = new Headers(headers);

  if (given.get("authorization") !== "Bearer secret") {
    return answer(401, { problem: "who are you" });
  }

  if (pathname === "/v1/prints" && method === "GET") {
    return listPrints(searchParams);
  }

  if (pathname === "/v1/prints" && method === "POST") {
    return order(given.get("idempotency-key"), JSON.parse(body));
  }

  const print = prints.get(pathname.replace("/v1/prints/", ""));

  if (print === undefined) {
    return answer(404, { problem: "no such print" });
  }

  return answer(200, print);
};
