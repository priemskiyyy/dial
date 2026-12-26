/**
 * What goes over the line for each thing that the company of the laws may say. `null` is no answer at all.
 *
 * The names are what somebody at that company would call it. What it means for the caller is the business of the model.
 */
export const says = {
  "all is well": { status: 200, body: '{"n":5}' },
  "it is created": { status: 201, body: '{"n":5}' },
  "there is no such thing": { status: 404, body: '{"error":"none"}' },
  "in another shape": { status: 200, body: '{"n":"5"}' },
  "a page for people": { status: 200, body: "<html>Welcome</html>" },
  "done, without a word": { status: 204, body: null },
  "who are you": { status: 401, body: "{}" },
  "you may not": { status: 403, body: "{}" },
  "ask over there": { status: 302, body: null },
  "that is in the way": { status: 409, body: "{}" },
  "I am a teapot": { status: 418, body: "short and stout" },
  "something broke": { status: 500, body: "" },
  "something behind it broke": { status: 502, body: "<html>" },
  "closed for now": { status: 503, body: "" },
  "that took too long": { status: 408, body: "" },
  "too many of you": { status: 429, body: "" },
  "nothing, and the line is cut": null,
  "nothing, and the line stays open": null,
} satisfies { [name: string]: { status: number; body: string | null } | null };
