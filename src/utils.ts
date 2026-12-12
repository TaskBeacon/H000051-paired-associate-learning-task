import { PythonRandom } from "psyflow-web";

export type PairTrialSpec = {
  pair_id: string;
  cue_word: string;
  associate_word: string;
  pair_relation: "related" | "unrelated";
  study_correct_key: string;
  practice: boolean;
  block_kind: "practice" | "scored";
  block_id: string;
  block_idx: number;
  pair_index: number;
  trial_phase: "study" | "test";
  trial_index_in_block: number;
  stimulus_summary: string;
  test_options: string[];
  correct_key: string;
};

export type PairBlockPlan = {
  block_kind: "practice" | "scored";
  block_id: string;
  block_idx: number;
  pair_count: number;
  trials: PairTrialSpec[];
  block_label: string;
};

const RELATED_PAIR_BANK: Array<[string, string]> = [
  ["doctor", "nurse"], ["sun", "moon"], ["bread", "butter"], ["ship", "anchor"], ["pencil", "paper"],
  ["king", "queen"], ["rain", "umbrella"], ["cat", "kitten"], ["train", "track"], ["picture", "frame"],
  ["guitar", "music"], ["forest", "tree"], ["coffee", "cup"], ["river", "bridge"], ["candle", "flame"]
];

const UNRELATED_PAIR_BANK: Array<[string, string]> = [
  ["cloud", "hammer"], ["apple", "ladder"], ["mirror", "rabbit"], ["window", "spoon"], ["towel", "bicycle"],
  ["orange", "pillow"], ["bucket", "violin"], ["suitcase", "tomato"], ["chalk", "engine"], ["blanket", "oyster"],
  ["shadow", "pebble"], ["rocket", "compass"], ["shirt", "lemon"], ["feather", "marble"], ["lantern", "gallon"]
];

function rng(seed: number, block: number, salt: number): PythonRandom {
  return new PythonRandom((seed * 1000003 + (block+1)*1009 + salt*97) >>> 0);
}

function noLongRuns(items: PairTrialSpec[], random: PythonRandom): PairTrialSpec[] {
  const ok = (candidate: PairTrialSpec[]) => {
    let run = 1;
    for (let idx = 1; idx < candidate.length; idx += 1) {
      if (candidate[idx].pair_relation === candidate[idx - 1].pair_relation) {
        run += 1;
        if (run > 2) return false;
      } else {
        run = 1;
      }
    }
    return true;
  };
  let candidate = [...items];
  for (let attempt = 0; attempt < 512; attempt += 1) {
    candidate = random.shuffle(candidate);
    if (ok(candidate)) return candidate;
  }
  throw new Error("Could not balance the relation order");
}

function makePair(options: {
  blockKind: "practice" | "scored";
  blockIdx: number;
  blockId: string;
  pairIndex: number;
  cue: string;
  associate: string;
  relation: "related" | "unrelated";
}): Omit<PairTrialSpec, "trial_phase" | "trial_index_in_block" | "stimulus_summary" | "test_options" | "correct_key"> {
  return {
    pair_id: `${options.blockKind}_${options.blockIdx}_${options.relation}_${String(options.pairIndex).padStart(2, "0")}`,
    cue_word: options.cue,
    associate_word: options.associate,
    pair_relation: options.relation,
    study_correct_key: options.relation === "related" ? "r" : "u",
    practice: options.blockKind === "practice",
    block_kind: options.blockKind,
    block_id: options.blockId,
    block_idx: options.blockIdx,
    pair_index: options.pairIndex
  };
}

function blockPairs(blockKind: "practice" | "scored", blockIdx: number, pairCount: number, seed: number): Array<Omit<PairTrialSpec, "trial_phase" | "trial_index_in_block" | "stimulus_summary" | "test_options" | "correct_key">> {
  const half = Math.floor(pairCount / 2);
  const start = blockIdx * half;
  const related = RELATED_PAIR_BANK.slice(start, start + half);
  const unrelated = UNRELATED_PAIR_BANK.slice(start, start + half);
  const blockId = blockKind === "practice" ? "practice" : `block_${blockIdx}`;
  const pairs = [
    ...related.map(([cue, associate], idx) => makePair({ blockKind, blockIdx, blockId, pairIndex: idx + 1, cue, associate, relation: "related" as const })),
    ...unrelated.map(([cue, associate], idx) => makePair({ blockKind, blockIdx, blockId, pairIndex: idx + 1, cue, associate, relation: "unrelated" as const }))
  ];
  return noLongRuns(pairs as PairTrialSpec[], rng(seed,blockIdx,blockIdx===0 ? 21 : 31)) as Array<Omit<PairTrialSpec, "trial_phase" | "trial_index_in_block" | "stimulus_summary" | "test_options" | "correct_key">>;
}

