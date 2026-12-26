import type { StressReport } from "@priemskiyyy/dial/testing";

const formatCount = (count: number) => count.toLocaleString("en");

const count = (amount: number, one: string) => {
  if (amount === 1) {
    return `1 ${one}`;
  }

  return `${formatCount(amount)} ${one}s`;
};

const formatAnswers = (answers: StressReport["answers"]) => {
  const width = Math.max(...Object.keys(answers).map(({ length }) => length));

  return Object.entries(answers).map(([name, counts = {}]) => {
    const all = Object.entries(counts).map(
      ([answer, often]) => `${answer} ${formatCount(often)}`,
    );

    return `  ${name.padEnd(width)}  ${all.join(", ")}`;
  });
};

const formatCalls = (report: StressReport) => {
  const { calls, requests, done, unheard, answers, waited } = report;

  if (calls === 0) {
    return ["Your code made no call."];
  }

  const lines = [
    ...formatAnswers(answers),
    "",
    `${count(calls, "call")} became ${count(requests, "request")}. Half of the calls took ${formatCount(waited.half)} ms at most, 95 of 100 took ${formatCount(waited.most)} ms, and the longest ${formatCount(waited.longest)} ms.`,
    `The company did ${count(done, "thing")}.`,
  ];

  if (unheard === 0) {
    return lines;
  }

  return [
    ...lines,
    `${count(unheard, "call")} ended with "unavailable" though the work was done. Only the same key again finds that out.`,
  ];
};

const formatPlace = ({ times, run }: StressReport["problems"][number]) => {
  const often = count(times, "time");

  if (run === undefined) {
    return often;
  }

  return `${often}, ${times === 1 ? "in" : "first in"} run ${formatCount(run)}`;
};

const formatProblems = ({ problems }: StressReport) => {
  if (problems.length === 0) {
    return ["No problem was found."];
  }

  const all = problems.map((problem) => {
    const place = `  ${formatPlace(problem)}  `;
    const lines = `\n${" ".repeat(place.length)}`;

    return `${place}${problem.message.replaceAll("\n", lines)}`;
  });

  return [`${count(problems.length, "problem")}:`, "", ...all];
};

/** A report for people. */
export const formatReport = (report: StressReport) => {
  const { times, atOnce, seed, took } = report;

  return [
    `${count(times, "run")}, ${formatCount(atOnce)} at once, with the seed "${seed}", in ${(took / 1_000).toFixed(1)} s.`,
    "",
    ...formatCalls(report),
    "",
    ...formatProblems(report),
  ].join("\n");
};