function testOptions(pairs: Array<{ associate_word: string }>, pair: { associate_word: string }, random: PythonRandom): string[] {
  const lures = random.shuffle(pairs.map((item) => item.associate_word).filter((word) => word !== pair.associate_word));
  return random.shuffle([pair.associate_word, ...lures.slice(0, 3)]);
}

export function buildSessionPlan(settings: Record<string, unknown>): PairBlockPlan[] {
  const seed = Number(settings.overall_seed ?? 51051);
  const pairCount = Math.max(2, Number(settings.pairs_per_block ?? 10));
  const practicePairs = Math.max(2, Number(settings.practice_pairs ?? pairCount));
  const scoredPairs = Math.max(2, Number(settings.scored_pairs_per_block ?? pairCount));
  if (practicePairs !== scoredPairs || practicePairs < 4 || practicePairs % 2 || practicePairs > 10 ||
      Number(settings.total_trials ?? 6*practicePairs) !== 6*practicePairs) throw new Error("Invalid pair counts");
  const blocks: PairBlockPlan[] = [];

  for (const [blockKind, blockIdx, count] of [["practice", 0, practicePairs], ["scored", 1, scoredPairs], ["scored", 2, scoredPairs]] as const) {
    const pairs = blockPairs(blockKind, blockIdx, count, seed);
    const blockId = blockKind === "practice" ? "practice" : `block_${blockIdx}`;
    const studyTrials: PairTrialSpec[] = pairs.map((pair, idx) => ({
      ...pair,
      trial_phase: "study",
      trial_index_in_block: idx + 1,
      stimulus_summary: "cue-associate pair",
      test_options: [],
      correct_key: pair.study_correct_key
    }));
    const testTrials: PairTrialSpec[] = rng(seed, blockIdx, 71).shuffle([...pairs]).map((pair, idx) => {
      const options = testOptions(pairs, pair, rng(seed,blockIdx,92 + idx));
      return {
        ...pair,
        trial_phase: "test",
        trial_index_in_block: pairs.length + idx + 1,
        stimulus_summary: "cue-plus-four-option-recognition",
        test_options: options,
        correct_key: String(options.indexOf(pair.associate_word) + 1)
      };
    });
    blocks.push({
      block_kind: blockKind,
      block_id: blockId,
      block_idx: blockIdx,
      pair_count: count,
      trials: [...studyTrials, ...testTrials],
      block_label: blockKind === "practice" ? "Practice List" : `Scored List ${blockIdx}`
    });
  }
  return blocks;
}

function boolValue(value: unknown): boolean {
  return value === true || value === 1 || String(value).toLowerCase() === "true";
}

function phaseSummary(rows: Array<Record<string, unknown>>, phase: string) {
  const items = rows.filter((row) => String(row.trial_phase) === phase);
  const correct = items.filter((row) => boolValue(row.response_correct));
  const rts = correct.filter(row => row.response_rt != null).map((row) => Number(row.response_rt)).filter(Number.isFinite);
  return {
    n: items.length,
    responded: items.filter((row) => boolValue(row.responded)).length,
    correct: correct.length,
    accuracy: items.length > 0 ? correct.length / items.length : 0,
    mean_rt_ms: rts.length > 0 ? (rts.reduce((sum, value) => sum + value, 0) / rts.length) * 1000 : null
  };
}

export function summarizeTrials(rows: Array<Record<string, unknown>>): Record<string, number | string | null> {
  const study = phaseSummary(rows, "study");
  const test = phaseSummary(rows, "test");
  return {
    test_rt_label: test.mean_rt_ms == null ? "N/A" : Math.round(test.mean_rt_ms) + " ms",
    n_trials: rows.length,
    study_n: study.n,
    test_n: test.n,
    study_n_responded: study.responded,
    test_n_responded: test.responded,
    study_n_correct: study.correct,
    test_n_correct: test.correct,
    study_accuracy: study.accuracy,
    test_accuracy: test.accuracy,
    study_mean_correct_rt_ms: study.mean_rt_ms,
    test_mean_correct_rt_ms: test.mean_rt_ms,
    accuracy: test.accuracy,
    mean_correct_rt_ms: test.mean_rt_ms,
    timeout_count: rows.filter((row) => boolValue(row.timed_out)).length
  };
}
